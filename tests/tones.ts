import type { Page } from '@playwright/test'
export async function tone(p: Page, hz: number) {
  await p.evaluate(async (frequency) => {
    const ac = new AudioContext()
    await ac.resume()
    const osc = ac.createOscillator(),
      gain = ac.createGain()
    gain.gain.value = 0.025
    osc.frequency.value = frequency
    osc.connect(gain).connect(ac.destination)
    osc.start()
    osc.stop(ac.currentTime + 7)
  }, hz)
}
export async function spectrum(p: Page, mid = '3') {
  return p.evaluate(async (mid) => {
    const track = window.probe.getTransceivers().find((t) => t.mid === mid)!.receiver.track
    const audio = new AudioContext()
    const fft = audio.createAnalyser()
    fft.fftSize = 8192
    audio.createMediaStreamSource(new MediaStream([track])).connect(fft)
    await audio.resume()
    await new Promise((r) => setTimeout(r, 1500))
    const data = new Float32Array(fft.frequencyBinCount)
    fft.getFloatFrequencyData(data)
    const power = (hz: number) => {
      const i = Math.round((hz * fft.fftSize) / audio.sampleRate)
      return Math.round(Math.max(-160, ...data.slice(i - 2, i + 3)))
    }
    const result = { external880dB: power(880), self440dB: power(440), peer660dB: power(660) }
    await audio.close()
    return result
  }, mid)
}
