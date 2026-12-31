import { cameraTrack, confirmVideo, deviceError } from './camera'
import type { Call } from './call'
import { slots, type Slot } from './signal'

import { tune, limits, type Mode } from './quality'

export class Media {
  mode: Mode = '均衡'
  adjusting = false
  private queue = Promise.resolve()
  setMode(mode: Mode) {
    this.mode = mode
    this.retune()
  }
  private retune() {
    this.queue = this.queue.then(async () => {
      if (!this.active) return
      this.adjusting = true
      this.call.update()
      const sharing = !!this.local.screen
      const mode = this.mode
      const results = await Promise.allSettled(
        (['camera', 'screen'] as const).map((slot) => {
          const sender = this.call.pc
            ?.getTransceivers()
            .find((t) => t.mid === String(slots.indexOf(slot)))?.sender
          if (sender?.track) return tune(sender, slot, mode, sharing)
        }),
      )
      this.adjusting = false
      if (!this.active) return
      if (results.some((r) => r.status === 'rejected' || r.value === false))
        this.call.fail('部分画质设置未生效，已保持通话。')
      else this.call.update()
    })
  }
  local: Partial<Record<Slot, MediaStreamTrack>> = {}
  remote: Partial<Record<Slot, boolean>> = {}
  busy = new Set<Slot>()
  constructor(private call: Call) {}
  private get active() {
    return this.call.media === this && this.call.pc !== undefined
  }
  sync() {
    if (!this.active) return
    this.call.send('media:' + slots.map((s) => (this.local[s]?.enabled ? '1' : '0')).join(''))
    this.call.update()
  }
  owner: 'self' | 'peer' | null = null
  requesting = false
  displays: { id: string; name: string }[] = []
  displayId = ''
  private expiry?: number
  surface: 'screen' | 'window' = 'screen'
  loading = false
  private generation = 0
  get sharingWindow() {
    return (
      this.displayId.startsWith('window:') ||
      this.local.screen?.getSettings().displaySurface === 'window'
    )
  }
  private choose() {
    this.owner = 'self'
    this.requesting = false
    this.expiry = window.setTimeout(() => this.cancel(), 60000)
    void this.loadSources('screen')
  }
  async loadSources(kind: 'screen' | 'window') {
    if (!this.active || this.owner !== 'self' || this.local.screen || this.busy.has('screen')) return
    const seq = ++this.generation
    this.surface = kind
    this.displays = []
    this.loading = true
    this.call.update()
    const sources = await window.together.displays(kind).catch(() => [])
    if (!this.active || this.owner !== 'self' || seq !== this.generation) return
    this.displays = sources
    this.loading = false
    this.call.update()
  }
  request() {
    if (this.owner || this.requesting || !this.active || this.call.channel?.readyState !== 'open') return
    if (this.call.role === 'offer') {
      this.call.send('occupied')
      void this.choose()
    } else {
      this.requesting = true
      this.call.send('request')
      this.call.update()
    }
  }
  cancel() {
    if (this.owner !== 'self' || !this.active) return
    clearTimeout(this.expiry)
    this.owner = null
    this.displays = []
    this.displayId = ''
    this.call.send('free')
    this.call.update()
  }
  receive(message: string) {
    if (this.call.role === 'offer' && message === 'request') {
      if (!this.owner && this.call.watch.phase === 'off') {
        this.owner = 'peer'
        this.call.send('grant')
      } else this.call.send('busy')
    }
    if (this.call.role === 'answer') {
      if (message === 'occupied') this.owner = 'peer'
      if (message === 'busy') {
        this.requesting = false
        this.call.fail('对方正在共享或选择屏幕。')
      }
      if (message === 'grant' && this.requesting) void this.choose()
    }
    if (message === 'free' && this.owner === 'peer') this.owner = null
    if (/^media:[01]{4}$/.test(message)) {
      slots.forEach((s, i) => (this.remote[s] = message[6 + i] === '1'))
    }
    this.call.update()
  }
  private async attach(slot: Slot, track?: MediaStreamTrack) {
    if (!this.active) {
      track?.stop()
      return
    }
    const old = this.local[slot]
    const sender = this.call.pc
      ?.getTransceivers()
      .find((t) => t.mid === String(slots.indexOf(slot)))?.sender
    try {
      if (!sender) throw Error('媒体通道未就绪。')
      await sender.replaceTrack(track ?? null)
      if (!this.active) {
        track?.stop()
        return
      }
      old?.stop()
      this.local[slot] = track
      if (track) {
        track.onended = () => {
          if (this.local[slot] === track) this.ended(slot)
        }
        if (track.readyState === 'ended') this.ended(slot)
      }
      this.sync()
      if (slot === 'camera' || slot === 'screen') this.retune()
    } catch (e) {
      track?.stop()
      throw e
    }
  }
  private ended(slot: Slot) {
    if (slot === 'screen') {
      void this.finish().catch(() => {})
      return
    }
    void this.attach(slot).catch(() => {})
    if (this.active) this.call.fail('设备已断开，请检查后重新开启。')
  }
  private async run(slot: Slot, task: () => Promise<void>) {
    if (!this.active || this.busy.has(slot)) return
    this.busy.add(slot)
    this.call.error = ''
    this.call.update()
    try {
      await task()
    } catch (e) {
      if (this.active) this.call.fail(deviceError(e, slot === 'camera'))
    } finally {
      this.busy.delete(slot)
      if (this.active) this.call.update()
    }
  }
  private checking?: MediaStreamTrack
  switchCamera(id: string, label: string) {
    return this.run('camera', async () => {
      if (this.local.camera) {
        const next = await cameraTrack(id, this.mode, !!this.local.screen)
        if (!this.active || !this.local.camera) {
          next.stop()
          return
        }
        this.checking = next
        try {
          await confirmVideo(next)
        } finally {
          this.checking = undefined
        }
        if (!this.active || !this.local.camera) {
          next.stop()
          return
        }
        await this.attach('camera', next)
      }
      if (this.active) this.call.selectCamera(id, label)
    })
  }
  toggle(slot: 'camera' | 'mic', id: string) {
    return this.run(slot, async () => {
      if (this.local[slot]) return this.attach(slot)
      const deviceId = id ? { exact: id } : undefined
      if (slot === 'camera')
        return this.attach(slot, await cameraTrack(id, this.mode, !!this.local.screen))
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      await this.attach(slot, stream.getAudioTracks()[0])
    })
  }
  private async capture(audio: boolean) {
    await window.together.select(this.displayId)
    return navigator.mediaDevices.getDisplayMedia({
      video: {
        ...limits(this.mode, 'screen', true),
        displaySurface: this.surface === 'window' ? 'window' : 'monitor',
      },
      systemAudio: audio ? 'include' : 'exclude',
      audio: audio ? ({ restrictOwnAudio: true } as MediaTrackConstraints) : false,
    } as DisplayMediaStreamOptions)
  }
  share(id: string, audio: boolean) {
    if (this.owner !== 'self' || this.local.screen || !this.displays.some((d) => d.id === id)) return
    return this.run('screen', async () => {
      clearTimeout(this.expiry)
      this.displayId = id
      try {
        let stream
        try {
          stream = await this.capture(audio)
        } catch (e) {
          if (!audio || (e as Error).name !== 'NotReadableError' || !this.active) throw e
          stream = await this.capture(false)
        }
        const video = stream.getVideoTracks()[0],
          sound = stream.getAudioTracks()[0]
        if (
          window.together.systemPicker &&
          !window.together.mobile &&
          video.getSettings().displaySurface !== (this.surface === 'window' ? 'window' : 'monitor')
        ) {
          stream.getTracks().forEach((t) => t.stop())
          if (this.active)
            this.call.fail('共享类型与所选内容不一致，已取消。请在系统窗口中选择相同类型。')
          return
        }
        try {
          video.contentHint = 'detail'
          await this.attach('screen', video)
          this.displays = []
          if (sound && this.local.screen) await this.attach('sound', sound)
          else {
            sound?.stop()
            if (audio && this.active) this.call.fail('未能获取系统声音，正在仅共享画面。')
          }
        } catch (e) {
          sound?.stop()
          if (!this.local.screen) {
            video.stop()
            throw e
          }
          if (this.active) this.call.fail('系统声音不可用，正在仅共享画面。')
        }
      } finally {
        if (!this.local.screen) this.cancel()
      }
    })
  }
  private heldSound?: MediaStreamTrack
  toggleSound() {
    return this.run('sound', async () => {
      // WebView2 binds the loopback grant to the screen picker. Detach the sender and
      // silence its source until resumed without opening a second display picker.
      if (window.together.systemPicker && this.local.sound) {
        const sound = this.local.sound
        this.heldSound = sound
        sound.enabled = false
        delete this.local.sound
        await this.attach('sound')
        return
      }
      if (this.local.sound) return this.attach('sound')
      if (this.heldSound?.readyState === 'live') {
        const resumed = this.heldSound
        this.heldSound = undefined
        resumed.enabled = true
        return this.attach('sound', resumed)
      }
      if (window.together.systemPicker) {
        this.call.fail(
          window.together.mobile
            ? '请停止共享后勾选分享声音，并允许录音权限。'
            : '请停止共享后重新选择整个屏幕，并在系统对话框勾选「共享时包含系统音频」。',
        )
        return
      }
      if (!this.local.screen) return
      const s = await this.capture(true)
      s.getVideoTracks().forEach((t) => t.stop())
      const track = s.getAudioTracks()[0]
      if (this.local.screen?.readyState !== 'live') {
        track?.stop()
        return
      }
      if (!track) throw Error()
      await this.attach('sound', track)
    })
  }
  private async finish() {
    this.heldSound?.stop()
    this.heldSound = undefined
    this.local.screen?.stop()
    this.local.sound?.stop()
    delete this.local.screen
    delete this.local.sound
    this.sync()
    try {
      await Promise.all([this.attach('screen'), this.attach('sound')])
    } finally {
      this.cancel()
    }
  }
  stopShare() {
    return this.run('screen', () => this.finish())
  }
  stop() {
    this.checking?.stop()
    clearTimeout(this.expiry)
    this.heldSound?.stop()
    for (const track of Object.values(this.local)) track?.stop()
    this.local = {}
    this.remote = {}
  }
}
