import { expect, test, type Page } from '@playwright/test'
import jsQR from 'jsqr'
import { launch } from './launch'
import { click } from './link'

async function decodeCanvas(page: Page) {
  const canvas = page.getByTestId('qr-canvas')
  await canvas.waitFor({ timeout: 15000 })
  const { width, height, data } = await canvas.evaluate((el) => {
    const c = el as HTMLCanvasElement
    const ctx = c.getContext('2d')!
    const img = ctx.getImageData(0, 0, c.width, c.height)
    return { width: img.width, height: img.height, data: Array.from(img.data) }
  })
  const result = jsQR(new Uint8ClampedArray(data), width, height)
  if (!result?.data) throw Error('Failed to decode QR canvas')
  return result.data
}

test('static QR connects direct links and manual invite hides animated QR', async () => {
  test.setTimeout(60000)
  const A = await launch()
  const B = await launch()
  const a = A.page
  const b = B.page
  try {
    // 1. Direct link shows static QR and connects two peers
    await click(a, '创建链接')
    const linkQr = await decodeCanvas(a)
    expect(linkQr).toBe(await a.getByLabel('本端信息').inputValue())
    expect(linkQr).toMatch(/^together:\/\/1\//)
    await b.getByLabel('对方信息').fill(linkQr)
    await click(b, '加入通话')
    for (const p of [a, b]) await expect(p.getByTestId('phase')).toHaveText('已连接', { timeout: 15000 })
    await click(a, '挂断')
    for (const p of [a, b]) await expect(p.getByTestId('phase')).toHaveText('未连接', { timeout: 10000 })

    // 2. Manual invite no longer shows a QR code or "扫码接收应答"
    await click(a, '创建邀请')
    await a.getByLabel('本端信息').waitFor({ timeout: 15000 })
    await expect(a.getByTestId('qr-canvas')).toHaveCount(0)
    await expect(a.getByRole('button', { name: '扫码接收应答' })).toHaveCount(0)
    await click(a, '取消连接')
  } finally {
    await Promise.all([A.app.close(), B.app.close()])
  }
})
