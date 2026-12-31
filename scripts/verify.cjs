const { readFileSync } = require('node:fs')

// Check only evidence present in both reports. Physical location is not inferred from addresses.
function compare(first, second) {
  const ends = [first, second].sort((a, b) => (a.role === 'offer' ? -1 : b.role === 'offer' ? 1 : 0))
  const [a, b] = ends
  if (
    !a.id ||
    a.id !== b.id ||
    a.role !== 'offer' ||
    b.role !== 'answer' ||
    a.version !== b.version ||
    ends.some((e) => e.schema !== 1 || !Array.isArray(e.samples) || !e.samples.length)
  )
    throw Error('需要同一版本、同一会话的两份不同角色的诊断报告。')
  const relay = ends.some(
    (e) =>
      e.relaySeen || e.samples.some((s) => s.routes.some((p) => [p.local, p.remote].includes('relay'))),
  )
  const summarize = (e) => {
    const good = (s) =>
      s.connection === 'connected' &&
      ['connected', 'completed'].includes(s.ice) &&
      s.routes.length > 0 &&
      s.routes.every(
        (p) =>
          p.state === 'succeeded' &&
          p.dtls === 'connected' &&
          [p.local, p.remote].every((x) => x === 'host' || x === 'prflx'),
      )
    const sent = [false, false, false, false],
      received = [false, false, false, false]
    let start = null,
      previous = null,
      longest = 0,
      unconfirmed = 0,
      active = 0
    for (let i = 1; i < e.samples.length; i++) {
      const s = e.samples[i],
        base = e.samples[i - 1]
      const moving = s.media.some((m, j) => m.tx > base.media[j].tx || m.rx > base.media[j].rx)
      if (!moving) continue
      if (!good(s)) {
        unconfirmed++
        continue
      }
      if (previous === null || s.time - previous > 5000 || s.time < previous) start = s.time
      previous = s.time
      longest = Math.max(longest, s.time - start)
      active++
      s.media.forEach((m, j) => {
        const old = base.media[j]
        if (m.tx > old.tx) sent[j] = true
        if (m.rx > old.rx && (j % 2 ? m.energy > old.energy : m.frames > old.frames)) received[j] = true
      })
    }
    return {
      role: e.role,
      active,
      unconfirmed,
      missed: e.missed,
      longestSeconds: Math.floor(longest / 1000),
      sent,
      received,
      interrupted: e.states.some(
        (s) =>
          ['failed', 'disconnected'].includes(s.connection) ||
          ['failed', 'disconnected'].includes(s.ice),
      ),
    }
  }
  const results = ends.map(summarize)
  const flows = results.map((e, i) => e.sent.map((sent, j) => sent && results[1 - i].received[j]))
  const duplex = flows.every((f) => f[0] && f[1])
  const share = flows.some((f) => f[2] && f[3])
  const noConfiguredServers = ends.every((e) => e.iceServers === 0)
  const steady = results.every((e) => e.longestSeconds >= 1800 && !e.interrupted && !e.missed)
  const complete =
    steady && duplex && share && noConfiguredServers && !relay && results.every((e) => !e.unconfirmed)
  return { relay, noConfiguredServers, duplex, share, steady, complete, results }
}
module.exports = { compare }
if (require.main === module) {
  try {
    const paths = process.argv.slice(2)
    if (paths.length !== 2) throw Error('用法 npm run verify -- A.json B.json')
    const result = compare(...paths.map((p) => JSON.parse(readFileSync(p, 'utf8'))))
    console.log('各方向轨道顺序为摄像头、麦克风、屏幕、系统声音。')
    console.log(JSON.stringify(result, null, 2))
    console.log(
      result.relay
        ? '发现中继，验收失败。'
        : result.complete
          ? '两端采样支持连续直连媒体传输。仍需人工确认异地条件及视听效果。'
          : '证据不足，请检查时长、媒体增长和未确认采样。',
    )
    process.exitCode = result.complete ? 0 : 1
  } catch (error) {
    console.error(error.message)
    process.exitCode = 2
  }
}
