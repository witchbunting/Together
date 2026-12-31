import { addresses, newSecret, validPeer, type Paired } from './direct'
import type { Call } from './call'
const key = 'together.peer.v1'
function load(): Paired | undefined {
  try {
    const p = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (validPeer(p)) return p
  } catch {}
}
export class Pair {
  saved = load()
  pending: 'sent' | 'received' | '' = ''
  private secret = ''
  active = false
  constructor(private call: Call) {}
  private get hosts() {
    return addresses(this.call.pc?.remoteDescription?.sdp || '')
  }
  request() {
    if (!this.call.peerReady || this.pending || this.active) return
    if (!this.hosts.length) return this.call.fail('没有可记忆的 IP 地址。')
    this.pending = 'sent'
    this.secret = newSecret()
    this.call.send('pair:ask:' + this.secret)
    this.call.update()
  }
  private save(side: 0 | 1) {
    const peer = { secret: this.secret, side, hosts: this.hosts }
    if (!validPeer(peer)) return false
    try {
      localStorage.setItem(key, JSON.stringify(peer))
    } catch {
      return false
    }
    this.saved = peer
    this.active = true
    return true
  }
  confirm() {
    if (this.pending !== 'received') return
    if (!this.save(1)) return this.failed()
    this.call.send('pair:yes:' + this.secret)
    this.reset()
  }
  private failed() {
    this.cancel()
    this.call.fail('无法保存配对。请检查本地存储和可用网络地址。')
  }
  private reset() {
    this.pending = ''
    this.secret = ''
    this.call.update()
  }
  cancel() {
    if (this.pending) this.call.send('pair:no:' + this.secret)
    this.reset()
  }
  receive(msg: string) {
    if (this.active || !this.call.peerReady) return
    const parts = /^pair:(ask|yes|no):([\w-]{43})$/.exec(msg)
    if (!parts) return
    const [, type, secret] = parts
    if (type === 'ask') {
      if (this.pending === 'received' || (this.pending === 'sent' && this.call.role === 'offer')) return
      this.secret = secret
      this.pending = 'received'
      this.call.update()
    } else if (this.pending && secret === this.secret) {
      if (type === 'yes' && this.pending === 'sent' && !this.save(0)) return this.failed()
      this.reset()
    }
  }
  refresh() {
    if (!this.saved || !this.hosts.length) return
    this.secret = this.saved.secret
    if (!this.save(this.saved.side)) this.call.fail('无法更新已配对地址。')
    this.secret = ''
  }
  forget() {
    try {
      localStorage.removeItem(key)
      this.saved = undefined
      this.active = false
      this.call.update()
    } catch {
      this.call.fail('无法清除本机配对。')
    }
  }
  close() {
    this.active = false
    this.pending = ''
    this.secret = ''
  }
}
