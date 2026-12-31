import { test, expect } from '@playwright/test'
import { start } from './liteHost'
import { observe, stats, check } from './probe'
import { click, link } from './link'
import { mkdirSync } from 'node:fs'
import { launch } from './launch'
for (const lite of [true, false])
  test(
    (lite ? 'Lite' : 'Full') +
      ' change live camera, keep audio, roll back an unavailable input, remember selection',
    async () => {
      const A = lite
        ? await start('--use-fake-device-for-media-stream=device-count=3 --disable-gpu')
        : await launch(3)
      try {
        const B = await start()
        try {
          const a = A.page,
            b = B.page
          await observe(a)
          await observe(b)
          await link(a, b)
          await b.getByTestId('remote-mic').evaluate((v: HTMLVideoElement) => (v.volume = 0.001))
          await click(a, '开启摄像头')
          await click(a, '开启麦克风')
          await check(b, [0, 1])
          await click(a, '设置')
          const field = a.getByRole('combobox', { name: '摄像头' })
          await expect(field).toBeEnabled()
          const devices = await a.evaluate(async () =>
            (await navigator.mediaDevices.enumerateDevices())
              .filter((d) => d.kind === 'videoinput')
              .map((d) => d.deviceId),
          )
          console.log('camera count', devices.length)
          expect(devices.length).toBeGreaterThanOrEqual(3)
          const current = () =>
            a.evaluate(() => window.probe.getTransceivers()[0].sender.track?.getSettings().deviceId)
          const old = await current()
          const next = devices.filter((id) => id !== old).at(-1)!
          await field.selectOption(next)
          await expect.poll(current).toBe(next)
          await expect(field).toHaveValue(next)
          await expect.poll(async () => (await stats(a)).tracks).toBe(2)
          await check(b, [0, 1])
          mkdirSync('evidence/v052', { recursive: true })
          await a.screenshot({
            path: lite ? 'evidence/v052/switch.png' : 'evidence/v052/switch-full.png',
          })
          await a.evaluate(() => {
            navigator.mediaDevices.getUserMedia = async () =>
              document.createElement('canvas').captureStream(0)
          })
          await field.selectOption(old!)
          await expect(a.getByRole('dialog').getByText(/NotReadableError/)).toBeVisible({
            timeout: 8000,
          })
          expect(await current()).toBe(next)
          await a.evaluate(() => {
            navigator.mediaDevices.getUserMedia = async () => {
              throw new DOMException('test', 'NotReadableError')
            }
          })
          await field.selectOption(old!)
          await expect(a.getByRole('dialog').getByText(/NotReadableError/)).toBeVisible()
          expect(await current()).toBe(next)
          await expect(field).toHaveValue(next)
          await check(b, [0, 1])
          await click(a, '关闭设置')
          await click(a, '挂断')
          await expect.poll(async () => (await stats(a)).tracks).toBe(0)
          await a.reload()
          await click(a, '摄像头自检')
          await expect(a.getByRole('status')).toContainText('已收到画面')
          const chosen = await a.evaluate(
            () =>
              (document.querySelector<HTMLVideoElement>('video')!.srcObject as MediaStream)
                .getVideoTracks()[0]
                .getSettings().deviceId,
          )
          expect(chosen === next).toBe(true)
          await click(a, '关闭自检')
        } finally {
          await B.close()
        }
      } finally {
        if ('app' in A) await A.app.close()
        else await A.close()
      }
    },
  )
