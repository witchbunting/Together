import { it, expect } from 'vitest'
import { modes, profile } from '../../src/quality'
it('keeps the screen sharp while reducing camera load', () => {
  for (const m of modes) {
    const a = profile(m, 'camera'),
      b = profile(m, 'camera', true),
      s = profile(m, 'screen', true)
    expect(b.kbps).toBeLessThan(a.kbps)
    expect(b.width * b.height * b.fps).toBeLessThan(a.width * a.height * a.fps)
    expect(b.kbps).toBeLessThan(s.kbps)
  }
  expect(profile('均衡', 'screen')).toMatchObject({ width: 1920, height: 1080, fps: 15 })
  expect(profile('清晰', 'screen').fps).toBe(30)
})
