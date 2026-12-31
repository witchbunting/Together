import { profile, type Mode } from './quality'
export function deviceError(e: unknown, camera: boolean) {
  const code = (e as Error)?.name
  const label = camera ? '摄像头' : '设备'
  const privacy = window.together.mobile
    ? '系统设置中 Together 的应用权限'
    : 'Windows 设置 → 隐私和安全性 → 摄像头，允许桌面应用访问摄像头'
  const reason: Record<string, string> = {
    NotFoundError: camera
      ? '未找到设备，请检查摄像头连接、物理开关和设备管理器。'
      : '未找到设备，请检查连接。',
    NotAllowedError: camera
      ? '摄像头未授权，请检查' + privacy + '。'
      : '未授权或已取消，请检查系统权限。',
    SecurityError: '系统策略禁止访问' + label + '。',
    NotReadableError: label + '无法读取，请关闭其他使用它的应用，检查隐私挡板或切换设备。',
    AbortError: label + '启动被中断，请重新插拔或切换设备。',
    OverconstrainedError: '所选设备或采集参数不可用，请切换到默认设备。',
  }
  return reason[code] ? reason[code] + ' (' + code + ')' : '媒体操作失败，请重试。'
}
const preference = 'together.camera'
export function rememberedCamera() {
  try {
    const value = JSON.parse(localStorage.getItem(preference) || 'null')
    if (typeof value?.id === 'string' && typeof value?.label === 'string')
      return { id: value.id as string, label: value.label as string }
  } catch {}
  return { id: '', label: '' }
}
export function rememberCamera(id: string, label: string) {
  try {
    if (id) localStorage.setItem(preference, JSON.stringify({ id, label }))
    else localStorage.removeItem(preference)
  } catch {}
}
export function isVirtual(label: string) {
  return /virtual|虚拟|OBS[ -]|ManyCam|DroidCam|Snap Camera|XSplit|NDI Video|vCam|Camo Studio|NVIDIA Broadcast|ChromaCam|Iriun/i.test(
    label,
  )
}
export function cameraOptions(devices: MediaDeviceInfo[]) {
  return devices
    .filter((d) => d.kind === 'videoinput' && d.deviceId && d.deviceId !== 'default')
    .sort((a, b) => Number(isVirtual(a.label)) - Number(isVirtual(b.label)))
}
export function chooseCamera(devices: MediaDeviceInfo[], id: string) {
  const cameras = cameraOptions(devices)
  if (id) {
    if (cameras.some((d) => d.deviceId === id)) return id
    const saved = rememberedCamera()
    const matches = cameras.filter((d) => d.label && d.label === saved.label)
    if (id === saved.id && matches.length === 1) return matches[0].deviceId
    return id
  }
  const preferred = cameras.find((d) => d.label && !isVirtual(d.label))
  return preferred && cameras.some((d) => isVirtual(d.label)) ? preferred.deviceId : ''
}
async function devices() {
  try {
    return await navigator.mediaDevices.enumerateDevices()
  } catch {
    return []
  }
}
export async function cameraTrack(id = '', mode: Mode = '均衡', sharing = false) {
  const selected = chooseCamera(await devices(), id)
  const track = await openCamera(selected, mode, sharing)
  if (!selected && isVirtual(track.label)) {
    // Some browsers reveal names only after a successful permission request.
    const physical = chooseCamera(await devices(), '')
    if (physical && physical !== track.getSettings().deviceId) {
      track.stop()
      return openCamera(physical, mode, sharing)
    }
  }
  return track
}
async function openCamera(id = '', mode: Mode = '均衡', sharing = false) {
  const { width, height, fps } = profile(mode, 'camera', sharing)
  const device: MediaTrackConstraints = id ? { deviceId: { exact: id } } : {}
  const capture = (video: MediaTrackConstraints | true) =>
    navigator.mediaDevices.getUserMedia({ video, audio: false })
  let stream
  try {
    stream = await capture({
      ...device,
      width: { ideal: width },
      height: { ideal: height },
      frameRate: { ideal: fps },
    })
  } catch (e) {
    if (!['OverconstrainedError', 'NotReadableError', 'AbortError'].includes((e as Error).name)) throw e
    stream = await capture(id ? device : true)
  }
  const track = stream.getVideoTracks()[0]
  if (!track || track.readyState !== 'live') {
    stream.getTracks().forEach((t) => t.stop())
    throw new DOMException('Camera', 'NotReadableError')
  }
  return track
}
export async function confirmVideo(track: MediaStreamTrack) {
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = new MediaStream([track])
  let timer = 0
  try {
    await new Promise<void>((resolve, reject) => {
      const fail = () => reject(new DOMException('No camera frame', 'NotReadableError'))
      timer = window.setTimeout(fail, 5000)
      video.onloadeddata = () => (video.videoWidth && track.readyState === 'live' ? resolve() : fail())
      video.onerror = fail
      track.onended = fail
      void video.play().catch(fail)
    })
  } catch (e) {
    track.stop()
    throw e
  } finally {
    clearTimeout(timer)
    track.onended = null
    video.onloadeddata = video.onerror = null
    video.srcObject = null
  }
}
