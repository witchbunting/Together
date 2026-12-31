import { describe, expect, it } from 'vitest'
import QRCode from 'qrcode'
import jsQR from 'jsqr'
import { decodeBase45, encodeBase45, encodeQrFrames, QrCollector } from '../../src/qr'

function renderToRgba(data: string, alphanumeric: boolean) {
  const qr = QRCode.create(alphanumeric ? [{ data, mode: 'alphanumeric' }] : data, {
    errorCorrectionLevel: alphanumeric ? 'L' : 'M',
  })
  const size = qr.modules.size
  const quiet = 4
  const total = size + quiet * 2
  const scale = 4
  const width = total * scale
  const buf = new Uint8ClampedArray(width * width * 4).fill(255)
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!qr.modules.get(r, c)) continue
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const x = (c + quiet) * scale + dx
          const y = (r + quiet) * scale + dy
          const idx = (y * width + x) * 4
          buf[idx] = 0
          buf[idx + 1] = 0
          buf[idx + 2] = 0
          buf[idx + 3] = 255
        }
      }
    }
  }
  return { buf, width }
}

describe('QR Base45 codec and multi-frame exchange', () => {
  it('round-trips arbitrary bytes and rejects invalid Base45 input', () => {
    const samples = [
      new Uint8Array([0]),
      new Uint8Array([255]),
      new Uint8Array([0, 1, 2, 254, 255]),
      new TextEncoder().encode('Hello Together! 你好'),
    ]
    for (const s of samples) {
      expect(decodeBase45(encodeBase45(s))).toEqual(s)
    }
    expect(() => decodeBase45('A')).toThrow()
    expect(() => decodeBase45('abc')).toThrow()
    expect(() => decodeBase45('ZZZ')).toThrow()
  })

  it('encodes direct links as a single QR frame and round-trips through jsQR', async () => {
    const link = 'together://1/1798710000000/' + 'A'.repeat(43) + '/192.168.1.9,2409::1'
    const encoded = await encodeQrFrames(link)
    expect(encoded.frames).toEqual([link])
    expect(encoded.alphanumeric).toBe(false)
    const { buf, width } = renderToRgba(encoded.frames[0], false)
    const decoded = jsQR(buf, width, width)
    expect(decoded?.data).toBe(link)
    const collector = new QrCollector()
    expect(await collector.feed(decoded!.data)).toEqual({
      status: 'done',
      text: link,
      received: 1,
      total: 1,
    })
  })

  it('compresses large WebRTC SDP JSON into alphanumeric frames and reassembles out of order', async () => {
    const fakeSdp = [
      'v=0',
      'o=- 1234567890123456789 2 IN IP4 127.0.0.1',
      's=-',
      't=0 0',
      'a=group:BUNDLE 0 1 2 3 4',
      ...Array.from({ length: 5 }, (_, i) => [
        `m=${i < 4 ? (i % 2 ? 'audio' : 'video') : 'application'} 9 UDP/TLS/RTP/SAVPF 96 97 98 99 100`,
        `a=mid:${i}`,
        'a=ice-ufrag:' + 'u'.repeat(16) + i,
        'a=ice-pwd:' + 'p'.repeat(24) + i,
        'a=fingerprint:sha-256 ' + 'AA:'.repeat(31) + 'AA',
        'a=rtpmap:96 VP8/90000',
        'a=rtpmap:97 rtx/90000',
        'a=fmtp:97 apt=96',
        'a=rtpmap:98 VP9/90000',
        'a=fmtp:98 profile-id=0',
        'a=rtpmap:99 H264/90000',
        'a=fmtp:99 level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42001f',
        'a=candidate:1 1 udp 2122260223 192.168.1.42 54321 typ host generation 0',
        'a=candidate:2 1 udp 2122194687 2409:8a00:1234:5678::1 54322 typ host generation 0',
      ]).flat(),
    ].join('\r\n')
    const json = JSON.stringify({
      version: 1,
      id: '11111111-2222-3333-4444-555555555555',
      type: 'offer',
      created: Date.now(),
      sdp: fakeSdp,
    })
    const encoded = await encodeQrFrames(json)
    expect(encoded.alphanumeric).toBe(true)
    expect(encoded.frames.length).toBeGreaterThan(1)

    const collector = new QrCollector()
    // Test switching session resets state
    expect((await collector.feed('TGQ1:FFFF:1/3:ABC')).status).toBe('progress')
    // Reverse order + duplicate frame + real jsQR decode round-trip
    const reversed = [...encoded.frames].reverse()
    let last: Awaited<ReturnType<QrCollector['feed']>> | undefined
    for (const frame of [reversed[0], ...reversed]) {
      const { buf, width } = renderToRgba(frame, true)
      const scanned = jsQR(buf, width, width)
      expect(scanned?.data).toBe(frame)
      last = await collector.feed(scanned!.data)
    }
    expect(last).toEqual({
      status: 'done',
      text: json,
      received: encoded.frames.length,
      total: encoded.frames.length,
    })
  })

  it('preserves trailing space characters in Base45 QR chunks', async () => {
    const trailingSpace = new Uint8Array([0, 36])
    const b45 = encodeBase45(trailingSpace)
    expect(b45).toBe(' 00')
    expect(decodeBase45(b45)).toEqual(trailingSpace)
    // Build a real deflate+Base45 payload ending in a space by testing bytes
    const { deflate } = await import('../../src/qr')
    const raw = 'together-space-test-' + 'A'.repeat(120)
    const packed = encodeBase45(await deflate(raw))
    const spaceIdx = packed.indexOf(' ', 1)
    expect(spaceIdx).toBeGreaterThan(0)
    const f1 = `TGQ1:ABCD:1/2:${packed.slice(0, spaceIdx + 1)}`
    const f2 = `TGQ1:ABCD:2/2:${packed.slice(spaceIdx + 1)}`
    expect(f1.endsWith(' ')).toBe(true)
    const { buf, width } = renderToRgba(f1, true)
    expect(jsQR(buf, width, width)?.data).toBe(f1)
    const collector = new QrCollector()
    expect((await collector.feed(f1)).status).toBe('progress')
    expect(await collector.feed(f2)).toEqual({ status: 'done', text: raw, received: 2, total: 2 })
  })

  it('rejects malformed frames and resets after error', async () => {
    const collector = new QrCollector()
    expect((await collector.feed('TGQ1:ABCD:5/3:00')).status).toBe('error')
    expect((await collector.feed('TGQ1:ABCD:1/40:00')).status).toBe('error')
    expect((await collector.feed('unrelated text')).status).toBe('ignored')
  })
})
