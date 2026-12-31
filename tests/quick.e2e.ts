import { expect, test, type Page } from '@playwright/test'
import { start } from './liteHost'
import { launch } from './launch'
import { click } from './link'
import { observe, stats, check } from './probe'
import { syntheticInput } from './sources'
import { mkdirSync, writeFileSync } from 'node:fs'
mkdirSync('evidence/v052', { recursive: true })
async function create(a: Page) {
  await click(a, '创建链接')
  await expect(a.getByTestId('phase'))
    .toHaveText('等待加入', { timeout: 9000 })
    .catch(async (e) => {
      console.log(await a.getByRole('alert').allTextContents())
      throw e
    })
  const link = await a.getByLabel('本端信息').inputValue()
  expect(link.startsWith('together://1/')).toBe(true)
  expect(link.length).toBeLessThan(365)
  return link
}
async function join(a: Page, b: Page) {
  const link = await create(a)
  await b.getByLabel('对方信息').fill(link)
  await click(b, '加入通话')
  for (const p of [b, a])
    await expect(p.getByTestId('phase'))
      .toHaveText('已连接', { timeout: 12000 })
      .catch(async (e) => {
        console.log(
          await a.getByRole('alert').allTextContents(),
          await b.getByRole('alert').allTextContents(),
        )
        throw e
      })
  return link
}
test('single paste lite A/V, cancellation, rejoin and release', async () => {
  const A = await start()
  try {
    const B = await start()
    try {
      const a = A.page,
        b = B.page
      await observe(a)
      await observe(b)
      await a.screenshot({ path: 'evidence/v052/home.png' })
      await create(a)
      await click(a, '取消连接')
      const link = await join(a, b)
      for (const p of [a, b]) {
        await syntheticInput(p, 410)
        await p.getByTestId('remote-mic').evaluate((v: HTMLVideoElement) => (v.volume = 0.001))
        await click(p, '开启摄像头')
        await click(p, '开启麦克风')
      }
      await Promise.all([check(a, [0, 1]), check(b, [0, 1])])
      const result = { characters: link.length, host: await stats(a), guest: await stats(b) }
      console.log('direct', JSON.stringify(result))
      await click(b, '挂断')
      await expect(a.getByTestId('phase')).toHaveText('未连接')
      await b.getByLabel('对方信息').fill(link)
      await click(b, '加入通话')
      await expect(b.getByRole('alert')).toContainText('无法取得邀请', { timeout: 12000 })
      await join(b, a)
      await click(a, '挂断')
      await expect(b.getByTestId('phase')).toHaveText('未连接')
      writeFileSync('evidence/v052/quick.json', JSON.stringify(result, null, 2))
    } finally {
      await B.close()
    }
  } finally {
    await A.close()
  }
})
test('lite local camera check and release', async () => {
  const A = await start('--use-fake-device-for-media-stream --disable-gpu')
  try {
    const a = A.page
    await observe(a)
    await click(a, '摄像头自检')
    await expect(a.getByRole('status')).toContainText('已收到画面', { timeout: 12000 })
    await a.screenshot({ path: 'evidence/v052/camera.png' })
    await click(a, '关闭自检')
    expect(
      await a.evaluate(() => window.captures.every((x) => x.readyState === 'ended') && !window.probe),
    ).toBe(true)
  } finally {
    await A.close()
  }
})
test('single paste in both directions between Electron and Lite', async () => {
  const A = await launch()
  try {
    const B = await start()
    try {
      const a = A.page,
        b = B.page
      await join(a, b)
      await click(a, '挂断')
      await expect(b.getByTestId('phase')).toHaveText('未连接')
      await join(b, a)
      await click(a, '挂断')
    } finally {
      await B.close()
    }
  } finally {
    await A.app.close()
  }
})
test('lite camera unavailable and access denied give actionable messages', async () => {
  const A = await start()
  try {
    const p = A.page
    await p.evaluate(() => {
      let i = 0
      navigator.mediaDevices.getUserMedia = async () => {
        throw new DOMException('test', i++ ? 'NotAllowedError' : 'NotFoundError')
      }
    })
    await click(p, '摄像头自检')
    await expect(p.getByRole('status')).toContainText('NotFoundError')
    await click(p, '重新检测')
    await expect(p.getByRole('status')).toContainText('NotAllowedError')
    await click(p, '关闭自检')
  } finally {
    await A.close()
  }
})
