import { test, expect } from '@playwright/test'
import { launch } from './launch'
import { link, click } from './link'
test('manual SDP, bidirectional control, hangup and retry', async () => {
  const A = await launch(),
    B = await launch()
  const a = A.page,
    b = B.page
  try {
    await a.getByLabel('对方信息').fill('bad')
    await click(a, '生成应答')
    await expect(a.getByRole('alert')).toContainText('完整')
    const text = await link(a, b)
    await click(a, '挂断')
    await expect(b.getByTestId('phase')).toHaveText('未连接')
    await b.getByLabel('对方信息').fill(text)
    await click(b, '生成应答')
    await expect(b.getByRole('alert')).toContainText('已使用')
    await link(b, a)
  } finally {
    await Promise.all([A.app.close(), B.app.close()])
  }
})
