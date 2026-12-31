import { useEffect, useRef } from 'react'
import { renderQrCanvas } from './qr'

export function QrCode({ value, label }: { value: string; label: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (!canvasRef.current) return
    renderQrCanvas(canvasRef.current, value.trim())
  }, [value])

  return (
    <div className="qrCard">
      <canvas
        ref={canvasRef}
        className="qrCanvas"
        data-testid="qr-canvas"
        aria-label={`${label}二维码`}
      />
      <p className="qrNote">对方点击「扫码加入」对准即可直连</p>
    </div>
  )
}
