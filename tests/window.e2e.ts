import { test, expect } from '@playwright/test'
import { launch } from './launch'
import { tone, spectrum } from './tones'
import { start } from './liteHost'
import { observe, check, stats } from './probe'
import { click, link } from './link'
import { execFileSync } from 'node:child_process'
for (const lite of [false, true]) {
  test((lite ? 'Lite' : 'Full') + ' captures only selected application window', async () => {
    test.skip(lite && !process.env.LITE_TEST_CAPTURE, 'native chooser needs the local test helper')
    const B = await launch()
    try {
      const A = lite ? await start('--force-renderer-accessibility') : await launch()
      try {
        const a = A.page,
          b = B.page
        await observe(a)
        await observe(b)
        await link(a, b)
        await B.app.evaluate(async ({ BrowserWindow }) => {
          const probe = new BrowserWindow({
            width: 540,
            height: 340,
            alwaysOnTop: true,
            webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
          })
          probe.removeMenu()
          await probe.loadURL(
            'data:text/html,' +
              encodeURIComponent(
                '<title>Together Window Probe</title><style>body{background:#16ce81}div{animation:move 1s infinite alternate; width:50px;height:40px;background:white}@keyframes move{to{transform:translateX(260px)}}</style><div></div>',
              ),
          )
        })
        await click(a, '共享屏幕')
        await click(a, '应用窗口')
        if ('pid' in A) {
          await a.getByTestId('window-0').click()
          await a.waitForTimeout(1100)
          console.log(
            execFileSync('.sdk/picker.exe', [String(A.pid), 'window'], {
              encoding: 'utf8',
              windowsHide: true,
            }),
          )
        } else {
          await expect(a.getByRole('checkbox')).not.toBeChecked()
          await a.getByRole('button', { name: /Together Window Probe/ }).click({ timeout: 6000 })
        }
        await expect(a.getByText('正在共享窗口')).toBeVisible({ timeout: 7000 })
        await check(b, [2])
        const result = await b.getByTestId('remote-screen').evaluate((v: HTMLVideoElement) => {
          const c = document.createElement('canvas').getContext('2d')!
          c.drawImage(v, v.videoWidth / 2, v.videoHeight / 2, 1, 1, 0, 0, 1, 1)
          const [r, g, b] = c.getImageData(0, 0, 1, 1).data
          return { width: v.videoWidth, height: v.videoHeight, marker: g > 160 && b > 75 && r < 60 }
        })
        console.log('received', result, (await stats(b)).rx[2])
        expect(result.marker).toBe(true)
        expect((await stats(a)).tracks).toBe(1)
        if (!lite) {
          await b.getByTestId('remote-sound').evaluate((v: HTMLVideoElement) => (v.volume = 0.001))
          await click(a, '开启系统声音')
          await expect(a.getByRole('button', { name: '关闭系统声音' })).toBeEnabled()
          await tone(b, 880)
          await check(b, [2, 3])
          const levels = await spectrum(b)
          console.log('window sound', levels)
          expect(levels.external880dB).toBeGreaterThan(-70)
          await click(a, '关闭系统声音')
          await check(b, [2])
        }
        await click(a, '停止共享')
        await expect.poll(async () => (await stats(a)).tracks).toBe(0)
        await click(a, '共享屏幕')
        await expect(a.getByTestId('screen-0')).toBeVisible()
        if (!lite) await expect(a.getByRole('checkbox')).toBeChecked()
        await click(a, '取消共享')
        await click(a, '挂断')
      } finally {
        if ('app' in A) await A.app.close()
        else await A.close()
      }
    } finally {
      await B.app.close()
    }
  })
}
