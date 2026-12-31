import { test, expect } from '@playwright/test'
import { launch } from './launch'
import { link, click } from './link'
import { observe, stats, check } from './probe'
import { syntheticInput } from './sources'
test('cancel gathering and reject stale or mismatched handshakes', async () => {
  const { app, page: p } = await launch()
  try {
    await p.evaluate(() => {
      const original = window.setTimeout
      window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: any[]) =>
        original(fn, ms === 600000 ? 1800 : ms, ...args)) as typeof setTimeout
    })
    await click(p, '创建邀请')
    await click(p, '取消连接')
    await click(p, '创建邀请')
    await p.getByLabel('本端信息').waitFor()
    const offer = JSON.parse(await p.getByLabel('本端信息').inputValue())
    await p
      .getByLabel('对方信息')
      .fill(JSON.stringify({ ...offer, type: 'answer', id: crypto.randomUUID() }))
    await click(p, '应用应答')
    await expect(p.getByRole('alert')).toContainText('会话不匹配')
    await expect(p.getByRole('alert')).toContainText('邀请已过期')
    await expect(p.getByTestId('phase')).toHaveText('未连接')
  } finally {
    await app.close()
  }
})
test('absent or denied device, disconnect and audio-less fallback', async () => {
  const A = await launch(),
    B = await launch(),
    a = A.page,
    b = B.page
  try {
    await observe(a)
    await observe(b)
    await link(a, b)
    await a.evaluate(() => {
      let i = 0
      navigator.mediaDevices.getUserMedia = async () => {
        throw new DOMException('test', i++ ? 'NotAllowedError' : 'NotFoundError')
      }
    })
    await click(a, '开启摄像头')
    await expect(a.getByRole('alert')).toContainText('未找到设备')
    await click(a, '开启麦克风')
    await expect(a.getByRole('alert')).toContainText('未授权')
    await syntheticInput(a, 270)
    await click(a, '开启摄像头')
    await check(b, [0])
    await a.evaluate(() => {
      const track = window.captures.find((t) => t.kind === 'video')!
      track.stop()
      track.dispatchEvent(new Event('ended'))
    })
    await expect(a.getByRole('alert')).toContainText('已断开')
    await expect(a.getByRole('button', { name: '开启摄像头' })).toBeEnabled()
    await a.evaluate(() => {
      const capture = navigator.mediaDevices.getDisplayMedia
      navigator.mediaDevices.getDisplayMedia = async (opts) => {
        if (opts?.audio) throw new DOMException('test', 'NotReadableError')
        return capture(opts)
      }
    })
    await click(a, '共享屏幕')
    await a.getByTestId('screen-0').click()
    await expect(a.getByRole('alert')).toContainText('仅共享画面')
    await check(b, [2])
    expect((await stats(a)).tracks).toBe(1)
    await click(a, '停止共享')
    await expect.poll(async () => (await stats(a)).tracks).toBe(0)
    await expect(b.getByRole('button', { name: '共享屏幕' })).toBeEnabled()
  } finally {
    await Promise.all([A.app.close(), B.app.close()])
  }
})
test('abandoned real answer times out and returns to idle', async () => {
  test.setTimeout(120000)
  const A = await launch(),
    B = await launch(),
    a = A.page,
    b = B.page
  try {
    await click(a, '创建邀请')
    await a.getByLabel('本端信息').waitFor()
    await b.getByLabel('对方信息').fill(await a.getByLabel('本端信息').inputValue())
    await click(a, '取消连接')
    await click(b, '生成应答')
    await b.getByLabel('本端信息').waitFor()
    await expect(b.getByTestId('phase')).toHaveText('未连接', { timeout: 98000 })
    await expect(b.getByRole('alert')).toContainText(/直连失败|超时|中断/)
  } finally {
    await Promise.all([A.app.close(), B.app.close()])
  }
})
