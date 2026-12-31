import { execFileSync } from 'node:child_process'
import { verifyFloat } from './float'
import { test, expect } from '@playwright/test'
import { launch } from './launch'
import { start } from './liteHost'
import { click, link } from './link'
import { observe, check, stats } from './probe'
import { syntheticInput } from './sources'
import { writeFileSync } from 'node:fs'
test('Bilibili independent playback, pause, seek, recover drift and exit', async () => {
  test.skip(!process.env.TEST_BILI, 'requires public Bilibili playback')
  const A = await launch()
  try {
    const B = await start('--mute-audio')
    try {
      const a = A.page,
        b = B.page
      await observe(a)
      await observe(b)
      await link(a, b)
      await syntheticInput(a, 440)
      await syntheticInput(b, 470)
      for (const p of [a, b]) await click(p, '开启摄像头')
      await check(a, [0])
      await check(b, [0])
      await b.getByTestId('remote-mic').evaluate((v: HTMLVideoElement) => (v.volume = 0.001))
      await click(a, '开启麦克风')
      a.on('crash', () => console.log('A crash'))
      b.on('crash', () => console.log('B crash'))
      const state = async (p: typeof a) =>
        JSON.parse(
          await p
            .evaluate(() => window.together.player('read'))
            .then((v) => (v === 'closed' ? 'null' : v)),
        )
      const both = () => Promise.all([state(a), state(b)])
      const aligned = async (playing: boolean) => {
        await expect
          .poll(
            async () => {
              const [x, y] = await both()
              return !!(
                x &&
                y &&
                x[2] === playing &&
                y[2] === playing &&
                !x[3] &&
                !y[3] &&
                Math.abs(x[0] - y[0]) < 0.8
              )
            },
            { timeout: 22000 },
          )
          .toBeTruthy()
        const result = await both()
        console.log('positions', result)
        return result
      }
      await click(a, '一起看')
      await a
        .getByLabel('视频链接')
        .fill('https://www.bilibili.com/video/BV1CAxaeHEeH/?p=7&t=85&share_source=none')
      await a.getByRole('dialog').screenshot({ path: 'evidence/v055/invite.png' })
      await click(a, '邀请一起看')
      await expect(b.getByRole('dialog')).toContainText('第 7 P')
      expect(await state(b)).toBeNull()
      await click(b, '加入一起看')
      await expect(a.getByRole('button', { name: '共享屏幕' })).toBeDisabled()
      await expect.poll(async () => (await state(a))?.[4], { timeout: 25000 }).toBeGreaterThan(100)
      await expect.poll(async () => (await state(b))?.[4], { timeout: 25000 }).toBeGreaterThan(100)
      await a.waitForTimeout(2000)
      if (await a.getByRole('button', { name: '同步播放' }).isVisible()) await click(a, '同步播放')
      const playing = await aligned(true)
      for (const p of [a, b])
        await expect(p.getByRole('button', { name: 'B 站账号' })).toHaveText(/\d+×\d+/)
      expect(
        await A.app.evaluate(({ webContents, session }) =>
          webContents
            .getAllWebContents()
            .some(
              (w) =>
                w.getURL().startsWith('https://player.bilibili.com/') &&
                w.session === session.fromPartition('persist:together-bilibili'),
            ),
        ),
      ).toBeTruthy()
      await click(b, '同步暂停')
      const paused = await aligned(false)
      await a.getByTitle('快进 10 秒').click()
      await expect
        .poll(
          async () => {
            const bothNow = await both()
            console.log(
              'seek samples',
              bothNow,
              await a.getByRole('alert').allTextContents(),
              await b.getByRole('alert').allTextContents(),
            )
            return bothNow[1]?.[0] ?? -1
          },
          { timeout: 18000 },
        )
        .toBeGreaterThan(paused[1][0] + 9)
      const seek = await aligned(false)
      await b.evaluate(() => window.together.player('sync:20.00,1.00,0'))
      const corrected = await aligned(false)
      expect(corrected[1][0]).toBeGreaterThan(80)
      await click(a, '同步播放')
      const resumed = await aligned(true)
      await check(b, [0, 1])
      const full = async () => ({
        count: await A.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length),
        rect: await a.locator('webview').boundingBox(),
        visible: await a.locator('webview').isVisible(),
        inner: await A.app.evaluate(async ({ webContents }) => {
          const guest = webContents
            .getAllWebContents()
            .find(
              (w) =>
                w.getURL().startsWith('https://player.bilibili.com/') ||
                w.getURL().startsWith('https://www.bilibili.com/video/'),
            )
          if (!guest) return null
          return await guest.executeJavaScript('({width:innerWidth,height:innerHeight})')
        }),
      })
      const lite = () =>
        b
          .context()
          .pages()
          .find((p) => p.url().startsWith('https://player.bilibili.com/'))
      const verifyLayout = async (p: typeof a, big: boolean) => {
        const target = await p.getByTestId('watch-surface').boundingBox()
        if (!target) throw Error('no player area')
        const fullInfo = p === a ? await full() : null
        const actual =
          p === a
            ? fullInfo!.rect
            : await lite()?.evaluate(() => ({ width: innerWidth, height: innerHeight }))
        console.log(p === a ? 'full' : 'lite', big ? 'expanded' : 'normal', target, actual, fullInfo?.inner)
        expect(actual).toBeDefined()
        expect(Math.abs(actual!.width - target.width)).toBeLessThan(3)
        expect(Math.abs(actual!.height - target.height)).toBeLessThan(3)
        if (fullInfo) {
          expect(fullInfo.inner).toBeTruthy()
          expect(Math.abs(fullInfo.inner.width - target.width)).toBeLessThan(3)
          expect(Math.abs(fullInfo.inner.height - target.height)).toBeLessThan(3)
        }
        if (big) expect(Math.abs(target.width - (await p.evaluate(() => innerWidth)))).toBeLessThan(2)
        else
          for (const camera of ['local-camera', 'remote-camera']) {
            const r = await p.getByTestId(camera).boundingBox()
            expect(r?.x).toBeGreaterThanOrEqual(target.x + target.width)
          }
      }
      expect(await full()).toMatchObject({ count: 1, visible: true })
      for (const p of [a, b]) {
        await verifyLayout(p, false)
        await click(p, '放大视频')
        await p.waitForTimeout(450)
        await verifyLayout(p, true)
        await verifyFloat(p)
        if (p === a) {
          await a.screenshot({ path: 'evidence/v055/floating.png' })
          await click(b, '关闭摄像头')
          await expect(a.locator('.floatingCamera')).toHaveCount(0)
          await click(b, '开启摄像头')
          await expect(a.locator('.floatingCamera')).toBeVisible()
        } else {
          const handle = execFileSync(
            'powershell.exe',
            ['-NoProfile', '-Command', '(Get-Process -Id ' + B.pid + ').MainWindowHandle.ToInt64()'],
            { windowsHide: true, encoding: 'utf8' },
          ).trim()
          const capture = await A.app.evaluate(async ({ desktopCapturer }, handle) => {
            const wins = await desktopCapturer.getSources({
              types: ['window'],
              thumbnailSize: { width: 1000, height: 740 },
            })
            return wins
              .find((w) => w.id.split(':')[1] === handle)
              ?.thumbnail.toPNG()
              .toString('base64')
          }, handle)
          if (capture) writeFileSync('evidence/v055/lite-floating.png', Buffer.from(capture, 'base64'))
        }
        await click(p, '返回通话')
        await click(p, '设置')
        await expect(p.locator('.shade')).toBeVisible()
        await click(p, '关闭设置')
        await p.waitForTimeout(350)
        await verifyLayout(p, false)
      }
      await A.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(970, 680))
      await a.waitForTimeout(600)
      await verifyLayout(a, false)
      await click(a, '放大视频')
      await a.keyboard.press('Escape')
      await expect(a.getByRole('button', { name: '放大视频' })).toBeVisible()
      await check(b, [0, 1])
      const rx = await stats(b)
      expect(rx.rx[2][0] + rx.rx[3][0]).toBe(0)
      const frame = await A.app.evaluate(async ({ BrowserWindow, desktopCapturer }) => {
        const win = BrowserWindow.getAllWindows()[0]
        win.show()
        const sources = await desktopCapturer.getSources({
          types: ['window'],
          thumbnailSize: { width: 1100, height: 840 },
        })
        return sources
          .find((s) => s.id === win.getMediaSourceId())
          ?.thumbnail.toPNG()
          .toString('base64')
      })
      if (frame) writeFileSync('evidence/v055/watching.png', Buffer.from(frame, 'base64'))
      writeFileSync(
        'evidence/v055/watch.json',
        JSON.stringify({ playing, paused, seek, corrected, resumed, rx }, null, 2),
      )
      await click(b, '结束一起看')
      for (const p of [a, b]) {
        await expect(p.getByRole('button', { name: '一起看' })).toBeVisible()
        await expect.poll(() => state(p)).toBeNull()
      }
      await check(a, [0])
      await check(b, [0, 1])
      await expect(a.locator('webview')).toHaveCount(0)
      await click(a, '挂断')
    } finally {
      await B.close()
    }
  } finally {
    await A.app.close()
  }
})
