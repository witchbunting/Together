import QRCode from 'qrcode'
import { isDirect } from './direct'

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:'
const DECODE = new Int16Array(128).fill(-1)
for (let i = 0; i < ALPHABET.length; i++) DECODE[ALPHABET.charCodeAt(i)] = i

const CHUNK_SIZE = 380
const MAX_FRAMES = 32
const MAX_DECOMPRESSED = 131072
const FRAME_RE = /^TGQ1:([0-9A-Z]{4}):([1-9][0-9]?)\/([1-9][0-9]?):([0-9A-Z $%*+\-./:]+)$/

export function encodeBase45(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 2) {
    if (i + 1 < bytes.length) {
      const x = (bytes[i] << 8) + bytes[i + 1]
      const e = Math.floor(x / 2025)
      const rem = x % 2025
      const d = Math.floor(rem / 45)
      const c = rem % 45
      out += ALPHABET[c] + ALPHABET[d] + ALPHABET[e]
    } else {
      const x = bytes[i]
      const d = Math.floor(x / 45)
      const c = x % 45
      out += ALPHABET[c] + ALPHABET[d]
    }
  }
  return out
}

export function decodeBase45(input: string): Uint8Array {
  if (!input.length || input.length % 3 === 1) throw Error('Base45 长度无效')
  const val = (index: number) => {
    const code = input.charCodeAt(index)
    const v = code < 128 ? DECODE[code] : -1
    if (v < 0) throw Error('Base45 字符无效')
    return v
  }
  const out: number[] = []
  for (let i = 0; i < input.length; i += 3) {
    if (i + 2 < input.length) {
      const x = val(i) + val(i + 1) * 45 + val(i + 2) * 2025
      if (x > 65535) throw Error('Base45 数值溢出')
      out.push(x >> 8, x & 0xff)
    } else {
      const x = val(i) + val(i + 1) * 45
      if (x > 255) throw Error('Base45 数值溢出')
      out.push(x)
    }
  }
  return Uint8Array.from(out)
}

export async function deflate(text: string): Promise<Uint8Array> {
  const stream = new CompressionStream('deflate')
  const writer = stream.writable.getWriter()
  const write = writer.write(new TextEncoder().encode(text)).then(() => writer.close())
  const reader = stream.readable.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    chunks.push(value)
    total += value.byteLength
  }
  await write
  const out = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.byteLength
  }
  return out
}

export async function inflate(bytes: Uint8Array, maxBytes = MAX_DECOMPRESSED): Promise<string> {
  const stream = new DecompressionStream('deflate')
  const writer = stream.writable.getWriter()
  const write = writer
    .write(new Uint8Array(bytes))
    .then(() => writer.close())
    .catch(() => {})
  const reader = stream.readable.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel()
        throw Error('二维码数据过大')
      }
      chunks.push(value)
    }
    await write
  } catch (e) {
    await reader.cancel().catch(() => {})
    throw e instanceof Error && e.message === '二维码数据过大' ? e : Error('二维码数据损坏')
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.byteLength
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(out)
}

function shortId(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).toUpperCase().padStart(8, '0').slice(0, 4)
}

export async function encodeQrFrames(
  text: string,
): Promise<{ frames: string[]; alphanumeric: boolean }> {
  const trimmed = text.trim()
  if (isDirect(trimmed) && trimmed.length <= 420) {
    return { frames: [trimmed], alphanumeric: false }
  }
  const compressed = await deflate(trimmed)
  const encoded = encodeBase45(compressed)
  const sid = shortId(encoded)
  const total = Math.ceil(encoded.length / CHUNK_SIZE)
  if (total > MAX_FRAMES) throw Error('数据过长，请改用复制或文件交换。')
  const frames: string[] = []
  for (let i = 0; i < total; i++) {
    const chunk = encoded.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE)
    frames.push(`TGQ1:${sid}:${i + 1}/${total}:${chunk}`)
  }
  return { frames, alphanumeric: true }
}

export type FeedResult =
  | { status: 'done'; text: string; received: number; total: number }
  | { status: 'progress'; received: number; total: number; mask: boolean[] }
  | { status: 'ignored' }
  | { status: 'error'; message: string }

export class QrCollector {
  private sid = ''
  private total = 0
  private parts = new Map<number, string>()

  reset() {
    this.sid = ''
    this.total = 0
    this.parts.clear()
  }

  async feed(raw: string): Promise<FeedResult> {
    if (!raw) return { status: 'ignored' }
    const value = raw.trim()
    if (!value) return { status: 'ignored' }
    if (isDirect(value) || value.startsWith('{')) {
      return { status: 'done', text: value, received: 1, total: 1 }
    }
    // Preserve trailing space inside Base45 chunks (space is a valid Base45 digit).
    const match = FRAME_RE.exec(raw.replace(/^[\r\n]+|[\r\n]+$/g, ''))
    if (!match) return { status: 'ignored' }
    const [, sid, idxStr, totalStr, chunk] = match
    const index = Number(idxStr)
    const total = Number(totalStr)
    if (total < 1 || total > MAX_FRAMES || index < 1 || index > total) {
      return { status: 'error', message: '二维码分帧信息无效。' }
    }
    if (this.sid !== sid || this.total !== total) {
      this.sid = sid
      this.total = total
      this.parts.clear()
    }
    this.parts.set(index, chunk)
    if (this.parts.size < total) {
      return {
        status: 'progress',
        received: this.parts.size,
        total,
        mask: Array.from({ length: total }, (_, i) => this.parts.has(i + 1)),
      }
    }
    try {
      let joined = ''
      for (let i = 1; i <= total; i++) joined += this.parts.get(i) || ''
      const bytes = decodeBase45(joined)
      const text = await inflate(bytes)
      this.reset()
      return { status: 'done', text, received: total, total }
    } catch (e) {
      this.reset()
      return { status: 'error', message: (e as Error).message || '二维码解析失败，请重试。' }
    }
  }
}

export function renderQrCanvas(canvas: HTMLCanvasElement, data: string, alphanumeric: boolean) {
  const qr = QRCode.create(alphanumeric ? [{ data, mode: 'alphanumeric' }] : data, {
    errorCorrectionLevel: alphanumeric ? 'L' : 'M',
  })
  const size = qr.modules.size
  const quiet = 4
  const total = size + quiet * 2
  const scale = Math.max(4, Math.floor(480 / total))
  canvas.width = total * scale
  canvas.height = total * scale
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#000000'
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (qr.modules.get(r, c)) {
        ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale)
      }
    }
  }
}
