import { expect, type Page } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
export async function measureTiming(a: Page, b: Page, desktop: boolean, output: string) {
  b.on('console', (msg) => {
    if (msg.text().startsWith('video test')) console.log(msg.text())
  })
  await b.bringToFront()
  await expect
    .poll(() => b.getByTestId('remote-screen').evaluate((v: HTMLVideoElement) => v.videoWidth))
    .toBeGreaterThan(0)
  const startTime = Date.now() + 1000
  const source = (desktop ? b : a).evaluate(async (startTime) => {
    const marker = document.createElement('canvas')
    marker.width = 480
    marker.height = 300
    Object.assign(marker.style, {
      position: 'fixed',
      top: '50%',
      left: '50%',
      transform: 'translate(-50%,-50%)',
      zIndex: '1000',
    })
    document.body.appendChild(marker)
    const paint = marker.getContext('2d')!
    const onsetTimes: number[] = []
    let on = false
    while (Date.now() - startTime < 11600) {
      const now = Date.now() - startTime
      const pulse = now >= 2000 && (now - 2000) % 1800 < 600
      if (pulse !== on) {
        on = pulse
        if (on) onsetTimes.push(now)
      }
      paint.fillStyle = on ? '#00fc21' : '#182431'
      paint.fillRect(0, 0, 480, 300)
      paint.fillStyle = '#697ac1'
      paint.fillRect((now / 4) % 470, 20, 10, 20)
      await new Promise((r) => setTimeout(r, 12))
    }
    marker.remove()
    return onsetTimes
  }, startTime)
  const readings = await b.evaluate(async (startTime) => {
    const video = document.querySelector('[data-testid=remote-screen]') as HTMLVideoElement
    const sample = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
    const track = window.probe.getTransceivers().find((t) => t.mid === '3')!.receiver.track
    const ctx = new AudioContext()
    await ctx.resume()
    const fft = ctx.createAnalyser()
    fft.smoothingTimeConstant = 0
    fft.fftSize = 2048
    ctx.createMediaStreamSource(new MediaStream([track])).connect(fft)
    const data = new Float32Array(fft.frequencyBinCount)
    const index = Math.round((fft.fftSize * 1020) / ctx.sampleRate)
    const gain = ctx.createGain(),
      tone = ctx.createOscillator()
    gain.gain.value = 0
    tone.frequency.value = 1020
    tone.connect(gain).connect(ctx.destination)
    tone.start()
    const events: { onset: number; videoMs?: number; audioMs?: number }[] = []
    let on = false
    const colors = new Set<string>()
    while (Date.now() - startTime < 11600) {
      const now = Date.now() - startTime
      const pulse = now >= 2000 && (now - 2000) % 1800 < 600
      if (pulse !== on) {
        on = pulse
        if (on) events.push({ onset: Math.round(now) })
        gain.gain.value = on ? 0.025 : 0
      }
      const e = events.at(-1)
      if (e) {
        sample.drawImage(video, 0, 0, 64, 36)
        const pixels = sample.getImageData(0, 0, 64, 36).data
        let green = 0
        for (let i = 0; i < pixels.length; i += 4) {
          const r = pixels[i],
            g = pixels[i + 1],
            b = pixels[i + 2]
          if (g > 165 && r < 80 && b < 105) green++
        }
        colors.add(String(green))
        if (green > 40 && e.videoMs == null) e.videoMs = Math.round(now - e.onset)
        fft.getFloatFrequencyData(data)
        if (data[index] > -70 && e.audioMs == null) e.audioMs = Math.round(now - e.onset)
      }
      await new Promise((r) => setTimeout(r, 12))
    }
    tone.stop()
    await ctx.close()
    console.log(
      'video test',
      JSON.stringify({
        frames: video.getVideoPlaybackQuality().totalVideoFrames,
        colors: [...colors].slice(0, 10),
        width: innerWidth,
        height: innerHeight,
      }),
    )
    return events
  }, startTime)
  const onsets = await source
  const measurements = readings.map((e, i) => ({
    ...e,
    videoOnset: onsets[i],
    videoMinusAudioMs:
      e.videoMs == null || e.audioMs == null ? null : e.videoMs - e.audioMs + e.onset - onsets[i],
  }))
  console.log(measurements)
  expect(measurements.length).toBeGreaterThanOrEqual(5)
  expect(measurements.every((e) => e.videoMinusAudioMs !== null)).toBe(true)
  mkdirSync('evidence/v020', { recursive: true })
  writeFileSync(
    output,
    JSON.stringify(
      { time: new Date(), source: desktop ? 'desktop' : 'test page', measurements },
      null,
      2,
    ),
  )
}
