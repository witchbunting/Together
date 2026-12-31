import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { encodeQrFrames, renderQrCanvas } from './qr'

export function QrCode({ value, label }: { value: string; label: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [encoded, setEncoded] = useState<{ frames: string[]; alphanumeric: boolean } | null>(null)
  const [error, setError] = useState('')
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    let active = true
    setEncoded(null)
    setError('')
    setIndex(0)
    setPaused(false)
    void encodeQrFrames(value)
      .then((res) => {
        if (active) setEncoded(res)
      })
      .catch((e) => {
        if (active) setError((e as Error).message || '无法生成二维码')
      })
    return () => {
      active = false
    }
  }, [value])

  const count = encoded?.frames.length ?? 0

  useEffect(() => {
    if (count <= 1 || paused) return
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % count), 280)
    return () => clearInterval(timer)
  }, [count, paused])

  useEffect(() => {
    if (!encoded || !canvasRef.current) return
    const frame = encoded.frames[index % encoded.frames.length]
    renderQrCanvas(canvasRef.current, frame, encoded.alphanumeric)
  }, [encoded, index])

  if (error) return <p className="qrNote">{error}</p>
  if (!encoded) return <div className="qrCard"><p className="qrNote">正在生成{label}二维码…</p></div>

  const current = index % count
  return (
    <div className="qrCard">
      <canvas
        ref={canvasRef}
        className="qrCanvas"
        data-testid="qr-canvas"
        data-frame={current + 1}
        data-total={count}
        aria-label={`${label}二维码${count > 1 ? `，第 ${current + 1} / ${count} 帧` : ''}`}
      />
      {count > 1 ? (
        <div className="qrMeta">
          <div className="qrDots" aria-hidden="true">
            {encoded.frames.map((_, i) => (
              <button
                key={i}
                type="button"
                tabIndex={-1}
                className={i === current ? 'dot active' : 'dot'}
                onClick={() => {
                  setPaused(true)
                  setIndex(i)
                }}
              />
            ))}
          </div>
          <div className="qrControls">
            <span>
              动态二维码 · 第 {current + 1} / {count} 帧
            </span>
            <div className="qrBtns">
              <button
                type="button"
                aria-label="上一帧"
                onClick={() => {
                  setPaused(true)
                  setIndex((current - 1 + count) % count)
                }}
              >
                <ChevronLeft />
              </button>
              <button
                type="button"
                aria-label={paused ? '继续播放' : '暂停切换'}
                onClick={() => setPaused((p) => !p)}
              >
                {paused ? <Play /> : <Pause />}
              </button>
              <button
                type="button"
                aria-label="下一帧"
                onClick={() => {
                  setPaused(true)
                  setIndex((current + 1) % count)
                }}
              >
                <ChevronRight />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <p className="qrNote">对方点击「扫码加入」对准即可直连</p>
      )}
    </div>
  )
}
