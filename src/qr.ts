import QRCode from 'qrcode'
import { isDirect } from './direct'

export function readQrDirect(raw: string): string | null {
  const value = raw.trim()
  if (!value || value.length > 420 || !isDirect(value)) return null
  return value
}

export function renderQrCanvas(canvas: HTMLCanvasElement, data: string) {
  const qr = QRCode.create(data, { errorCorrectionLevel: 'M' })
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
