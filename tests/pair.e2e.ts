import { test, expect } from '@playwright/test'
import { launch } from './launch'
import { start } from './liteHost'
import { link, click } from './link'
import { observe, check } from './probe'
import { syntheticInput } from './sources'

test('save device with consent, rename, ring/reject/accept both ways, forget', async () => {
  const A = await launch()
  try {
    const B = await start()
    try {
      const a = A.page,
        b = B.page
      await link(a, b)
      await click(a, '记住对方')
      await click(b, '暂不配对')
      await expect(a.getByRole('button', { name: '记住对方' })).toBeEnabled()
      await click(b, '记住对方')
      await click(a, '确认配对')
      for (const p of [a, b]) await expect(p.getByText('已配对', { exact: true })).toBeVisible()
      await click(a, '挂断')
      await expect(b.getByTestId('phase')).toHaveText('未连接')

      // Ensure A (Electron) deterministically owns standby port 47683 on this single host
      await b.evaluate(() => window.together.wire('close', ''))
      await a.reload()
      await expect(a.getByRole('button', { name: '发送连接请求' })).toBeVisible()
      await observe(a)
      await observe(b)

      // Rename saved device on B
      await b.reload()
      await expect(b.getByRole('button', { name: '发送连接请求' })).toBeVisible()
      await observe(b)
      await b.getByRole('button', { name: /重命名/ }).click()
      await b.getByLabel('设备名称').fill('主力电脑')
      await click(b, '保存')
      await expect(b.locator('.savedName')).toContainText('主力电脑')

      // One-sided direct request B -> A (reject, then accept)
      await a.waitForTimeout(300)
      await click(b, '发送连接请求')
      const incomingA = a.getByRole('dialog', { name: '收到连接请求' })
      await expect(incomingA).toBeVisible({ timeout: 10000 })
      await click(a, '拒绝')
      await expect(b.getByRole('alert')).toContainText('拒绝', { timeout: 10000 })
      await expect(b.getByTestId('phase')).toHaveText('未连接')

      await click(b, '发送连接请求')
      await expect(incomingA).toBeVisible({ timeout: 10000 })
      await click(a, '接受连接')
      for (const p of [a, b])
        await expect(p.getByTestId('phase')).toHaveText('已连接', { timeout: 25000 })
      await syntheticInput(b, 410)
      await click(b, '开启摄像头')
      await check(a, [0])
      await click(a, '挂断')
      await expect(b.getByTestId('phase')).toHaveText('未连接')

      // Ensure B (Windows Lite) deterministically owns standby port 47683 for A -> B ring
      await a.evaluate(() => window.together.wire('close', ''))
      await b.reload()
      await expect(b.getByRole('button', { name: '发送连接请求' })).toBeVisible()
      await observe(b)
      await b.waitForTimeout(300)
      await click(a, '发送连接请求')
      const incomingB = b.getByRole('dialog', { name: '收到连接请求' })
      await expect(incomingB).toBeVisible({ timeout: 10000 })
      await click(b, '接受连接')
      for (const p of [a, b])
        await expect(p.getByTestId('phase')).toHaveText('已连接', { timeout: 25000 })
      await syntheticInput(a, 440)
      await click(a, '开启摄像头')
      await check(b, [0])
      await click(a, '挂断')
      await expect(b.getByTestId('phase')).toHaveText('未连接')

      await click(a, '忘记')
      await click(a, '确认忘记')
      await a.reload()
      await expect(a.getByRole('button', { name: '创建链接' })).toBeVisible()
      await expect(a.getByRole('button', { name: '发送连接请求' })).toHaveCount(0)
    } finally {
      await B.close()
    }
  } finally {
    await A.app.close()
  }
})
