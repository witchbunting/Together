import { useEffect, useRef, useState } from 'react'
import { Video, X } from 'lucide-react'
import { cameraTrack, deviceError, cameraOptions, isVirtual, rememberedCamera } from './camera'

export function CameraCheck({
  close,
  choose,
  initial,
}: {
  close: () => void
  choose: (id: string, label: string) => void
  initial: string
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const [id, set] = useState(initial)
  const [devices, list] = useState<MediaDeviceInfo[]>([])
  const [note, show] = useState('正在检查摄像头…')
  const [retry, again] = useState(0)
  useEffect(() => {
    let active = true,
      track: MediaStreamTrack | undefined
    const video = ref.current!
    const refresh = async () => {
      const inputs = await navigator.mediaDevices.enumerateDevices().catch(() => [])
      if (active) list(cameraOptions(inputs))
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', key)
    navigator.mediaDevices.addEventListener('devicechange', refresh)
    show('正在检查摄像头…')
    void refresh()
    const timer = setTimeout(() => {
      if (active && !video.videoWidth) show('未收到摄像头画面，请检查物理开关、驱动或切换设备。')
    }, 7000)
    void cameraTrack(id)
      .then((t) => {
        if (!active) {
          t.stop()
          return
        }
        track = t
        t.onended = () => show('摄像头已断开，请检查后重试。')
        video.onloadeddata = () => {
          if (active)
            show(
              '已收到画面 · ' +
                video.videoWidth +
                ' × ' +
                video.videoHeight +
                ' · ' +
                (t.label || '摄像头'),
            )
        }
        video.srcObject = new MediaStream([t])
      })
      .catch((e) => {
        clearTimeout(timer)
        if (active) show(deviceError(e, true))
      })
      .finally(refresh)
    return () => {
      active = false
      clearTimeout(timer)
      track?.stop()
      video.onloadeddata = null
      video.srcObject = null
      window.removeEventListener('keydown', key)
      navigator.mediaDevices.removeEventListener('devicechange', refresh)
    }
  }, [id, retry, close])
  return (
    <div className="shade">
      <section className="picker cameraCheck" role="dialog" aria-label="摄像头自检">
        <div className="title">
          <h2>摄像头自检</h2>
          <button aria-label="关闭自检" onClick={close}>
            <X />
          </button>
        </div>
        <video muted autoPlay playsInline ref={ref} />
        <p role="status">{note}</p>
        <select
          aria-label="预览摄像头"
          value={id}
          onChange={(e) => {
            set(e.target.value)
            choose(e.target.value, devices.find((d) => d.deviceId === e.target.value)?.label || '')
          }}
        >
          <option value="">自动选择（优先实体摄像头）</option>
          {id && !devices.some((d) => d.deviceId === id) && (
            <option value={id}>{rememberedCamera().label || '上次选择'}（未列出）</option>
          )}
          {devices.map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || '摄像头 ' + (i + 1)}
              {isVirtual(d.label) ? ' · 虚拟' : ''}
            </option>
          ))}
        </select>
        <button onClick={() => again((x) => x + 1)}>
          <Video />
          重新检测
        </button>
        <p>选择会保存在本机。自检画面不会发送，关闭后释放摄像头。</p>
      </section>
    </div>
  )
}
