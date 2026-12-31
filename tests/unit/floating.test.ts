import { expect, test } from 'vitest'
import { cameraBox } from '../../src/FloatingCamera'
test('camera stays inside the stage on rotation and leaves the exit button free', () => {
  for (const [w, h] of [
    [360, 690],
    [640, 232],
    [980, 412],
    [1920, 1080],
  ])
    for (const sharing of [true, false])
      for (const width of [0, 120, 480, 1920]) {
        const box = cameraBox({ x: 1, y: 1, width }, w, h, sharing)
        expect(box.left).toBeGreaterThanOrEqual(8)
        expect(box.top).toBeGreaterThanOrEqual(sharing ? 60 : 8)
        expect(box.left + box.width).toBe(w - 8)
        expect(box.top + box.height).toBe(h - 8)
      }
})
