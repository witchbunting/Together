import type { Page } from '@playwright/test'
// Isolate RTP/ICE lifetime from capture-service resets. Display capture stays native.
export async function syntheticInput(p: Page, hz: number) {
  await p.evaluate((frequency) => {
    const canvas = document.createElement('canvas')
    canvas.width = 640
    canvas.height = 360
    const ctx = canvas.getContext('2d')!
    let i = 0
    setInterval(() => {
      ctx.fillStyle = '#142836'
      ctx.fillRect(0, 0, 640, 360)
      ctx.fillStyle = '#6ed7b9'
      ctx.fillRect((i++ * 4) % 640, 90, 80, 80)
      ctx.font = '32px sans-serif'
      ctx.fillText(String(i), 24, 300)
    }, 66)
    const ac = new AudioContext()
    const tone = ac.createOscillator(),
      level = ac.createGain()
    tone.frequency.value = frequency
    level.gain.value = 0.05
    tone.connect(level)
    tone.start()
    const capture = navigator.mediaDevices.getUserMedia
    navigator.mediaDevices.getUserMedia = async (c) => {
      if (!c?.video && !c?.audio) return capture(c)
      const audio = ac.createMediaStreamDestination()
      if (c.audio) level.connect(audio)
      const s = c.video ? canvas.captureStream(15) : audio.stream
      window.captures.push(...s.getTracks())
      return s
    }
  }, hz)
}
