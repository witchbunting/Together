import { test, expect } from '@playwright/test'
import { launch } from './launch'
import { start } from './liteHost'
import { link, click } from './link'
import { observe, check } from './probe'
import { syntheticInput } from './sources'
test('remember only with consent, reconnect without a link in both directions, forget', async () => {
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
      for (const p of [a, b]) {
        await p.reload()
        await expect(p.getByRole('button', { name: '连接已配对设备' })).toBeVisible()
        await observe(p)
      }
      for (const [x, y] of [
        [a, b],
        [b, a],
      ]) {
        await click(x, '连接已配对设备')
        await expect(x.getByText('正在寻找已配对设备')).toBeVisible()
        await click(y, '连接已配对设备')
        for (const p of [x, y])
          await expect(p.getByTestId('phase')).toHaveText('已连接', { timeout: 25000 })
        await syntheticInput(x, 410)
        await click(x, '开启摄像头')
        await check(y, [0])
        await click(x, '挂断')
        await expect(y.getByTestId('phase')).toHaveText('未连接')
      }
      await a.screenshot({ path: 'evidence/v052/paired.png' })
      await click(a, '忘记设备')
      await click(a, '确认忘记')
      await a.reload()
      await expect(a.getByRole('button', { name: '创建链接' })).toBeVisible()
      await expect(a.getByRole('button', { name: '连接已配对设备' })).toHaveCount(0)
    } finally {
      await B.close()
    }
  } finally {
    await A.app.close()
  }
})
