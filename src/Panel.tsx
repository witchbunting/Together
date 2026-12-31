import { useSyncExternalStore } from 'react'
import type { Call } from './call'
import { slots } from './signal'

export function Panel({ call }: { call: Call }) {
  const d = call.diagnostics
  if (!d) return null
  return <Stats key={call.id} call={call} d={d} />
}
function Stats({ call, d }: { call: Call; d: NonNullable<Call['diagnostics']> }) {
  useSyncExternalStore(d.subscribe, () => d.total + d.missed)
  const s = d.last
  const verdict = d.relaySeen ? 'relay' : (s?.verdict ?? 'unknown')
  const label = {
    direct: '直连 · 未见 TURN 中继',
    relay: '发现中继 · 验收失败',
    unknown: '证据不足 · 等待媒体流量',
    failed: '直连失败',
  }[verdict]
  return (
    <details className="panel">
      <summary>
        连接诊断{' '}
        <strong data-testid="verdict" className={verdict}>
          {d.ended ? '上次会话 · ' : ''}
          {label}
        </strong>
      </summary>
      {!d.ended && d.stalled.length > 0 && (
        <p className="stall">{d.stalled.join('、')}超过 5 秒无新媒体，请检查对方是否正在发送。</p>
      )}
      <div className="report">
        <div>本端候选　{call.candidates || '—'}</div>
        <div>对端候选　{call.remoteCandidates || '—'}</div>
        <div>
          ICE　{s?.ice || '—'}　·　{d.direct} / {d.total} 次采样有直连媒体流量　·　采样错误 {d.missed}
        </div>
        {s?.routes.map((p, i) => (
          <div key={i}>
            {p.from} {p.local || '—'} ↔ {p.to} {p.remote || '—'}　{p.protocol?.toUpperCase()}　DTLS{' '}
            {p.dtls}　往返 {p.rttMs ?? '—'} ms
          </div>
        ))}
        <div>
          发送 {s?.sendKbps ?? '—'} kbps　接收 {s?.receiveKbps ?? '—'} kbps　丢包 {s?.loss ?? '—'} %
        </div>
        <table>
          <thead>
            <tr>
              <th>轨道</th>
              <th>发送 B</th>
              <th>接收 B</th>
              <th>解码帧 / 音频能量</th>
              <th>接收 FPS</th>
            </tr>
          </thead>
          <tbody>
            {s &&
              slots.map((slot, i) => {
                const row = s.media[i]
                return (
                  <tr key={slot}>
                    <td>{['摄像头', '麦克风', '屏幕', '系统声音'][i]}</td>
                    <td>{row.tx}</td>
                    <td>{row.rx}</td>
                    <td>{i % 2 ? row.energy.toPrecision(4) : row.frames}</td>
                    <td>{row.fps ?? '—'}</td>
                  </tr>
                )
              })}
          </tbody>
        </table>
        <button onClick={() => d.export()}>导出脱敏报告</button>
      </div>
    </details>
  )
}
