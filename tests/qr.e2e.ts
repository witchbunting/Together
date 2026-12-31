import { expect, test, type Page } from '@playwright/test'
import jsQR from 'jsqr'
import { launch } from './launch'
import { click } from './link'
import { QrCollector } from '../src/qr'

async function decodeCanvas(page: Page) {
  const { width, height, data } = await page.getByTestId('qr-canvas').evaluate((el) => {
    const canvas = el as HTMLCanvasElement
    const ctx = canvas.getContext('2d')!
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
    return { width: img.width, height: img.height, data: Array.from(img.data) }
  })
  const result = jsQR(new Uint8ClampedArray(data), width, height)
  if (!result?.data) throw Error('Failed to decode QR canvas')
  return result.data
}

async function scanAllFrames(page: Page) {
  const canvas = page.getByTestId('qr-canvas')
  await canvas.waitFor({ timeout: 15000 })
  const total = Number(await canvas.getAttribute('data-total'))
  const collector = new QrCollector()
  if (total > 1) {
    const pause = page.getByRole('button', { name: '暂停切换' })
    if (await pause.isVisible()) await pause.click()
  }
  for (let i = 0; i < total; i++) {
    const raw = await decodeCanvas(page)
    const res = await collector.feed(raw)
    if (res.status === 'done') return res.text
    if (res.status === 'error') throw Error(res.message)
    if (i + 1 < total) {
      await page.getByRole('button', { name: '下一帧' }).click()
      await page.waitForTimeout(60)
    }
  }
  throw Error('Did not finish collecting all QR frames')
}

test('QR code direct link and multi-frame offer/answer exchange connect two peers', async () => {
  test.setTimeout(60000)
  const A = await launch()
  const B = await launch()
  const a = A.page
  const b = B.page
  try {
    // 1. Direct link static QR
    await click(a, '创建链接')
    const linkQr = await scanAllFrames(a)
    expect(linkQr).toBe(await a.getByLabel('本端信息').inputValue())
    expect(linkQr).toMatch(/^together:\/\/1\//)
    await b.getByLabel('对方信息').fill(linkQr)
    await click(b, '加入通话')
    for (const p of [a, b]) await expect(p.getByTestId('phase')).toHaveText('已连接', { timeout: 15000 })
    await click(a, '挂断')
    for (const p of [a, b]) await expect(p.getByTestId('phase')).toHaveText('未连接', { timeout: 10000 })

    // 2. Manual offer/answer multi-frame QR
    await click(a, '创建邀请')
    const offerText = await scanAllFrames(a)
    expect(offerText).toBe(await a.getByLabel('本端信息').inputValue())
    await b.getByLabel('对方信息').fill(offerText)
    await click(b, '生成应答')
    const answerText = await scanAllFrames(b)
    expect(answerText).toBe(await b.getByLabel('本端信息').inputValue())
    await a.getByLabel('对方信息').fill(answerText)
    await click(a, '应用应答')
    for (const p of [a, b]) await expect(p.getByTestId('phase')).toHaveText('已连接', { timeout: 15000 })
    await click(a, '挂断')
  } finally {
    await Promise.all([A.app.close(), B.app.close()])
  }
})
