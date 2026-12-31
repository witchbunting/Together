import { expect, type Page } from '@playwright/test'
export async function verifyFloat(p: Page) {
  const camera = p.locator('.floatingCamera')
  await expect(camera).toBeVisible()
  await expect
    .poll(() => camera.locator('video').evaluate((v: HTMLVideoElement) => v.videoWidth))
    .toBeGreaterThan(0)
  const box = async () => (await camera.boundingBox())!
  const original = await box()
  expect(
    await camera.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    }),
  ).toBe(true)
  const drag = async (x: number, y: number, dx: number, dy: number) => {
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move(x + dx, y + dy, { steps: 8 })
    await p.mouse.up()
  }
  await drag(original.x + original.width / 2, original.y + original.height / 2, -113, 38)
  const moved = await box()
  expect(moved.x).toBeLessThan(original.x - 90)
  expect(moved.y).toBeGreaterThan(original.y + 25)
  await drag(moved.x + 12, moved.y + moved.height - 12, -60, 32)
  const grown = await box()
  console.log('camera', original, moved, grown)
  expect(grown.width).toBeGreaterThan(moved.width + 30)
  await drag(grown.x + grown.width / 2, grown.y + grown.height / 2, -2000, -1500)
  const corner = await box()
  const stage = (await p.locator('.stage').boundingBox())!
  expect(corner.x).toBeCloseTo(stage.x + 8, 0)
  expect(corner.y).toBeGreaterThanOrEqual(stage.y)
  await camera.dblclick()
  await expect.poll(box).toEqual(original)
}
