import { dispatchAnswer } from '../../src/bridge'
// Only the bundled document has this Android bridge.
declare global {
  interface Window {
    Phone: {
      send(id: number, op: string, value: string): void
      stop(): void
      frame(): string
      sound(): string
    }
    nativeResult: (id: number, status: string) => void
    screenEnded: () => void
  }
}
const phone = window.Phone
let seq = 0
const pending = new Map<number, (status: string) => void>()
window.nativeResult = (id, result) => {
  if (id === 0) {
    dispatchAnswer(result)
    return
  }
  pending.get(id)?.(result)
  pending.delete(id)
}
function invoke(op: string, value: string) {
  return new Promise<string>((resolve, reject) => {
    const id = ++seq
    pending.set(id, (status) => (status === 'error' ? reject(Error('操作失败')) : resolve(status)))
    phone.send(id, op, value)
  })
}
window.together = {
  mobile: true,
  update: (command) => invoke('update', command),
  wire: invoke,
  player: (value) => invoke('player', value),
  systemPicker: true,
  displays: async () => [{ id: 'mobile', name: '继续选择共享内容' }],
  select: async () => {},
  copy: async (text) => {
    await invoke('copy', text)
  },
  save: async (kind, text) => (await invoke(kind, text)) === 'ok',
}
window.screenEnded = () => {}
function decode(data: string) {
  const s = atob(data),
    out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}
async function project(options?: DisplayMediaStreamOptions) {
  const result = await invoke('screen', options?.audio ? 'audio' : 'video')
  if (result === 'cancel') throw new DOMException('Canceled', 'NotAllowedError')
  try {
    return await buildStream(result)
  } catch (e) {
    phone.stop()
    throw e
  }
}
async function buildStream(result: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 540
  canvas.height = 960
  const paint = canvas.getContext('2d', { alpha: false })!
  const stream = canvas.captureStream(10)
  const track = stream.getVideoTracks()[0]
  let closed = false,
    painting = false
  const render = async () => {
    if (closed || painting) return
    const data = phone.frame()
    if (!data) return
    painting = true
    try {
      const bitmap = await createImageBitmap(new Blob([decode(data)], { type: 'image/jpeg' }))
      if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
        canvas.width = bitmap.width
        canvas.height = bitmap.height
      }
      paint.drawImage(bitmap, 0, 0)
      bitmap.close()
    } finally {
      painting = false
    }
  }
  const videoTimer = setInterval(() => void render(), 90)
  let context: AudioContext | undefined, audioTimer: number | undefined
  if (result === 'audio') {
    try {
      const ac = (context = new AudioContext({ sampleRate: 48000 }))
      const output = ac.createMediaStreamDestination()
      void ac.resume()
      stream.addTrack(output.stream.getAudioTracks()[0])
      let time = 0
      audioTimer = window.setInterval(() => {
        const data = phone.sound()
        if (!data || closed) return
        const pcm = new Int16Array(decode(data).buffer)
        const block = ac.createBuffer(1, pcm.length, 48000)
        const samples = block.getChannelData(0)
        for (let i = 0; i < pcm.length; i++) samples[i] = pcm[i] / 32768
        const node = ac.createBufferSource()
        node.buffer = block
        node.connect(output)
        time = Math.max(time, ac.currentTime + 0.02)
        if (time > ac.currentTime + 0.25) return
        node.start(time)
        time += block.duration
      }, 35)
    } catch {
      void context?.close()
    }
  }
  const stop = track.stop.bind(track)
  track.stop = () => {
    if (closed) return
    closed = true
    clearInterval(videoTimer)
    clearInterval(audioTimer)
    stream.getAudioTracks().forEach((t) => t.stop())
    void context?.close()
    stop()
    phone.stop()
    window.screenEnded = () => {}
  }
  window.screenEnded = () => {
    track.stop()
    track.dispatchEvent(new Event('ended'))
  }
  return stream
}
navigator.mediaDevices.getDisplayMedia = project
export {}
