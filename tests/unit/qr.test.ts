import { describe, expect, it } from 'vitest'
import QRCode from 'qrcode'
import jsQR from 'jsqr'
import { readQrDirect } from '../../src/qr'

function renderToRgba(data: string) {
  const qr = QRCode.create(data, { errorCorrectionLevel: 'M' })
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

describe('static direct-link QR exchange', () => {
  it('encodes direct links as a static QR and round-trips through jsQR', () => {
    const link = 'together://1/1798710000000/' + 'A'.repeat(43) + '/192.168.1.9,2409::1'
    const { buf, width } = renderToRgba(link)
    const decoded = jsQR(buf, width, width)
    expect(decoded?.data).toBe(link)
    expect(readQrDirect(decoded!.data)).toBe(link)
  })

  it('rejects non-direct or oversized payloads', () => {
    expect(readQrDirect('')).toBeNull()
    expect(readQrDirect('{"version":1}')).toBeNull()
    expect(readQrDirect('TGQ1:ABCD:1/2:XYZ')).toBeNull()
    expect(readQrDirect('https://example.com')).toBeNull()
    expect(readQrDirect('together://1/' + 'A'.repeat(420))).toBeNull()
  })
})
