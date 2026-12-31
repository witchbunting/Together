import { Watch } from './watch'
import { Pair } from './pair'
import { rememberedCamera, rememberCamera } from './camera'
import { isDirect, publish, unpublish, retrieve } from './direct'
import { Diagnostics } from './diagnostics'
import { Media } from './media'
import { parseSignal, slots, summary, lifetime, type Signal, type Role, type Slot } from './signal'

export class Call {
  watch = new Watch(this)
  pair = new Pair(this)
  reconnecting = false
  diagnostics?: Diagnostics
  media = new Media(this)
  pc?: RTCPeerConnection
  channel?: RTCDataChannel
  role?: Role
  id = ''
  phase: 'idle' | 'gathering' | 'waiting' | 'connecting' | 'online' | 'lost' = 'idle'
  error = ''
  output = ''
  candidates = ''
  remoteCandidates = ''
  tracks: Partial<Record<Slot, MediaStreamTrack>> = {}
  private cancelGathering?: () => void
  timer?: number
  lastSeen = new Set<string>()
  constructor(public update: () => void) {}
  fail(message: string) {
    this.error = message
    this.update()
  }
  private set(phase: Call['phase']) {
    this.phase = phase
    this.update()
  }
  private timeout(pc: RTCPeerConnection, ms: number, message: string) {
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => {
      if (pc === this.pc) this.close(message)
    }, ms)
  }
  private setup(role: Role, id: string) {
    const pc = (this.pc = new RTCPeerConnection({
      iceServers: [],
      iceTransportPolicy: 'all',
      bundlePolicy: 'max-bundle',
    }))
    this.role = role
    this.id = id
    this.error = ''
    this.candidates = ''
    this.remoteCandidates = ''
    this.diagnostics = new Diagnostics(this, id, role, pc)
    this.set('gathering')
    pc.onconnectionstatechange = () => {
      if (pc !== this.pc) return
      const state = pc.connectionState
      if (state === 'failed' || state === 'closed') this.close(this.failConnection(pc))
      else if (state === 'disconnected') {
        this.set('lost')
        this.timeout(pc, 20000, '连接中断，请重新创建邀请。')
      } else if (state === 'connected' && this.channel?.readyState === 'open') this.online(pc)
    }
    pc.ontrack = (e) => {
      if (pc !== this.pc) return
      const key = slots[Number(e.transceiver.mid)]
      if (key) this.tracks[key] = e.track
      this.update()
    }
    const bind = (dc: RTCDataChannel) => {
      if (pc !== this.pc || this.channel || dc.label !== 'together') {
        dc.close()
        return
      }
      this.channel = dc
      dc.onopen = () => this.online(pc)
      dc.onclose = () => {
        if (this.pc === pc) this.close('对方已离开或连接中断。')
      }
      dc.onmessage = (e) => {
        if (this.pc !== pc || typeof e.data !== 'string') return
        if (e.data.length > (e.data.startsWith('bili:') ? 4096 : 512)) return
        if (e.data === 'bye') this.close('对方已挂断。')
        else if (e.data === 'hello') this.send('ready')
        else if (e.data === 'ready') {
          const first = !this.peerReady
          this.peerReady = true
          if (this.phase === 'online') clearTimeout(this.timer)
          if (first) void this.watch.onPeerReady()
          this.update()
        } else if (e.data.startsWith('pair:')) this.pair.receive(e.data)
        else if (e.data.startsWith('tv:')) this.watch.receive(e.data)
        else if (e.data.startsWith('bili:')) void this.watch.receiveAuth(e.data)
        else this.media.receive(e.data)
      }
    }
    if (role === 'offer') {
      const streams = [new MediaStream(), new MediaStream()]
      slots.forEach((_, i) =>
        pc.addTransceiver(i % 2 ? 'audio' : 'video', {
          direction: 'sendrecv',
          streams: [streams[Math.floor(i / 2)]],
        }),
      )
      bind(pc.createDataChannel('together'))
    } else pc.ondatachannel = (e) => bind(e.channel)
    return pc
  }
  peerReady = false
  fast = false
  cameraId = rememberedCamera().id
  selectCamera(id: string, label: string) {
    this.cameraId = id
    rememberCamera(id, label)
    this.update()
  }
  private generation = 0
  private failConnection(pc: RTCPeerConnection) {
    const noPublic = this.candidates.includes('缺少公网') && this.remoteCandidates.includes('缺少公网')
    if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed')
      return '直连失败：网络已连通，加密或控制通道建立失败。请双方更新到同一版再试。'
    if (noPublic)
      return '直连失败：双方都没有公网候选。请检查是否同一局域网，异地请换有可达 IPv6 的网络。'
    if (this.fast)
      return '直连失败：链接已交换，但媒体通道未连通。请检查双方 UDP、防火墙和 IPv6 可达性。'
    return '直连失败：请确认邀请方已应用应答，并检查双方 UDP、NAT 和防火墙。'
  }
  send(value: string) {
    if (this.channel?.readyState === 'open') this.channel.send(value)
  }
  private online(pc: RTCPeerConnection) {
    if (pc !== this.pc) return
    clearTimeout(this.timer)
    this.error = ''
    this.output = ''
    if (this.reconnecting && !this.pair.active) this.pair.refresh()
    this.set('online')
    this.send('hello')
    if (!this.peerReady) this.timeout(pc, 15000, '对方未回应控制消息，请重新连接。')
  }
  private async find(pc: RTCPeerConnection, listening: boolean) {
    const peer = this.pair.saved!
    const searching = () => this.pc === pc && this.phase === 'waiting'
    // Prefer the original requester as listener if both directions work.
    while (searching()) {
      const result = await retrieve('', peer).catch(() => null)
      if (!searching()) return
      if (result && !this.lastSeen.has(parseSignal(result.offer).id)) {
        if (listening && peer.side === 0) await new Promise((r) => setTimeout(r, 3200))
        if (!searching()) return
        this.close()
        await this.start(result.offer, true, true, result)
        return
      }
      await new Promise((r) => setTimeout(r, 1800))
    }
  }
  async start(
    input?: string,
    fast = false,
    paired = false,
    prepared?: Awaited<ReturnType<typeof retrieve>>,
  ) {
    if (this.phase !== 'idle') return
    const generation = ++this.generation
    if (paired && !this.pair.saved) return
    this.reconnecting = paired
    let automatic = prepared
    this.fast = fast || !!(input && isDirect(input))
    if (input && this.fast && !paired) {
      this.error = ''
      this.set('gathering')
      try {
        automatic = await retrieve(input.trim())
        if (generation !== this.generation) return
        input = automatic.offer
      } catch (e) {
        if (generation === this.generation) this.close((e as Error).message)
        return
      }
    }
    let invite: Signal | undefined
    if (input !== undefined) {
      try {
        invite = parseSignal(input)
        if (this.lastSeen.has(invite.id)) throw Error('邀请已使用，请重新创建。')
      } catch (e) {
        if (this.fast) this.set('idle')
        return this.fail((e as Error).message)
      }
    }
    const role = invite ? 'answer' : 'offer'
    const pc = this.setup(role, invite?.id ?? crypto.randomUUID())
    this.timeout(pc, 15000, 'ICE 候选收集超时，请检查网络后重试。')
    try {
      if (invite) {
        this.remoteCandidates = summary(invite.sdp)
        await pc.setRemoteDescription({ type: 'offer', sdp: invite.sdp })
        if (this.pc !== pc) return
        const streams = [new MediaStream(), new MediaStream()]
        pc.getTransceivers().forEach((t, i) => {
          t.direction = 'sendrecv'
          t.sender.setStreams(streams[Math.floor(i / 2)])
        })
      }
      await pc.setLocalDescription(invite ? await pc.createAnswer() : await pc.createOffer())
      if (this.pc !== pc) return
      if (pc.iceGatheringState !== 'complete')
        await new Promise<void>((resolve) => {
          this.cancelGathering = resolve
          pc.onicegatheringstatechange = () => {
            if (pc.iceGatheringState === 'complete') resolve()
          }
        })
      pc.onicegatheringstatechange = null
      if (this.pc !== pc) return
      const sdp = pc.localDescription!.sdp
      const output = JSON.stringify({ version: 1, id: this.id, type: role, created: Date.now(), sdp })
      parseSignal(output, invite?.id)
      this.candidates = summary(sdp)
      if (this.fast && !invite) {
        let listening = true
        const link = await publish(
          output,
          () => this.pc === pc,
          (answer) => void this.accept(answer),
          paired ? this.pair.saved : undefined,
        ).catch((e) => {
          if (!paired) throw e
          listening = false
          return ''
        })
        if (this.pc !== pc) return
        this.output = link
        if (paired) {
          this.set('waiting')
          this.timeout(
            pc,
            60000,
            '未找到已配对设备。请双方同时点连接。地址变化或 TCP 47683 不可达时，请用新邀请重新配对。',
          )
          void this.find(pc, listening)
          return
        }
      } else if (automatic) {
        this.set('connecting')
        try {
          await automatic.reply(output)
        } catch {
          if (this.pc === pc && !this.peerReady)
            this.close('应答未送达，请确认邀请仍有效并重新创建链接。')
          return
        }
        if (this.pc !== pc || this.channel?.readyState === 'open') return
      } else this.output = output
      this.lastSeen.add(this.id)
      this.set(invite ? 'connecting' : 'waiting')
      this.timeout(
        pc,
        invite ? (automatic ? 45000 : 90000) : lifetime,
        automatic
          ? '媒体直连超时。请检查双方 UDP 和防火墙。'
          : invite
            ? '等待直连超时，请确认对方已导入应答并检查网络。'
            : '邀请已过期，请重新创建。',
      )
    } catch (e) {
      if (this.pc === pc) this.close('协商失败。' + (e as Error).message.slice(0, 110))
    }
  }
  async accept(input: string) {
    const pc = this.pc
    if (!pc || this.phase !== 'waiting') return
    let answer
    try {
      answer = parseSignal(input, this.id)
    } catch (e) {
      return this.fail((e as Error).message)
    }
    this.error = ''
    if (this.fast) unpublish()
    this.output = ''
    this.set('connecting')
    this.remoteCandidates = summary(answer.sdp)
    this.timeout(pc, 45000, '直连超时，可能缺少可达地址或被防火墙拦截。')
    try {
      await pc.setRemoteDescription({ type: 'answer', sdp: answer.sdp })
    } catch {
      if (this.pc === pc) this.close('无法应用应答，请重新建立会话。')
    }
  }
  close(reason = '') {
    const pc = this.pc
    this.generation++
    if (this.fast && this.role === 'offer') unpublish()
    this.fast = false
    this.reconnecting = false
    this.watch.stop('', false)
    this.watch.resetPeer()
    this.pair.close()
    if (pc) this.diagnostics?.stop()
    this.cancelGathering?.()
    this.cancelGathering = undefined
    this.pc = undefined
    clearTimeout(this.timer)
    this.send('bye')
    this.channel?.close()
    this.channel = undefined
    this.peerReady = false
    this.media.stop()
    this.media = new Media(this)
    pc?.close()
    this.tracks = {}
    this.output = ''
    this.role = undefined
    this.error = reason
    this.set('idle')
  }
}
