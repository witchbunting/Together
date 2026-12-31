import { useCallback, useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import { ImageUp, SwitchCamera, X } from 'lucide-react'
import { cameraOptions, cameraTrack, deviceError, isVirtual } from './camera'
import { QrCollector } from './qr'

async function decodeImageSource(source: Blob): Promise<string | null> {
  const bitmap = await createImageBitmap(source)
  try {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const scales = [1, 1200 / Math.max(bitmap.width, bitmap.height), 640 / Math.max(bitmap.width, bitmap.height)]
    for (const s of scales) {
      const factor = s > 1 ? 1 : s
      const w = Math.max(1, Math.round(bitmap.width * factor))
      const h = Math.max(1, Math.round(bitmap.height * factor))
      if (canvas.width === w && canvas.height === h) continue
      canvas.width = w
      canvas.height = h
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, w, h)
      ctx.drawImage(bitmap, 0, 0, w, h)
      const data = ctx.getImageData(0, 0, w, h)
      const code = jsQR(data.data, w, h, { inversionAttempts: 'attemptBoth' })
      if (code?.data) return code.data
    }
    return null
  } finally {
    bitmap.close()
  }
}

export function QrScanner({
  title,
  close,
  onDecoded,
  initialCameraId = '',
}: {
  title: string
  close: () => void
  onDecoded: (text: string) => void
  initialCameraId?: string
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const scanCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const collectorRef = useRef(new QrCollector())
  const doneRef = useRef(false)
  const [note, setNote] = useState('正在打开摄像头…')
  const [progress, setProgress] = useState<{ received: number; total: number; mask: boolean[] } | null>(null)
  const [facing, setFacing] = useState<'environment' | 'user'>('environment')
  const [cameraId, setCameraId] = useState(initialCameraId)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const mobile = !!window.together.mobile

  const handlePayload = useCallback(
    async (raw: string, fromImage = false) => {
      if (doneRef.current) return
      const res = await collectorRef.current.feed(raw)
      if (doneRef.current) return
      if (res.status === 'done') {
        doneRef.current = true
        onDecoded(res.text)
      } else if (res.status === 'progress') {
        setProgress({ received: res.received, total: res.total, mask: res.mask })
        setNote(`已识别 ${res.received} / ${res.total} 帧，请保持对准…`)
      } else if (res.status === 'error') {
        setProgress(null)
        setNote(res.message)
      } else if (fromImage) {
        setNote('图片中的二维码不是有效的 Together 连接信息。')
      }
    },
    [onDecoded],
  )

  const handleImageBlob = useCallback(
    async (blob: Blob) => {
      try {
        const text = await decodeImageSource(blob)
        if (!text) {
          setNote('未在图片中识别到二维码，请确认画面清晰且完整。')
          return
        }
        await handlePayload(text, true)
      } catch {
        setNote('无法读取图片，请重试。')
      }
    },
    [handlePayload],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    const onPaste = (e: ClipboardEvent) => {
      const items = Array.from(e.clipboardData?.items ?? [])
      const img = items.find((it) => it.type.startsWith('image/'))
      const file = img?.getAsFile()
      if (file) {
        e.preventDefault()
        void handleImageBlob(file)
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('paste', onPaste)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('paste', onPaste)
    }
  }, [close, handleImageBlob])

  useEffect(() => {
    let active = true
    let track: MediaStreamTrack | undefined
    let timer = 0
    let tick = 0
    const video = videoRef.current!
    const refreshDevices = async () => {
      if (mobile) return
      const inputs = await navigator.mediaDevices.enumerateDevices().catch(() => [])
      if (active) setDevices(cameraOptions(inputs))
    }
    setNote('正在打开摄像头…')
    const startCamera = mobile
      ? navigator.mediaDevices
          .getUserMedia({
            video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          })
          .then((s) => s.getVideoTracks()[0])
      : cameraTrack(cameraId)

    void startCamera
      .then((t) => {
        if (!active || doneRef.current) {
          t.stop()
          return
        }
        track = t
        video.srcObject = new MediaStream([t])
        void video.play().catch(() => {})
        setNote('请将二维码放入取景框内，或直接 Ctrl+V 粘贴截图')
        const canvas =
          scanCanvasRef.current || (scanCanvasRef.current = document.createElement('canvas'))
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!
        timer = window.setInterval(() => {
          if (!active || doneRef.current || !video.videoWidth || !video.videoHeight) return
          const maxEdge = 640
          const scale = Math.min(1, maxEdge / Math.max(video.videoWidth, video.videoHeight))
          const w = Math.max(1, Math.round(video.videoWidth * scale))
          const h = Math.max(1, Math.round(video.videoHeight * scale))
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w
            canvas.height = h
          }
          ctx.drawImage(video, 0, 0, w, h)
          const img = ctx.getImageData(0, 0, w, h)
          const attempt = tick++ % 4 === 0 ? 'attemptBoth' : 'dontInvert'
          const code = jsQR(img.data, w, h, { inversionAttempts: attempt })
          if (code?.data) void handlePayload(code.data)
        }, 90)
      })
      .catch((e) => {
        if (active) {
          setNote(
            deviceError(e, true) + ' 可点「从图片识别」或直接 Ctrl+V 粘贴二维码截图。',
          )
        }
      })
      .finally(() => void refreshDevices())

    return () => {
      active = false
      clearInterval(timer)
      track?.stop()
      video.srcObject = null
    }
  }, [mobile, facing, cameraId, handlePayload])

  return (
    <div className="shade" onClick={close}>
      <section
        className="picker qrScanner"
        role="dialog"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="title">
          <h2>{title}</h2>
          <button aria-label="关闭扫码" onClick={close}>
            <X />
          </button>
        </div>
        <div className="qrViewport">
          <video ref={videoRef} muted autoPlay playsInline />
          <div className="qrFrame" aria-hidden="true" />
        </div>
        {progress && (
          <div className="qrProgress" role="progressbar" aria-valuenow={progress.received} aria-valuemax={progress.total}>
            <div className="qrDots">
              {progress.mask.map((ok, i) => (
                <span key={i} className={ok ? 'dot active' : 'dot'} />
              ))}
            </div>
          </div>
        )}
        <p role="status">{note}</p>
        {!mobile && devices.length > 1 && (
          <select
            aria-label="扫码摄像头"
            value={cameraId}
            onChange={(e) => setCameraId(e.target.value)}
          >
            <option value="">自动选择（优先实体摄像头）</option>
            {devices.map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || '摄像头 ' + (i + 1)}
                {isVirtual(d.label) ? ' · 虚拟' : ''}
              </option>
            ))}
          </select>
        )}
        <div className="actions">
          {mobile && (
            <button onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))}>
              <SwitchCamera />
              切换镜头
            </button>
          )}
          <label className="file">
            <ImageUp />
            从图片识别
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) void handleImageBlob(f)
              }}
            />
          </label>
        </div>
      </section>
    </div>
  )
}
