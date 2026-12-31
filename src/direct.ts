import { watchAnswer } from './bridge'
import { family, lifetime, parseSignal } from './signal'

const utf8 = new TextEncoder()
function encode(bytes: Uint8Array) {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}
const decode = (s: string) =>
  Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
function validAddress(host: string) {
  if (!/^[0-9a-f:.]{3,45}$/i.test(host)) return false
  if (host.includes(':')) {
    if (
      !/^[2-3f][a-f0-9]{3}:/i.test(host) ||
      (!['全局 IPv6'].includes(family(host)) && !/^f[cd]/i.test(host))
    )
      return false
    try {
      new URL('http://[' + host + ']/')
      return true
    } catch {
      return false
    }
  }
  return ['公网 IPv4', '内网 IPv4'].includes(family(host)) && !/^(127|0|169\.254)\./.test(host)
}
export function addresses(sdp: string) {
  return Array.from(
    new Set(
      sdp
        .split(/\r?\n/)
        .filter((l) => l.startsWith('a=candidate:'))
        .map((l) => l.split(/\s+/)[4])
        .filter(validAddress),
    ),
  ).slice(0, 6)
}
export const isDirect = (s: string) => /^together:\/\//i.test(s.trim())
export function readLink(text: string) {
  const m = /^together:\/\/1\/([0-9]{13})\/([A-Za-z0-9_-]{43})\/([0-9a-f:.,]{3,280})$/i.exec(text.trim())
  if (!m) throw Error('链接不完整，请重新复制整条链接。')
  const created = Number(m[1]),
    hosts = m[3].split(',')
  if (created < Date.now() - lifetime || created > Date.now() + 120000)
    throw Error('链接已过期或双方系统时间不一致，请重新创建。')
  if (hosts.length > 6 || !hosts.every(validAddress)) throw Error('链接中的连接地址无效。')
  return { created, hosts, secret: m[2] }
}
// The secret stays in the invitation. Only an opaque lookup token and authenticated
// ciphertext enter the native transport. Distinct AAD binds direction and link.
export async function box(secret: string, link: string) {
  const raw = decode(secret)
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
  const token = 'TG1' + encode(new Uint8Array(await crypto.subtle.digest('SHA-256', raw)))
  const aad = (role: string) => utf8.encode(link + '#' + role)
  return {
    token,
    async seal(text: string, role: 'offer' | 'answer') {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const cipher = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: aad(role) },
        key,
        utf8.encode(text),
      )
      return encode(iv) + encode(new Uint8Array(cipher))
    },
    async open(data: string, role: 'offer' | 'answer') {
      if (!/^[\w-]{40,185000}$/.test(data)) throw Error('无效的连接消息')
      const iv = decode(data.slice(0, 16))
      return new TextDecoder().decode(
        await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv, additionalData: aad(role) },
          key,
          decode(data.slice(16)),
        ),
      )
    },
  }
}
export type Paired = {
  id: string
  name: string
  hosts: string[]
  secret: string
  side: 0 | 1
  usedAt?: number
}
export function validPeer(p: Paired) {
  return (
    typeof p?.id === 'string' &&
    p.id.length > 0 &&
    p.id.length <= 64 &&
    typeof p.name === 'string' &&
    p.name.trim().length > 0 &&
    p.name.trim().length <= 40 &&
    (p.side === 0 || p.side === 1) &&
    typeof p.secret === 'string' &&
    /^[\w-]{43}$/.test(p.secret) &&
    Array.isArray(p.hosts) &&
    p.hosts.length > 0 &&
    p.hosts.length <= 6 &&
    p.hosts.every((h) => typeof h === 'string' && validAddress(h))
  )
}
export function newSecret() {
  return encode(crypto.getRandomValues(new Uint8Array(32)))
}
async function pairedBox(peer: Paired, outgoing: boolean) {
  const side = outgoing ? peer.side : 1 - peer.side
  const context = 'Together/paired/v1/' + side
  const key = await crypto.subtle.importKey('raw', decode(peer.secret), 'HKDF', false, ['deriveBits'])
  const bytes = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: utf8.encode(context) },
    key,
    256,
  )
  return box(encode(new Uint8Array(bytes)), context)
}
let standbyGeneration = 0
export async function startStandby(
  peers: Paired[],
  onIncoming: (req: { peer: Paired; offer: string; token: string }) => void,
) {
  const gen = ++standbyGeneration
  if (!peers.length) {
    stopStandby()
    return false
  }
  const map = new Map<string, { peer: Paired; secure: Awaited<ReturnType<typeof pairedBox>> }>()
  for (const peer of peers.slice(0, 12)) {
    const secure = await pairedBox(peer, false)
    map.set(secure.token, { peer, secure })
  }
  if (gen !== standbyGeneration) return false
  watchAnswer(async (msg) => {
    if (!msg.startsWith('REQ.') || msg.length <= 51 || msg[50] !== '.') return
    const token = msg.slice(4, 50)
    const entry = map.get(token)
    if (!entry) return
    try {
      const offer = await entry.secure.open(msg.slice(51), 'offer')
      parseSignal(offer)
      if (gen === standbyGeneration) onIncoming({ peer: entry.peer, offer, token })
    } catch {
      /* Ignore corrupt or invalid incoming request. */
    }
  })
  try {
    await window.together.wire('standby', Array.from(map.keys()).join(','))
    return true
  } catch {
    if (gen === standbyGeneration) watchAnswer()
    return false
  }
}
export function stopStandby() {
  standbyGeneration++
  watchAnswer()
  void window.together.wire('close', '').catch(() => {})
}
export async function replyIncoming(
  token: string,
  decision: 'NO' | { answer: string; peer: Paired },
) {
  if (decision === 'NO') {
    await window.together.wire('reply', token + '.NO').catch(() => {})
    return
  }
  const secure = await pairedBox(decision.peer, false)
  const cipher = await secure.seal(decision.answer, 'answer')
  await window.together.wire('reply', secure.token + '.ANS.' + cipher)
}
export async function sendRequest(peer: Paired, offerOutput: string) {
  const offer = parseSignal(offerOutput)
  const secure = await pairedBox(peer, true)
  const packet = 'REQ.' + secure.token + '.' + (await secure.seal(offerOutput, 'offer'))
  const host = await Promise.any(
    peer.hosts.map(async (h) => {
      const res = await window.together.wire('exchange', h + ' ' + packet)
      if (res !== 'RING') throw Error('No ring')
      return h
    }),
  ).catch(() => null)
  if (!host) return null
  return {
    host,
    async poll(): Promise<'WAIT' | 'NONE' | 'NO' | { answer: string }> {
      const res = await window.together.wire('exchange', host + ' POLL.' + secure.token)
      if (res === 'WAIT' || res === 'NO' || res === 'NONE') return res
      if (res.startsWith('ANS.')) {
        const answer = await secure.open(res.slice(4), 'answer')
        parseSignal(answer, offer.id)
        return { answer }
      }
      return 'NONE'
    },
  }
}
export async function publish(
  output: string,
  active: () => boolean,
  accept: (answer: string) => void,
  peer?: Paired,
) {
  const offer = parseSignal(output)
  const hosts = addresses(offer.sdp)
  if (!hosts.length) throw Error('未找到可用 IP 地址，请使用手动交换。')
  const secret = newSecret()
  const link = ['together://1', offer.created, secret, hosts.join(',')].join('/')
  const secure = peer ? await pairedBox(peer, true) : await box(secret, link)
  const packet = secure.token + '.' + (await secure.seal(output, 'offer'))
  if (!active()) return ''
  standbyGeneration++
  watchAnswer(async (data) => {
    try {
      const answer = await secure.open(data, 'answer')
      parseSignal(answer, offer.id)
      if (active()) accept(answer)
    } catch {
      /* Ignore unrelated, corrupt or replayed messages. */
    }
  })
  await window.together.wire('listen', packet).catch(() => {
    throw Error('无法开启直连端口 TCP 47683。请关闭其他待加入的邀请，或用手动交换。')
  })
  return peer ? '' : link
}
export function unpublish() {
  standbyGeneration++
  watchAnswer()
  void window.together.wire('close', '').catch(() => {})
}
export async function retrieve(link: string, peer?: Paired) {
  const { secret, hosts } = peer ?? readLink(link)
  const secure = peer ? await pairedBox(peer, false) : await box(secret, link)
  const { host, offer } = await Promise.any(
    hosts.map(async (host) => {
      const encrypted = await window.together.wire('exchange', host + ' ' + secure.token)
      const offer = await secure.open(encrypted, 'offer')
      parseSignal(offer)
      return { host, offer }
    }),
  ).catch(() => {
    throw Error(
      '无法取得邀请。请确认对方仍在等待，且 TCP 47683 可达。可换有公网地址的一方创建链接，或用手动交换。',
    )
  })
  return {
    offer,
    async reply(answer: string) {
      const data = await secure.seal(answer, 'answer')
      const result = await window.together.wire('exchange', host + ' ' + secure.token + '.' + data)
      if (result !== 'ok') throw Error('应答未送达')
    },
  }
}
