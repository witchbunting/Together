import type { Call } from './call'
export function parseVideo(text: string) {
  const value = text.trim()
  const plain = /^BV[0-9a-zA-Z]{10}$/.test(value)
  let url: URL
  try {
    url = new URL(plain ? 'https://www.bilibili.com/video/' + value : value)
  } catch {
    throw Error('请粘贴 B 站视频长链接或 BV 号。')
  }
  const match = /^\/video\/(BV[A-Za-z0-9]{10})\/?$/.exec(url.pathname)
  if (
    !match ||
    url.username ||
    url.password ||
    url.port ||
    !/^https?:$/.test(url.protocol) ||
    !['bilibili.com', 'www.bilibili.com', 'm.bilibili.com'].includes(url.hostname)
  )
    throw Error('暂支持 bilibili.com/video/BV… 或 BV 号。短链请先在浏览器打开，复制完整网址。')
  const p = url.searchParams.get('p') ?? '1',
    t = url.searchParams.get('t') ?? '0'
  if (!/^[1-9]\d{0,3}$/.test(p) || !/^\d{1,6}(\.\d+)?$/.test(t)) throw Error('分 P 或起始时间无效。')
  return match[1] + ':' + p + ':' + Math.floor(+t)
}
export function stamp(seconds: number) {
  const n = Math.floor(seconds)
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0')
}
type Sample = [number, number, boolean, boolean, number]
function valid(s: unknown): s is Sample {
  return (
    Array.isArray(s) &&
    s.length === 5 &&
    Number.isFinite(s[0]) &&
    s[0] >= 0 &&
    s[0] < 1e6 &&
    Number.isFinite(s[1]) &&
    s[1] >= 0.25 &&
    s[1] <= 4 &&
    typeof s[2] === 'boolean' &&
    typeof s[3] === 'boolean' &&
    Number.isFinite(s[4]) &&
    s[4] > 0 &&
    s[4] < 1e6
  )
}
function sync(s: Sample, delay = 0) {
  return (
    'sync:' +
    Math.min(s[4], s[0] + (s[2] ? delay * s[1] : 0)).toFixed(3) +
    ',' +
    s[1].toFixed(2) +
    ',' +
    (s[2] && !s[3] ? 1 : 0)
  )
}
const authKeys = new Set(['SESSDATA', 'DedeUserID', 'DedeUserID__ckMd5', 'bili_jct', 'buvid3'])
const cookieVal = /^[\x21-\x3a\x3c-\x7e]{1,512}$/
const shareKey = 'together.bili.share'
function loadShare() {
  try {
    return localStorage.getItem(shareKey) !== '0'
  } catch {
    return true
  }
}
export function validateAuthJson(raw: string): string | null {
  if (!raw || raw.length > 3000) return null
  try {
    const data = JSON.parse(raw)
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null
    const clean: Record<string, string> = {}
    for (const [k, v] of Object.entries(data)) {
      if (!authKeys.has(k) || typeof v !== 'string' || !cookieVal.test(v)) return null
      clean[k] = v
    }
    if (!clean.SESSDATA) return null
    return JSON.stringify(clean)
  } catch {
    return null
  }
}
export class Watch {
  phase: 'off' | 'sent' | 'asked' | 'active' = 'off'
  lead = false
  video = ''
  sample?: Sample
  localAccount: 'unknown' | 'guest' | 'signed' = 'unknown'
  peerAccount: 'unknown' | 'guest' | 'signed' = 'unknown'
  syncedFromPeer = false
  declinedSync = false
  shareAccount = loadShare()
  private manualSyncRequested = false
  private autoPushed = false
  private target?: Sample
  private at = 0
  private id = ''
  private timer = 0
  private expires = 0
  private lastReady = 0
  private hold = false
  private waiting = true
  private received = 0
  frameUrl = ''
  reloadKey = 0
  resolution = ''
  private resume?: Sample
  private rect = ''
  private generation = 0
  private action = ''
  constructor(private call: Call) {}
  setShareAccount(on: boolean) {
    this.shareAccount = on
    try {
      localStorage.setItem(shareKey, on ? '1' : '0')
    } catch {}
    this.call.update()
    if (on && this.call.peerReady && this.localAccount === 'signed' && this.peerAccount === 'guest')
      void this.pushAuth(true)
  }
  resetPeer() {
    this.peerAccount = 'unknown'
    this.declinedSync = false
    this.syncedFromPeer = false
    this.manualSyncRequested = false
    this.autoPushed = false
  }
  private sendAuth(payload: string) {
    this.call.send('bili:' + payload)
  }
  async refreshAccount() {
    try {
      const res = await window.together.player('account')
      if (res === 'signed' || res === 'guest') this.localAccount = res
    } catch {
      return
    }
    if (this.call.peerReady && (this.localAccount === 'signed' || this.localAccount === 'guest')) {
      this.sendAuth('state:' + this.localAccount)
      if (this.localAccount === 'signed' && this.peerAccount === 'guest' && this.shareAccount)
        void this.pushAuth()
    }
    this.call.update()
  }
  async onPeerReady() {
    await this.refreshAccount()
  }
  onLocalAccountChange(state: 'signed' | 'guest', fromLogout = false) {
    this.localAccount = state
    if (fromLogout) {
      this.declinedSync = true
      this.syncedFromPeer = false
      this.manualSyncRequested = false
    } else if (state === 'signed') {
      this.declinedSync = false
      this.syncedFromPeer = false
      this.manualSyncRequested = false
    }
    if (this.call.peerReady) {
      this.sendAuth('state:' + state)
      if (state === 'signed' && this.peerAccount === 'guest' && this.shareAccount)
        void this.pushAuth(true)
    }
    this.call.update()
  }
  async pushAuth(force = false) {
    if (!this.call.peerReady || !this.shareAccount || this.localAccount !== 'signed') return
    if (!force && this.autoPushed) return
    const raw = await window.together.player('export-auth').catch(() => '')
    const clean = validateAuthJson(raw)
    if (!clean) return
    this.autoPushed = true
    this.sendAuth('auth:' + clean)
  }
  requestPeerAuth() {
    if (!this.call.peerReady) return
    this.declinedSync = false
    this.manualSyncRequested = true
    this.sendAuth('need')
  }
  async receiveAuth(msg: string) {
    const body = msg.slice(5)
    if (body === 'state:signed' || body === 'state:guest') {
      const next = body === 'state:signed' ? 'signed' : 'guest'
      if (this.peerAccount === 'signed' && next === 'guest') this.autoPushed = false
      this.peerAccount = next
      if (next === 'guest' && this.localAccount === 'signed' && this.shareAccount)
        void this.pushAuth()
      this.call.update()
      return
    }
    if (body === 'need') {
      if (this.localAccount === 'signed' && this.shareAccount) void this.pushAuth(true)
      return
    }
    if (!body.startsWith('auth:')) return
    const clean = validateAuthJson(body.slice(5))
    if (!clean) return
    if (this.declinedSync && !this.manualSyncRequested) return
    if (this.localAccount === 'unknown') {
      const current = await window.together.player('account').catch(() => 'error')
      if (current === 'signed' || current === 'guest') this.localAccount = current
    }
    if (this.localAccount !== 'guest') return
    const result = await window.together.player('import-auth:' + clean).catch(() => 'error')
    if (result === 'signed') {
      this.localAccount = 'signed'
      this.syncedFromPeer = true
      this.manualSyncRequested = false
      if (this.call.peerReady) this.sendAuth('state:signed')
      this.call.update()
      if (this.phase === 'active') this.refresh()
    }
  }
  private send(op: string, value?: unknown) {
    this.call.send('tv:' + JSON.stringify([this.id, op, value]))
  }
  get status() {
    if (!this.sample) return '正在加载 B 站视频…'
    if (this.waiting && this.lead) return '等待对方缓冲'
    if (this.sample[3] || this.target?.[3]) return '正在缓冲'
    return this.sample[2] ? '同步播放中' : '已暂停'
  }
  private invite(id: string, video: string, lead: boolean) {
    this.id = id
    this.video = video
    this.lead = lead
    this.phase = lead ? 'sent' : 'asked'
    this.expires = window.setTimeout(() => this.stop('一起看邀请已过期。'), 60000)
    this.call.update()
  }
  offer(text: string) {
    if (this.phase !== 'off' || !this.call.peerReady || this.call.media.owner) return
    this.invite(crypto.randomUUID(), parseVideo(text), true)
    this.send('invite', this.video)
  }
  accept() {
    if (this.phase !== 'asked') return
    if (this.call.media.owner) return this.stop('请先停止共享屏幕。')
    this.send('yes')
    void this.open()
  }
  receive(msg: string) {
    let packet
    try {
      packet = JSON.parse(msg.slice(3))
    } catch {
      return
    }
    if (!Array.isArray(packet) || packet.length !== 3) return
    const [id, op, value] = packet
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) return
    if (
      op === 'invite' &&
      typeof value === 'string' &&
      /^BV[A-Za-z0-9]{10}:[1-9]\d{0,3}:\d{1,6}$/.test(value)
    ) {
      if (this.phase === 'sent' && this.call.role === 'answer') this.stop()
      if (this.phase !== 'off' || this.call.media.owner || this.call.media.requesting) {
        this.call.send('tv:' + JSON.stringify([id, 'stop', null]))
        return
      }
      this.invite(id, value, false)
      return
    }
    if (id !== this.id) return
    if (op === 'stop') {
      this.stop(this.phase === 'sent' ? '对方未加入一起看。' : '', false)
      return
    }
    if (op === 'yes' && this.phase === 'sent') {
      void this.open()
      return
    }
    if (this.phase !== 'active') return
    if (op === 'state' && !this.lead && valid(value)) {
      this.target = value
      this.at = performance.now()
      this.received = Date.now()
    } else if (op === 'wait' && this.lead && typeof value === 'boolean') {
      this.waiting = value
      this.received = Date.now()
    } else if (op === 'action' && this.lead && ['play', 'pause', 'back', 'next'].includes(value))
      this.action = value
  }
  control(cmd: string) {
    if (this.lead) this.action = cmd
    else this.send('action', cmd)
  }
  refresh() {
    if (this.phase !== 'active') return
    clearTimeout(this.timer)
    const prev = this.sample
    if (this.lead && prev) {
      this.resume = prev
      this.send('state', [prev[0], prev[1], false, true, prev[4]])
    }
    this.sample = undefined
    this.resolution = ''
    this.reloadKey++
    this.frameUrl = ''
    const video = prev ? this.video.replace(/:\d+$/, ':' + Math.floor(prev[0])) : this.video
    void this.open(video)
  }
  private async open(video = this.video) {
    clearTimeout(this.expires)
    const version = ++this.generation
    this.phase = 'active'
    this.received = this.lastReady = Date.now()
    this.call.update()
    this.expires = window.setTimeout(() => this.stop('播放器启动超时，请重试。'), 30000)
    try {
      const result = await window.together.player('open:' + video)
      if (this.generation !== version) return
      if (
        !window.together.systemPicker &&
        (result.startsWith('https://player.bilibili.com/player.html?') ||
          result.startsWith('https://www.bilibili.com/video/'))
      ) {
        this.frameUrl = result
        this.call.update()
      } else if (result !== 'ok') throw Error()
      clearTimeout(this.expires)
      this.rect = ''
      await this.tick(version)
    } catch {
      if (this.generation === version) this.stop('无法打开 B 站播放器。')
    }
  }
  place() {
    if (!window.together.systemPicker || this.phase !== 'active') return
    const r = document.querySelector('.watchSurface')?.getBoundingClientRect()
    const scale = devicePixelRatio
    const pip = document.querySelector('.floatingCamera')?.getBoundingClientRect()
    const rect =
      !r ||
      r.top < -0.5 ||
      r.bottom > innerHeight + 0.5 ||
      !r.width ||
      !r.height ||
      document.querySelector('.shade,.accountBox[open]')
        ? '0,0,0,0'
        : [
            r.left,
            r.top,
            r.width,
            r.height,
            ...(pip ? [pip.left - r.left, pip.top - r.top, pip.width, pip.height] : []),
          ]
            .map((n) => Math.max(0, Math.round(n * scale)))
            .join(',')
    if (rect === this.rect) return
    this.rect = rect
    void window.together
      .player('rect:' + rect)
      .then((result) => {
        if (result !== 'ok' && this.rect === rect) this.rect = ''
      })
      .catch(() => {
        if (this.rect === rect) this.rect = ''
      })
  }
  private async tick(version: number) {
    this.place()
    let cmd = 'read'
    const prev = this.sample
    if (this.lead && prev) {
      if (this.waiting && this.action === 'play') {
        this.hold = true
        cmd = 'pause'
      } else if (this.action === 'pause') {
        this.hold = false
        cmd = 'pause'
      } else if (this.waiting && prev[2]) {
        this.hold = true
        cmd = 'pause'
      } else if (this.action === 'play' || (this.hold && !this.waiting)) {
        cmd = 'play'
        this.hold = false
      } else if (this.action === 'back' || this.action === 'next')
        cmd = sync([
          Math.max(0, prev[0] + (this.action === 'back' ? -10 : 10)),
          prev[1],
          prev[2],
          false,
          prev[4],
        ])
      this.action = ''
    } else if (!this.lead) {
      cmd = this.target
        ? sync(this.target, Math.min(0.8, (performance.now() - this.at) / 1000))
        : 'pause'
    }
    const raw = await window.together.player(cmd).catch(() => 'null')
    if (version !== this.generation) return
    if (raw === 'closed') {
      this.stop()
      return
    }
    let data
    try {
      data = JSON.parse(raw)
    } catch {}
    if (Array.isArray(data) && data.length === 7) {
      const [width, height] = data.slice(5)
      if ([width, height].every((v) => Number.isInteger(v) && v > 0 && v <= 16384))
        this.resolution = width + '×' + height
      data = data.slice(0, 5)
    }
    if (valid(data) && this.resume) {
      const snapshot = this.resume
      this.resume = undefined
      const value = await window.together.player(sync(snapshot, 0)).catch(() => 'null')
      if (version !== this.generation) return
      try {
        data = JSON.parse(value)?.slice(0, 5)
      } catch {
        data = null
      }
    }
    if (valid(data)) {
      if (this.target && !this.target[3] && !data[3] && Math.abs(data[4] - this.target[4]) > 2)
        return this.stop('两端视频时长不同，请检查分 P 或播放权限。')
      this.sample = data
      this.lastReady = Date.now()
      if (this.lead) this.send('state', data)
      else this.send('wait', data[3])
    } else if (!this.lead) this.send('wait', true)
    if (Date.now() - this.lastReady > 30000)
      return this.stop('B 站未返回可用画面。请确认该视频允许外链播放，或在播放器内点击播放。')
    if (Date.now() - this.received > 35000) return this.stop('对方播放器长时间没有回应。')
    this.call.update()
    this.timer = window.setTimeout(() => void this.tick(version), 350)
  }
  stop(reason = '', notify = true) {
    if (this.phase === 'off') return
    if (notify) this.send('stop')
    if (this.phase === 'active') void window.together.player('close').catch(() => {})
    this.generation++
    clearTimeout(this.timer)
    clearTimeout(this.expires)
    this.phase = 'off'
    this.id = ''
    this.video = ''
    this.resolution = ''
    this.sample = this.target = this.resume = undefined
    this.hold = false
    this.waiting = true
    this.frameUrl = this.action = this.rect = ''
    if (reason) this.call.fail(reason)
    else this.call.update()
  }
}
