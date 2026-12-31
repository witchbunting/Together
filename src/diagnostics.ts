import { version } from '../package.json'
import { family, slots, type Role } from './signal'
import type { Call } from './call'

type Counter = {
  tx: number
  rx: number
  frames: number
  energy: number
  packets: number
  lost: number
  fps: number | null
}
type Route = {
  local?: string
  remote?: string
  from: string
  to: string
  protocol?: string
  dtls?: string
  state?: string
  rttMs?: number
  changes?: number
}
type Snapshot = {
  time: number
  ice: string
  connection: string
  routes: Route[]
  media: Counter[]
  sendKbps: number
  receiveKbps: number
  loss: number | null
  verdict: Verdict
}
export type Verdict = 'relay' | 'direct' | 'unknown' | 'failed'
export function verdict(routes: Route[], moving: boolean, ice: string): Verdict {
  if (routes.some((p) => p.local === 'relay' || p.remote === 'relay')) return 'relay'
  if (ice === 'failed') return 'failed'
  if (!moving || !routes.length || !['connected', 'completed'].includes(ice)) return 'unknown'
  return routes.every(
    (p) =>
      p.dtls === 'connected' &&
      p.state === 'succeeded' &&
      [p.local, p.remote].every((k) => k === 'host' || k === 'prflx'),
  )
    ? 'direct'
    : 'unknown'
}
export function readStats(report: RTCStatsReport, pc: RTCPeerConnection, prev?: Snapshot): Snapshot {
  const time = Date.now()
  const seconds = prev ? (time - prev.time) / 1000 : 0
  const all = Array.from(report.values())
  const media: Counter[] = slots.map(() => ({
    tx: 0,
    rx: 0,
    frames: 0,
    energy: 0,
    packets: 0,
    lost: 0,
    fps: null,
  }))
  const transports = new Set<string>()
  let out = 0,
    incoming = 0,
    losses = 0,
    packets = 0
  for (const row of all) {
    if (!['outbound-rtp', 'inbound-rtp'].includes(row.type)) continue
    transports.add(row.transportId)
    const item = media[Number(row.mid)]
    if (!item) continue
    item.tx += row.bytesSent || 0
    item.rx += row.bytesReceived || 0
    item.frames += row.framesDecoded || 0
    item.energy += row.totalAudioEnergy || 0
    item.packets += row.packetsReceived || 0
    item.lost += row.packetsLost || 0
    if (row.framesPerSecond != null && row.type === 'inbound-rtp') item.fps = row.framesPerSecond
  }
  if (!transports.size) for (const row of all) if (row.type === 'transport') transports.add(row.id)
  const routes: Route[] = Array.from(transports, (id) => {
    const t = report.get(id),
      pair = report.get(t?.selectedCandidatePairId)
    const local = report.get(pair?.localCandidateId),
      remote = report.get(pair?.remoteCandidateId)
    return {
      local: local?.candidateType,
      remote: remote?.candidateType,
      from: family(local?.address),
      to: family(remote?.address),
      protocol: local?.protocol,
      dtls: t?.dtlsState,
      state: pair?.state,
      changes: t?.selectedCandidatePairChanges,
      rttMs:
        pair?.currentRoundTripTime == null ? undefined : Math.round(pair.currentRoundTripTime * 1000),
    }
  })
  if (prev && seconds > 0)
    media.forEach((m, i) => {
      const last = prev.media[i]
      out += Math.max(0, m.tx - last.tx)
      incoming += Math.max(0, m.rx - last.rx)
      losses += Math.max(0, m.lost - last.lost)
      packets += Math.max(0, m.packets - last.packets)
    })
  const rate = (bytes: number) => (seconds > 0 ? Math.round((bytes * 8) / seconds / 1000) : 0)
  const ice = pc.iceConnectionState
  return {
    time,
    ice,
    connection: pc.connectionState,
    routes,
    media,
    sendKbps: rate(out),
    receiveKbps: rate(incoming),
    loss: losses + packets ? Number(((100 * losses) / (losses + packets)).toFixed(2)) : null,
    verdict: verdict(routes, out + incoming > 0, ice),
  }
}
export class Diagnostics {
  samples: Snapshot[] = []
  last?: Snapshot
  relaySeen = false
  stalled: string[] = []
  private progress = slots.map(() => Date.now())
  missed = 0
  total = 0
  direct = 0
  started = Date.now()
  ended?: number
  states: { time: number; ice: string; connection: string }[] = []
  private readonly iceServers: number
  private interval?: number
  private listeners = new Set<() => void>()
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  private reading = false
  constructor(
    private call: Call,
    private id: string,
    private role: Role,
    private pc: RTCPeerConnection,
  ) {
    this.iceServers = pc.getConfiguration().iceServers?.length ?? 0
    const state = () => {
      if (this.ended) return
      this.states.push({ time: Date.now(), ice: pc.iceConnectionState, connection: pc.connectionState })
      void this.sample()
    }
    pc.addEventListener('iceconnectionstatechange', state)
    pc.addEventListener('connectionstatechange', state)
    this.interval = window.setInterval(() => void this.sample(), 1000)
    state()
  }
  private async sample() {
    if (this.reading || this.ended) return
    this.reading = true
    try {
      const report = await this.pc.getStats()
      if (this.ended) return
      const s = readStats(report, this.pc, this.last)
      this.stalled = []
      slots.forEach((key, i) => {
        const old = this.last?.media[i]
        const m = s.media[i]
        if (
          !this.call.media.remote[key] ||
          !old ||
          (m.rx > old.rx && (i % 2 === 1 || m.frames > old.frames))
        )
          this.progress[i] = s.time
        else if (s.time - this.progress[i] > 5000)
          this.stalled.push(['摄像头', '麦克风', '屏幕', '系统声音'][i])
      })
      this.last = s
      this.total++
      if (s.verdict === 'relay') this.relaySeen = true
      if (s.verdict === 'direct') this.direct++
      this.samples.push(s)
      if (this.samples.length > 3600) this.samples.shift()
    } catch {
      this.missed++
      this.last = undefined
    } finally {
      this.reading = false
      if (!this.ended) this.listeners.forEach((listener) => listener())
    }
  }
  stop() {
    clearInterval(this.interval)
    this.ended = Date.now()
    if (this.last && this.pc.iceConnectionState === 'failed')
      this.last = { ...this.last, ice: 'failed', verdict: 'failed' }
  }
  export() {
    const { started, ended, id, role, relaySeen, total, direct, missed, states, samples } = this
    const data = {
      schema: 1,
      version,
      started,
      ended,
      id,
      role,
      relaySeen,
      total,
      direct,
      missed,
      states,
      samples,
      iceServers: this.iceServers,
      localCandidates: this.call.candidates,
      remoteCandidates: this.call.remoteCandidates,
    }
    void window.together
      .save('diagnostics', JSON.stringify(data))
      .catch(() => this.call.fail('导出失败，请选择可写入的位置。'))
  }
}
