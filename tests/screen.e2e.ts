import { verifyFloat } from './float'
import { test, expect, type Page } from '@playwright/test'
import { syntheticInput } from './sources'
import { launch } from './launch'
import { link, click } from './link'
import { observe, stats, check } from './probe'
import { mkdirSync, writeFileSync } from 'node:fs'

async function select(p: Page) {
  await click(p, '共享屏幕')
  await p.getByTestId('screen-0').click()
  await expect(p.getByRole('button', { name: '停止共享' })).toBeEnabled()
}
import { tone, spectrum } from './tones'
test('real display and system loopback, isolation, handover', async () => {
  const A = await launch(),
    B = await launch(),
    a = A.page,
    b = B.page
  try {
    // On one desktop, don't feed the decoded screen back into the display capture.
    // The sharing window remains visible to the native capturer.
    await B.app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setContentProtection(true),
    )
    await observe(a)
    await observe(b)
    await link(a, b)
    await click(b, '共享屏幕')
    await click(b, '取消共享')
    await b.getByTestId('remote-sound').evaluate((v: HTMLVideoElement) => (v.volume = 0.001))
    for (const p of [a, b]) {
      await syntheticInput(p, p === a ? 270 : 660)
      await p
        .getByTestId('remote-mic')
        .evaluate((v: HTMLVideoElement, vol) => (v.volume = vol), p === a ? 0.35 : 0.001)
      await click(p, '开启摄像头')
      await click(p, '开启麦克风')
    }
    await Promise.all([check(a, [0, 1]), check(b, [0, 1])])
    await select(a)
    console.log('share', await a.getByRole('alert').allTextContents(), await stats(a))
    await expect(a.getByRole('button', { name: '关闭系统声音' })).toBeEnabled()
    await expect(b.getByRole('button', { name: '对方正在共享' })).toBeDisabled()
    await tone(a, 440)
    await tone(b, 880)
    const [levels, microphone] = await Promise.all([spectrum(b), spectrum(a, '1')])
    console.log('peer voice', microphone)
    expect(microphone.peer660dB).toBeGreaterThan(-60)
    expect(levels.peer660dB).toBeLessThan(levels.external880dB - 20)
    console.log('levels', levels, await stats(b))
    expect(levels.external880dB).toBeGreaterThan(-70)
    expect(levels.self440dB).toBeLessThan(levels.external880dB - 25)
    await Promise.all([check(a, [0, 1]), check(b, [0, 1, 2, 3])])
    const video = await b
      .getByTestId('remote-screen')
      .evaluate((v: HTMLVideoElement) => [v.videoWidth, v.videoHeight])
    expect(video[0]).toBeGreaterThan(0)
    const measured = { levels, microphone, video, sender: await stats(a), receiver: await stats(b) }
    await verifyFloat(b)
    await click(b, '放大共享')
    await verifyFloat(b)
    await tone(b, 880)
    await check(b, [0, 1, 2, 3])
    await click(b, '返回通话')
    await click(a, '关闭系统声音')
    await expect.poll(async () => (await stats(a)).tracks).toBe(3)
    await check(b, [2])
    await click(a, '开启系统声音')
    await expect.poll(async () => (await stats(a)).tracks, { timeout: 15000 }).toBe(4)
    await tone(b, 880)
    await check(b, [2, 3])
    await click(a, '停止共享')
    await expect.poll(async () => (await stats(a)).tracks).toBe(2)
    await click(a, '关闭麦克风')
    await click(b, '关闭麦克风')
    await select(b)
    await check(a, [2])
    await click(b, '停止共享')
    await expect.poll(async () => (await stats(b)).tracks).toBe(1)
    await Promise.all(
      [a, b].map((p) =>
        p.getByRole('button', { name: '共享屏幕' }).evaluate((el: HTMLButtonElement) => el.click()),
      ),
    )
    await expect
      .poll(async () => (await a.getByRole('dialog').count()) + (await b.getByRole('dialog').count()))
      .toBe(1)
    await click((await a.getByRole('dialog').count()) ? a : b, '取消共享')
    mkdirSync('evidence/v052', { recursive: true })
    writeFileSync(
      'evidence/v052/screen.json',
      JSON.stringify({ ...measured, time: new Date(), handover: true }, null, 2),
    )
  } finally {
    await Promise.all([A.app.close(), B.app.close()])
  }
})
