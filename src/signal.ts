export const slots = ['camera', 'mic', 'screen', 'sound'] as const
export type Slot = (typeof slots)[number]
export type Role = 'offer' | 'answer'
export type Signal = { version: 1; id: string; type: Role; created: number; sdp: string }
export const lifetime = 10 * 60_000
export function parseSignal(text: string, expectedId?: string): Signal {
  let v
  try {
    if (text.length > 131072) throw Error()
    v = JSON.parse(text.trim())
  } catch {
    throw Error('请粘贴完整的 Together 连接信息。')
  }
  if (
    v?.version !== 1 ||
    typeof v.id !== 'string' ||
    !/^[a-f0-9-]{36}$/.test(v.id) ||
    typeof v.sdp !== 'string' ||
    !Number.isSafeInteger(v.created)
  )
    throw Error('连接信息格式或版本错误。')
  if (Date.now() - v.created > lifetime || v.created > Date.now() + 120000)
    throw Error('连接信息已过期或系统时间不一致，请重新创建。')
  if (expectedId ? v.type !== 'answer' || expectedId !== v.id : v.type !== 'offer')
    throw Error('会话不匹配，请检查邀请和应答。')
  const lines = v.sdp.split(/\r?\n/)
  const media = lines
    .filter((x: string) => x.startsWith('m='))
    .map((x: string) => x.split(' ')[0].slice(2))
  if (
    lines[0] !== 'v=0' ||
    media.join() !== 'video,audio,video,audio,application' ||
    lines.filter((x: string) => x.startsWith('a=mid:')).join() !==
      'a=mid:0,a=mid:1,a=mid:2,a=mid:3,a=mid:4' ||
    !lines.includes('a=group:BUNDLE 0 1 2 3 4')
  )
    throw Error('SDP 媒体布局不兼容。')
  const candidates = lines.filter((x: string) => x.startsWith('a=candidate:'))
  if (!candidates.length || candidates.some((x: string) => x.split(/\s+/)[7] !== 'host'))
    throw Error('未找到有效的本机候选，拒绝中继或外部候选。')
  return v
}
export function family(x?: string) {
  if (!x) return '未知'
  if (/\.local\.?$/i.test(x)) return 'mDNS'
  if (x.includes(':'))
    return /^[23][a-f0-9]{3}:/i.test(x) && !/^2001:0?db8:/i.test(x) ? '全局 IPv6' : '本地 IPv6'
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(x) || x.split('.').some((part) => Number(part) > 255))
    return '未知'
  if (Number(x.split('.')[0]) >= 224 || /^(0|192\.0\.2|198\.51\.100|203\.0\.113|198\.1[89])\./.test(x))
    return '特殊 IPv4'
  return /^(127|10|192\.168|169\.254|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[78]\d|9\d|1[01]\d|12[0-7]))\./.test(
    x,
  )
    ? '内网 IPv4'
    : '公网 IPv4'
}
export function summary(sdp: string) {
  const kinds = [
    ...new Set(
      sdp
        .split(/\r?\n/)
        .filter((x) => x.startsWith('a=candidate:'))
        .map((x) => family(x.split(' ')[4])),
    ),
  ]
  return (
    kinds.join('、') +
    (kinds.some((x) => x === '全局 IPv6' || x === '公网 IPv4')
      ? ''
      : ' · 缺少公网候选，异地连接可能失败')
  )
}
