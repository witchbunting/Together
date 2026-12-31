import { addresses, newSecret, validPeer, type Paired } from './direct'
import type { Call } from './call'

const v2Key = 'together.peers.v2'
const v1Key = 'together.peer.v1'
const maxPeers = 12

function loadList(): Paired[] {
  try {
    const raw = JSON.parse(localStorage.getItem(v2Key) ?? 'null')
    if (Array.isArray(raw)) {
      return raw
        .filter(validPeer)
        .sort((a, b) => (b.usedAt ?? 0) - (a.usedAt ?? 0))
        .slice(0, maxPeers)
    }
  } catch {}
  try {
    const legacy = JSON.parse(localStorage.getItem(v1Key) ?? 'null')
    if (legacy && typeof legacy === 'object') {
      const migrated: Paired = {
        id: crypto.randomUUID(),
        name: '已保存设备',
        hosts: legacy.hosts,
        secret: legacy.secret,
        side: legacy.side,
        usedAt: Date.now(),
      }
      if (validPeer(migrated)) {
        localStorage.setItem(v2Key, JSON.stringify([migrated]))
        localStorage.removeItem(v1Key)
        return [migrated]
      }
    }
  } catch {}
  return []
}

function persist(list: Paired[]) {
  localStorage.setItem(v2Key, JSON.stringify(list))
  try {
    localStorage.removeItem(v1Key)
  } catch {}
}

export class Pair {
  list: Paired[] = loadList()
  currentId = ''
  pending: 'sent' | 'received' | '' = ''
  private secret = ''
  active = false
  constructor(private call: Call) {}
  get saved(): Paired | undefined {
    return this.list[0]
  }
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
    const hosts = this.hosts
    const existing = this.list.find((p) => p.id === this.currentId || p.secret === this.secret)
    const id = existing?.id ?? crypto.randomUUID()
    const name =
      existing?.name ??
      (this.list.length === 0 ? '已保存设备' : '已保存设备 ' + (this.list.length + 1))
    const peer: Paired = { id, name, secret: this.secret, side, hosts, usedAt: Date.now() }
    if (!validPeer(peer)) return false
    const next = [peer, ...this.list.filter((p) => p.id !== id)].slice(0, maxPeers)
    try {
      persist(next)
    } catch {
      return false
    }
    this.list = next
    this.currentId = id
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
      if (this.pending === 'received' || (this.pending === 'sent' && this.call.role === 'offer'))
        return
      this.secret = secret
      this.pending = 'received'
      this.call.update()
    } else if (this.pending && secret === this.secret) {
      if (type === 'yes' && this.pending === 'sent' && !this.save(0)) return this.failed()
      this.reset()
    }
  }
  refresh(id = this.currentId || this.saved?.id) {
    const target = this.list.find((p) => p.id === id)
    if (!target || !this.hosts.length) return
    this.currentId = target.id
    this.secret = target.secret
    if (!this.save(target.side)) this.call.fail('无法更新已配对地址。')
    this.secret = ''
  }
  rename(id: string, rawName: string) {
    const name = rawName.trim()
    if (!name || name.length > 40) return
    const target = this.list.find((p) => p.id === id)
    if (!target) return
    const next = this.list.map((p) => (p.id === id ? { ...p, name } : p))
    try {
      persist(next)
      this.list = next
      this.call.update()
    } catch {
      this.call.fail('无法保存设备名称。')
    }
  }
  forget(id?: string) {
    try {
      const next = id ? this.list.filter((p) => p.id !== id) : []
      if (next.length) persist(next)
      else {
        localStorage.removeItem(v2Key)
        localStorage.removeItem(v1Key)
      }
      this.list = next
      if (!id || this.currentId === id) {
        this.currentId = ''
        this.active = false
      }
      this.call.syncStandby()
      this.call.update()
    } catch {
      this.call.fail('无法清除本机配对。')
    }
  }
  close() {
    this.active = false
    this.currentId = ''
    this.pending = ''
    this.secret = ''
  }
}
