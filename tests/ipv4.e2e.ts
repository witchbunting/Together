import { test, expect } from '@playwright/test'
import { launch } from './launch'
import { click } from './link'
import { observe, stats, check } from './probe'
import { syntheticInput } from './sources'

test('exchange only IPv4 host candidates in both directions', async () => {
  const A = await launch(),
    B = await launch(),
    a = A.page,
    b = B.page
  try {
    await observe(a)
    await observe(b)
    await click(a, '创建邀请')
    for (const [p, q] of [
      [a, b],
      [b, a],
    ]) {
      await p.getByLabel('本端信息').waitFor()
      const offer = JSON.parse(await p.getByLabel('本端信息').inputValue())
      offer.sdp = offer.sdp
        .split('\r\n')
        .filter(
          (x: string) => !x.startsWith('a=candidate:') || /^\d+\.\d+\.\d+\.\d+$/.test(x.split(' ')[4]),
        )
        .join('\r\n')
      await q.getByLabel('对方信息').fill(JSON.stringify(offer))
      await click(q, q === b ? '生成应答' : '应用应答')
    }
    for (const p of [a, b]) {
      await expect(p.getByTestId('phase')).toHaveText('已连接')
      await syntheticInput(p, 525)
      await click(p, '开启摄像头')
    }
    for (const p of [a, b]) {
      await check(p, [0])
      expect((await stats(p)).ipv6).toBe(false)
    }
  } finally {
    await Promise.all([A.app.close(), B.app.close()])
  }
})
