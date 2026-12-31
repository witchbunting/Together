import { spectrum } from './tones'
import { test, expect, type Page } from '@playwright/test'
import { start } from './liteHost'
import { launch } from './launch'
import { observe, stats } from './probe'
import { syntheticInput } from './sources'
import { summary } from '../src/signal'
import { execFileSync, spawn } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
const adb = (...args: string[]) =>
  execFileSync(resolve('.sdk/android/platform-tools/adb.exe'), ['-s', 'emulator-5584', ...args], {
    encoding: 'utf8',
    windowsHide: true,
  }).trim()
async function android() {
  const pid = adb('shell', 'pidof', 'app.together.call')
  if (!/^\d+$/.test(pid)) throw Error('启动 Together 测试包')
  const port = adb('forward', 'tcp:0', 'localabstract:webview_devtools_remote_' + pid)
  const pages = (await fetch('http://127.0.0.1:' + port + '/json').then((r) => r.json())) as {
    url: string
    webSocketDebuggerUrl: string
  }[]
  const url = pages.find((p) => p.url === 'https://together.invalid/index.html')!.webSocketDebuggerUrl
  const socket = new WebSocket(url)
  await new Promise((ok, fail) => {
    socket.onopen = ok
    socket.onerror = fail
  })
  let seq = 0
  const callbacks = new Map<number, (d: any) => void>()
  socket.onmessage = (e) => {
    const msg = JSON.parse(String(e.data))
    callbacks.get(msg.id)?.(msg)
    callbacks.delete(msg.id)
  }
  const evaluate = (fn: Function, arg: unknown) =>
    new Promise((ok, fail) => {
      const id = ++seq
      callbacks.set(id, (msg) =>
        msg.error || msg.result.exceptionDetails
          ? fail(Error(msg.result?.exceptionDetails?.exception?.description || 'CDP error'))
          : ok(msg.result.result.value),
      )
      socket.send(
        JSON.stringify({
          id,
          method: 'Runtime.evaluate',
          params: {
            expression: '(' + fn.toString() + ')(' + JSON.stringify(arg) + ')',
            awaitPromise: true,
            returnByValue: true,
            userGesture: true,
          },
        }),
      )
    })
  return {
    page: { evaluate } as unknown as Page,
    close: () => {
      socket.close()
      adb('forward', '--remove', 'tcp:' + port)
    },
  }
}
const click = async (p: Page, name: string) =>
  p.evaluate((name) => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) => b.innerText.trim() === name)
    if (!btn || btn.disabled) throw Error('button missing ' + name)
    btn.click()
  }, name)
const state = (p: Page) =>
  p.evaluate(() => [
    document.querySelector('[data-testid=phase]')?.textContent,
    document.querySelector('[role=alert]')?.textContent,
    Array.from(document.querySelectorAll('button')).map((x) => x.innerText.trim()),
  ])
const exchange = async (p: Page, q: Page, answer = false) => {
  await expect.poll(() => p.evaluate(() => !!document.querySelector('textarea[readonly]'))).toBe(true)
  const value = await p.evaluate(
    () => document.querySelector<HTMLTextAreaElement>('textarea[readonly]')!.value,
  )
  const quick = value.startsWith('together://')
  if (!quick) console.log(answer ? 'answer' : 'offer', summary(JSON.parse(value).sdp))
  await q.evaluate((value) => {
    const area = document.querySelector('textarea:not([readonly])')!
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, value)
    area.dispatchEvent(new Event('input', { bubbles: true }))
  }, value)
  await click(q, quick ? '加入通话' : answer ? '应用应答' : '生成应答')
}
test('Android and Windows media interoperability', async () => {
  test.skip(!process.env.TEST_ANDROID, 'isolated Android emulator only')
  const phone = await android(),
    b = phone.page
  const desktop = process.env.USE_ZIP ? await launch() : await start()
  const a = desktop.page
  try {
    mkdirSync('evidence/v052', { recursive: true })
    await observe(a)
    await observe(b)
    const [p, q] = process.env.REVERSE ? [b, a] : [a, b]
    await click(p, process.env.FAST_LINK ? '创建链接' : '创建邀请')
    await exchange(p, q)
    if (!process.env.FAST_LINK) await exchange(q, p, true)
    for (const side of [a, b])
      await expect.poll(async () => (await state(side))[0], { timeout: 14000 }).toBe('已连接')
    console.log('selected', await stats(b))
    await syntheticInput(a, 430)
    if (process.env.REVERSE) await syntheticInput(b, 660)
    for (const side of [a, b]) {
      await side.evaluate(() => {
        document.querySelectorAll('video').forEach((v) => (v.volume = 0.001))
      })
      await click(side, '开启摄像头')
      await expect.poll(async () => (await state(side))[2], { timeout: 12000 }).toContain('关闭摄像头')
      await click(side, '开启麦克风')
      await expect.poll(async () => (await state(side))[2], { timeout: 12000 }).toContain('关闭麦克风')
    }
    const media = async (p: Page) => {
      const before = await stats(p)
      await expect
        .poll(
          async () => {
            const t = await stats(p)
            return t.rx[0][1] > before.rx[0][1] && t.rx[1][0] > before.rx[1][0]
          },
          { timeout: 12000 },
        )
        .toBe(true)
    }
    await Promise.all([media(a), media(b)])
    const result = { android: await stats(b), windows: await stats(a) }
    console.log('media', JSON.stringify(result))
    for (const t of Object.values(result)) {
      expect(t.servers).toBe(0)
      expect(t.dtls).toBe('connected')
      for (const candidate of [t.local, t.remote]) expect(['host', 'prflx']).toContain(candidate)
    }
    expect(result.android.rx[1][2]).toBeGreaterThan(0)
    writeFileSync(
      'evidence/v052/' + (process.env.REVERSE ? 'reverse' : 'interop') + '.json',
      JSON.stringify(result, null, 2),
    )
    if (process.env.REVERSE) expect(result.windows.rx[1][2]).toBeGreaterThan(0)
    const touchCamera = async () => {
      const geo = () =>
        b.evaluate(() => {
          const r = document.querySelector('.floatingCamera')!.getBoundingClientRect()
          return [r.left, r.top, r.width, r.height, devicePixelRatio]
        })
      const [x, y, w, h, dpr] = await geo()
      const swipe = async (l: number, t: number, dx: number, dy: number) => {
        adb(
          'shell',
          'input',
          'swipe',
          ...[l, t + 24, l + dx, t + dy + 24].map((n) => String(Math.round(n * dpr))),
          '640',
        )
        await a.waitForTimeout(500)
        return geo()
      }
      const moved = await swipe(x + w * 0.55, y + h * 0.5, -80, 125)
      console.log('mobile drag', [x, y, w, h], moved)
      expect(moved[0]).toBeLessThan(x - 36)
      const grown = await swipe(moved[0] + 14, moved[1] + moved[3] - 14, -48, 25)
      console.log('mobile resize', grown)
      expect(grown[2]).toBeGreaterThan(w + 16)
    }
    if (process.env.PHONE_RECEIVE) {
      await click(a, '共享屏幕')
      await a.getByTestId('screen-0').click()
      await expect.poll(async () => (await stats(b)).rx[2][1], { timeout: 15000 }).toBeGreaterThan(2)
      await click(b, '放大共享')
      await a.waitForTimeout(600)
      await touchCamera()
      await click(b, '返回通话')
      await click(a, '停止共享')
    }
    if (process.env.PHONE_SHARE) {
      adb('shell', 'screencap', '-p', '/data/local/tmp/together-call.png')
      adb('pull', '/data/local/tmp/together-call.png', 'evidence/v052/android-call.png')
      await click(b, '共享屏幕')
      await expect.poll(async () => (await state(b))[2]).toContain('继续选择共享内容')
      await click(b, '继续选择共享内容')
      const ui = () => {
        adb('shell', 'uiautomator', 'dump', '/data/local/tmp/together.xml')
        return adb('shell', 'cat', '/data/local/tmp/together.xml')
      }
      const tap = (xml: string, text: RegExp) => {
        const nodes = xml.split('<node ').filter((x) => text.test(x.split(' bounds=')[0]))
        const coords = nodes[0]?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/)
        if (!coords) {
          console.log(xml.match(/text="[^"]+"/g)?.slice(0, 20))
          throw Error('picker control missing ' + text)
        }
        adb(
          'shell',
          'input',
          'tap',
          String((Number(coords[1]) + Number(coords[3])) >> 1),
          String((Number(coords[2]) + Number(coords[4])) >> 1),
        )
      }
      await a.waitForTimeout(1100)
      let xml = ui()
      if (xml.includes('A single app') || xml.includes('Share one app') || xml.includes('单个应用')) {
        tap(xml, /text="(A single app|Share one app|单个应用)/i)
        tap(ui(), /text="(Entire screen|Share entire screen|整个屏幕)/i)
        xml = ui()
      }
      tap(xml, /text="(Start|Start now|Start recording|Share screen|Share|立即开始|开始共享)"/i)
      await expect.poll(async () => (await state(b))[2], { timeout: 10000 }).toContain('停止共享')
      await expect.poll(async () => (await stats(a)).rx[2][1], { timeout: 12000 }).toBeGreaterThan(2)
      if (process.env.PHONE_TONE) {
        const row = adb(
          'shell',
          'content',
          'query',
          '--uri',
          'content://media/external/audio/media',
          '--projection',
          '_id:_display_name',
        )
          .split('\n')
          .find((s) => s.includes('TogetherProbe.wav'))
        const id = row?.match(/_id=(\d+)/)?.[1]
        if (!id) throw Error('No test tone')
        console.log(
          adb(
            'shell',
            'am',
            'start',
            '-W',
            '-a',
            'android.intent.action.VIEW',
            '-d',
            'content://media/external/audio/media/' + id,
            '-t',
            'audio/wav',
            '-f',
            '1',
          ),
        )
        const readings = await spectrum(a)
        console.log('Android loopback', readings)
        writeFileSync('evidence/v052/android-sound.json', JSON.stringify(readings))
        adb('shell', 'am', 'start', '-W', '-n', 'app.together.call/.Main')
        expect(readings.external880dB).toBeGreaterThan(-80)
      }
      await a.waitForTimeout(1100)
      console.log('Android share', await state(b), JSON.stringify(await stats(a)))
      writeFileSync('evidence/v052/android-share.json', JSON.stringify(await stats(a), null, 2))
      await click(b, '关闭系统声音')
      await expect.poll(async () => (await state(b))[2]).toContain('开启系统声音')
      await click(b, '开启系统声音')
      await expect.poll(async () => (await state(b))[2]).toContain('关闭系统声音')
      await click(b, '停止共享')
      await expect.poll(async () => (await stats(b)).tracks).toBe(2)
      await expect.poll(async () => (await state(a))[2]).toContain('共享屏幕')
      await click(a, '共享屏幕')
      await a.getByTestId('screen-0').click()
      await expect.poll(async () => (await stats(b)).rx[2][1], { timeout: 12000 }).toBeGreaterThan(2)
      await expect.poll(async () => (await stats(b)).rx[3][0]).toBeGreaterThan(0)
      if (process.env.PHONE_TONE) {
        const tone = spawn(
          'powershell.exe',
          [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            "$player=[Media.SoundPlayer]::new((Resolve-Path '.sdk/android/probe.wav').Path);$player.PlaySync()",
          ],
          { windowsHide: true },
        )
        try {
          await a.waitForTimeout(1200)
          const readings = await spectrum(b)
          console.log('Windows loopback', readings)
          writeFileSync('evidence/v052/windows-sound.json', JSON.stringify(readings))
          expect(readings.external880dB).toBeGreaterThan(-80)
        } finally {
          tone.kill()
        }
      }
      console.log('Windows share', JSON.stringify(await stats(b)))
      writeFileSync('evidence/v052/windows-share.json', JSON.stringify(await stats(b), null, 2))
      await click(a, '停止共享')
    }
    if (process.env.TEST_BILI) {
      await click(a, '记住对方')
      await expect.poll(async () => (await state(b))[2]).toContain('确认配对')
      await click(b, '确认配对')
      await expect(a.getByText('已配对', { exact: true })).toBeVisible()
      await click(b, '挂断')
      await expect.poll(async () => (await state(a))[0]).toBe('未连接')
      await click(a, '连接已配对设备')
      await expect(a.getByText('正在寻找已配对设备')).toBeVisible()
      await click(b, '连接已配对设备')
      for (const side of [a, b])
        await expect.poll(async () => (await state(side))[0], { timeout: 25000 }).toBe('已连接')
      console.log('paired again')
      await click(a, '开启摄像头')
      await expect
        .poll(() =>
          b.evaluate(
            () => document.querySelector<HTMLVideoElement>('[data-testid="remote-camera"]')!.videoWidth,
          ),
        )
        .toBeGreaterThan(0)
      await click(a, '一起看')
      await a.getByLabel('视频链接').fill('https://www.bilibili.com/video/BV1CAxaeHEeH/?p=7&t=85')
      await click(a, '邀请一起看')
      await expect.poll(async () => (await state(b))[2]).toContain('加入一起看')
      await click(b, '加入一起看')
      const read = async (p: Page) => p.evaluate(() => window.together.player('read'))
      const positions = async () => Promise.all([read(a), read(b)])
      await expect
        .poll(
          async () => {
            const both = await positions()
            console.log('waiting', both)
            return both.every((v) => v.startsWith('['))
          },
          { timeout: 26000 },
        )
        .toBe(true)
      await a.waitForTimeout(2500)
      console.log('players', await positions())
      if (await a.getByRole('button', { name: '同步播放' }).isVisible())
        await a.getByRole('button', { name: '同步播放' }).click()
      await expect
        .poll(
          async () => {
            const [x, y] = (await positions()).map((r) => JSON.parse(r))
            return x[2] && y[2] && Math.abs(x[0] - y[0]) < 0.85
          },
          { timeout: 16000 },
        )
        .toBeTruthy()
      await a.getByRole('button', { name: '同步暂停' }).click()
      await expect
        .poll(async () => {
          const [x, y] = (await positions()).map((r) => JSON.parse(r))
          return !x[2] && !y[2] && Math.abs(x[0] - y[0]) < 0.5
        })
        .toBeTruthy()
      console.log('paused', await positions())
      const surface = () =>
        b.evaluate(() => {
          const rect = document.querySelector('.watchSurface')!.getBoundingClientRect()
          return [rect.width, rect.height, innerWidth, document.documentElement.scrollWidth]
        })
      const normal = await surface()
      await b.evaluate(() =>
        document.querySelector<HTMLButtonElement>('[aria-label="放大视频"]')!.click(),
      )
      await a.waitForTimeout(500)
      const larger = await surface()
      console.log('mobile layout', normal, larger)
      expect(larger[1]).toBeGreaterThan(normal[1])
      expect(larger[3]).toBeLessThanOrEqual(larger[2] + 1)
      await touchCamera()
      adb('shell', 'screencap', '-p', '/data/local/tmp/together-camera.png')
      adb('pull', '/data/local/tmp/together-camera.png', 'evidence/v052/android-floating.png')
      await b.evaluate(() =>
        document.querySelector<HTMLButtonElement>('[aria-label="返回通话"]')!.click(),
      )
      await expect.poll(surface).toEqual(normal)
      await click(b, '结束一起看')
    }
    await click(b, '挂断')
    await expect.poll(async () => (await state(a))[0]).toBe('未连接')
  } catch (e) {
    for (const side of [a, b])
      console.log(await state(side).catch(() => []), await stats(side).catch(() => null))
    throw e
  } finally {
    phone.close()
    if ('app' in desktop) await desktop.app.close()
    else await desktop.close()
  }
})
