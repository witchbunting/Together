import { FloatingCamera } from './FloatingCamera'
import { WatchButton, WatchBar } from './WatchView'
import { cameraOptions, isVirtual, rememberedCamera } from './camera'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  AppWindow,
  RefreshCw,
  MonitorUp,
  MonitorOff,
  Volume2,
  VolumeX,
  Monitor,
  Settings2,
  Maximize2,
  Minimize2,
  X,
} from 'lucide-react'
import { modes, profile } from './quality'
import type { Call } from './call'

function Player({
  track,
  local = false,
  name,
}: {
  track?: MediaStreamTrack
  local?: boolean
  name: string
}) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const node = ref.current!
    node.srcObject = track ? new MediaStream([track]) : null
    if (track) void node.play().catch(() => {})
    return () => {
      node.srcObject = null
    }
  }, [track])
  return (
    <video
      ref={ref}
      data-testid={name}
      autoPlay
      muted={local}
      playsInline
      hidden={!track || track.kind === 'audio'}
    />
  )
}
export function MediaView({ call }: { call: Call }) {
  const m = call.media
  const watching = call.watch.phase === 'active'
  const [settings, open] = useState(false)
  const [focus, expand] = useState(false)
  const floating = !!m.remote.camera && (watching ? focus : !!m.remote.screen)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        expand(false)
        open(false)
      }
    }
    const restore = () => expand(false)
    window.addEventListener('keydown', key)
    window.addEventListener('watch-escape', restore)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('watch-escape', restore)
    }
  }, [])
  useEffect(() => {
    if (!m.remote.screen && !watching) expand(false)
  }, [m.remote.screen, watching])
  useLayoutEffect(() => {
    if (watching) call.watch.place()
  })
  useLayoutEffect(() => {
    if (!watching) return
    const place = () => call.watch.place()
    const observer = new ResizeObserver(place)
    observer.observe(document.querySelector('.watchSurface')!)
    window.addEventListener('scroll', place)
    window.addEventListener('resize', place)
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', place)
      window.removeEventListener('resize', place)
    }
  }, [watching, call])
  const preset = profile(m.mode, 'screen')
  const [withAudio, setAudio] = useState(true)
  const locked = m.busy.has('screen')
  const single = m.surface === 'window'
  const native = window.together.systemPicker && !window.together.mobile
  useEffect(() => {
    setAudio(!single)
  }, [single, m.owner])
  const [devices, list] = useState<MediaDeviceInfo[]>([])
  const [mic, pickMic] = useState('')
  const cameras = cameraOptions(devices)
  const ids = { mic, camera: call.cameraId }
  const current = m.local.camera?.label
  useEffect(() => {
    const refresh = () =>
      void navigator.mediaDevices
        .enumerateDevices()
        .then((devices) => {
          list(devices)
          pickMic((prev) => (devices.some((d) => d.deviceId === prev) ? prev : ''))
        })
        .catch(() => list([]))
    refresh()
    navigator.mediaDevices.addEventListener('devicechange', refresh)
    return () => navigator.mediaDevices.removeEventListener('devicechange', refresh)
  }, [m.local.mic, m.local.camera, settings])
  return (
    <>
      <section
        className={
          'stage' +
          (watching
            ? focus
              ? ' cinema focus'
              : ' cinema'
            : m.remote.screen
              ? focus
                ? ' sharing focus'
                : ' sharing'
              : '')
        }
      >
        {watching && (
          <div className="watchSurface" data-testid="watch-surface" aria-label="B 站视频">
            <span>正在加载 B 站视频…</span>
            {call.watch.frameUrl && (
              <iframe
                title="B 站播放器"
                sandbox="allow-scripts allow-same-origin"
                allow="autoplay; camera 'none'; microphone 'none'; display-capture 'none'; fullscreen 'none'"
                referrerPolicy="no-referrer"
                src={call.watch.frameUrl}
              />
            )}
          </div>
        )}
        {!watching && !m.remote.screen && !m.remote.camera && (
          <div className="absent">
            <VideoOff size={40} />
            对方未开启摄像头
          </div>
        )}
        <Player track={m.remote.screen ? call.tracks.screen : undefined} name="remote-screen" />
        <Player track={m.remote.sound ? call.tracks.sound : undefined} name="remote-sound" />
        <div className="watchRail">
          <FloatingCamera
            active={floating}
            hidden={!m.remote.camera}
            sharing={!watching}
            place={() => call.watch.place()}
          >
            <Player track={m.remote.camera ? call.tracks.camera : undefined} name="remote-camera" />
            {watching && !floating && <span>{m.remote.mic ? <Mic /> : <MicOff />}对方</span>}
          </FloatingCamera>
          <div className="camFeed" hidden={!m.local.camera}>
            <Player track={m.local.camera} local name="local-camera" />
            {watching && <span>{m.local.mic ? <Mic /> : <MicOff />}我</span>}
          </div>
        </div>
        <Player track={m.remote.mic ? call.tracks.mic : undefined} name="remote-mic" />
        {m.remote.screen && (
          <button
            className="expand"
            title={focus ? '按 Esc 返回' : '放大共享'}
            onClick={() => expand(!focus)}
          >
            {focus ? (
              <>
                <Minimize2 />
                返回通话
              </>
            ) : (
              <>
                <Maximize2 />
                放大共享
              </>
            )}
          </button>
        )}
        {!watching && (
          <div className="remote-state">
            {m.remote.mic ? <Mic /> : <MicOff />} 对方 {m.remote.sound && <Volume2 />}
          </div>
        )}
        {m.local.screen && (
          <div className="share-state">
            <Monitor />
            正在共享{m.sharingWindow ? '窗口' : '屏幕'}
          </div>
        )}
      </section>
      <WatchBar call={call} expanded={focus} toggle={() => expand(!focus)} />
      <section className="controls">
        {(['camera', 'mic'] as const).map((slot) => {
          const name = slot === 'mic' ? '麦克风' : '摄像头'
          return (
            <div key={slot}>
              <button
                className={m.local[slot] ? 'on' : ''}
                disabled={m.busy.has(slot)}
                onClick={() => void m.toggle(slot, ids[slot])}
              >
                {slot === 'camera' ? (
                  m.local.camera ? (
                    <Video />
                  ) : (
                    <VideoOff />
                  )
                ) : m.local.mic ? (
                  <Mic />
                ) : (
                  <MicOff />
                )}
                {m.local[slot] ? '关闭' : '开启'}
                {name}
              </button>
            </div>
          )
        })}
        {m.local.screen ? (
          <>
            <button className="on" disabled={m.busy.has('screen')} onClick={() => void m.stopShare()}>
              <MonitorOff />
              停止共享
            </button>
            <button
              className={m.local.sound ? 'on' : ''}
              title={m.sharingWindow ? '系统声音会包含其他应用及通知' : undefined}
              disabled={locked || m.busy.has('sound') || !!(native && m.sharingWindow)}
              onClick={() => void m.toggleSound()}
            >
              {m.local.sound ? <Volume2 /> : <VolumeX />}
              {native && m.sharingWindow ? '仅共享画面' : (m.local.sound ? '关闭' : '开启') + '系统声音'}
            </button>
          </>
        ) : (
          <button
            onClick={() => m.request()}
            disabled={!!m.owner || m.requesting || !call.peerReady || call.watch.phase !== 'off'}
          >
            <MonitorUp />
            {m.owner === 'peer' ? '对方正在共享' : '共享屏幕'}
          </button>
        )}
        <WatchButton call={call} />
        {call.pair.active ? (
          <span className="pairedBadge">已配对</span>
        ) : (
          <button
            disabled={!call.peerReady}
            title="双方确认后，本机保存密钥和地址，替换原配对"
            onClick={() => (call.pair.pending ? call.pair.cancel() : call.pair.request())}
          >
            {call.pair.pending ? '取消配对请求' : call.pair.saved ? '重新配对' : '记住对方'}
          </button>
        )}
        <button onClick={() => open(true)} title="画质与设备">
          <Settings2 />
          设置
        </button>
      </section>
      {settings && (
        <div className="shade" onClick={() => open(false)}>
          <div
            className="picker"
            role="dialog"
            aria-label="通话设置"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="title">
              <h2>通话设置</h2>
              <button aria-label="关闭设置" onClick={() => open(false)}>
                <X />
              </button>
            </div>
            <div>发送画质</div>
            <div className="modes">
              {modes.map((mode) => (
                <button
                  key={mode}
                  aria-pressed={m.mode === mode}
                  disabled={m.adjusting}
                  onClick={() => m.setMode(mode)}
                >
                  {mode}
                </button>
              ))}
            </div>
            <p>
              {window.together.mobile
                ? '手机共享长边最高 1280 像素，约 10 帧/秒。'
                : `屏幕最高 ${preset.height}p · ${preset.fps} 帧/秒。`}
              共享时自动降低摄像头码率，优先保证屏幕清晰。
            </p>
            {(['camera', 'mic'] as const).map((slot) => {
              const name = slot === 'mic' ? '麦克风' : '摄像头'
              return (
                <label key={slot}>
                  {name}{' '}
                  <select
                    aria-label={name}
                    disabled={(slot === 'mic' && !!m.local.mic) || m.busy.has(slot)}
                    value={ids[slot]}
                    onChange={(e) => {
                      const id = e.target.value
                      if (slot === 'mic') pickMic(id)
                      else void m.switchCamera(id, cameras.find((d) => d.deviceId === id)?.label || '')
                    }}
                  >
                    <option value="">{slot === 'camera' ? '自动选择（优先实体）' : '默认麦克风'}</option>
                    {slot === 'camera' &&
                      ids.camera &&
                      !cameras.some((d) => d.deviceId === ids.camera) && (
                        <option value={ids.camera}>
                          {rememberedCamera().label || '上次选择'}（未列出）
                        </option>
                      )}
                    {(slot === 'camera' ? cameras : devices)
                      .filter(
                        (d) =>
                          d.kind === (slot === 'mic' ? 'audioinput' : 'videoinput') &&
                          d.deviceId &&
                          d.deviceId !== 'default',
                      )
                      .map((d, i) => (
                        <option key={d.deviceId} value={d.deviceId}>
                          {d.label || name + (i + 1)}
                          {slot === 'camera' && isVirtual(d.label) ? ' · 虚拟' : ''}
                        </option>
                      ))}
                  </select>
                </label>
              )
            })}
            {m.busy.has('camera') ? (
              <p>正在切换摄像头…</p>
            ) : (
              current && (
                <p className="activeCamera">
                  正在使用　{current}
                  {isVirtual(current) ? '（虚拟）' : ''}
                </p>
              )
            )}
            {call.error && <p className="stall">{call.error}</p>}
            <p>摄像头可在通话中直接切换，选择会保存在本机。更换麦克风前请先关闭麦克风。</p>
          </div>
        </div>
      )}
      {m.owner === 'self' && !m.local.screen && (
        <div className="shade">
          <div className="picker" role="dialog">
            <div className="title">
              <h2>{window.together.mobile ? '共享手机画面' : '选择共享内容'}</h2>
              {!window.together.systemPicker && (
                <button
                  title="刷新列表"
                  disabled={locked || m.loading}
                  onClick={() => void m.loadSources(m.surface)}
                >
                  <RefreshCw size={16} />
                </button>
              )}
            </div>
            {!window.together.mobile && (
              <div className="modes">
                <button
                  disabled={locked}
                  aria-pressed={!single}
                  onClick={() => {
                    setAudio(true)
                    void m.loadSources('screen')
                  }}
                >
                  <Monitor />
                  整个屏幕
                </button>
                <button
                  disabled={locked}
                  aria-pressed={single}
                  onClick={() => {
                    setAudio(false)
                    void m.loadSources('window')
                  }}
                >
                  <AppWindow />
                  应用窗口
                </button>
              </div>
            )}
            {native ? (
              <p>
                {single
                  ? '在系统对话框的「窗口」中选择要共享的应用。仅分享该窗口画面。'
                  : '在系统对话框选择「整个屏幕」。如需声音，请勾选共享系统音频，包括其他应用及通知。'}
              </p>
            ) : (
              <label className="includeSound">
                <input
                  type="checkbox"
                  checked={withAudio}
                  disabled={locked}
                  onChange={(e) => setAudio(e.target.checked)}
                />
                {window.together.mobile
                  ? '同时分享允许采集的媒体和游戏声音'
                  : '同时分享系统声音（包括其他应用及通知）'}
              </label>
            )}
            <div className="sourceList">
              {!m.displays.length && (
                <p>{m.loading ? '正在获取可共享内容…' : '未找到可共享内容，请打开目标窗口后刷新。'}</p>
              )}
              {m.displays.map((d, i) => (
                <button
                  key={d.id}
                  disabled={locked}
                  title={d.name}
                  onClick={() => void m.share(d.id, withAudio)}
                  data-testid={m.surface + '-' + i}
                >
                  {single ? <AppWindow /> : <Monitor />}
                  <span>{d.name}</span>
                </button>
              ))}
            </div>
            <button disabled={locked} onClick={() => m.cancel()}>
              取消共享
            </button>
          </div>
        </div>
      )}
    </>
  )
}
