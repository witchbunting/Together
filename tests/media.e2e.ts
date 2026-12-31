import { test, expect } from '@playwright/test'
import { launch } from './launch'
import { link, click } from './link'
import { observe, stats, check } from './probe'
test('duplex camera and microphone, isolation, release', async () => {
  const extraSeconds = Number(process.env.VIRTUAL_AV_SECONDS ?? 0)
  test.setTimeout(90000 + extraSeconds * 1000)
  const A = await launch(true),
    B = await launch(true),
    a = A.page,
    b = B.page
  try {
    await observe(a)
    await observe(b)
    await link(a, b)
    for (const p of [a, b]) {
      await click(p, '开启摄像头')
      await click(p, '开启麦克风')
    }

    await Promise.all([check(a, [0, 1]), check(b, [0, 1])])
    for (const p of [a, b]) {
      await expect
        .poll(() => p.getByTestId('remote-camera').evaluate((v: HTMLVideoElement) => v.videoWidth))
        .toBeGreaterThan(0)
      await expect
        .poll(() => p.getByTestId('remote-mic').evaluate((v: HTMLVideoElement) => !v.paused && !v.muted))
        .toBe(true)
    }
    for (let i = 0; i < 2; i++) {
      await click(a, '关闭摄像头')
      await check(b, [1])
      await click(a, '开启摄像头')
      await click(b, '关闭麦克风')
      await check(a, [0])
      await click(b, '开启麦克风')
    }
    await check(a, [0, 1])
    await check(b, [0, 1])
    if (extraSeconds > 0) {
      for (const p of [a, b])
        await p.getByTestId('remote-mic').evaluate((v: HTMLVideoElement) => (v.volume = 0.001))
      const until = Date.now() + 1000 * extraSeconds
      while (Date.now() < until) {
        await a.waitForTimeout(10000)
        await Promise.all([check(a, [0, 1]), check(b, [0, 1])])
      }
      console.log('extended virtual AV', extraSeconds, await stats(a), await stats(b))
    }
    await click(a, '挂断')
    for (const p of [a, b]) await expect.poll(async () => (await stats(p)).tracks).toBe(0)
  } finally {
    await Promise.all([A.app.close(), B.app.close()])
  }
})
