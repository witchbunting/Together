import { measureTiming } from './timingProbe'
import { launch } from './launch'
import { tone, spectrum } from './tones'
import { test, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { appendFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { link, click } from './link'
import { observe, check, stats } from './probe'
import { syntheticInput } from './sources'
import { summary } from '../src/signal'

import { start } from './liteHost'
test('standalone Windows exe, direct duplex and controls', async () => {
  const A = await start(process.env.LITE_TEST_CAPTURE ?? ''),
    a = A.page
  try {
    mkdirSync('evidence/v052', { recursive: true })
    await a.screenshot({ path: 'evidence/v052/home.png' })
    const B = await start(),
      b = B.page
    try {
      await observe(a)
      await observe(b)
      const invitation = await link(a, b)
      const candidates = summary(JSON.parse(invitation).sdp)
      console.log('candidates', candidates)
      for (const p of [a, b]) {
        await syntheticInput(p, p === a ? 270 : 660)
        await p
          .getByTestId('remote-mic')
          .evaluate((v: HTMLVideoElement, level) => (v.volume = level), p === a ? 0.35 : 0.001)
        await click(p, '开启摄像头')
        await click(p, '开启麦克风')
      }
      await Promise.all([check(a, [0, 1]), check(b, [0, 1])])
      await expect(a.getByTestId('verdict')).toContainText('未见 TURN')
      const result = { candidates, offer: await stats(a), answer: await stats(b) }
      console.log(result)
      await a.screenshot({ path: 'evidence/v052/call.png' })
      const rate = (i = 0) =>
        a.evaluate(
          (index) =>
            window.probe.getTransceivers()[index].sender.getParameters().encodings[0].maxBitrate,
          i,
        )
      await expect.poll(() => rate()).toBe(1350000)
      await click(a, '设置')
      await a.screenshot({ path: 'evidence/v052/settings.png' })
      await click(a, '省流')
      await expect.poll(() => rate()).toBe(420000)
      await click(a, '清晰')
      await expect.poll(() => rate()).toBe(2400000)
      await click(a, '均衡')
      await expect.poll(() => rate()).toBe(1350000)
      await click(a, '关闭设置')
      await click(a, '共享屏幕')
      await expect(a.getByRole('dialog')).toBeVisible()
      await click(a, '取消共享')
      if (process.env.LITE_TEST_CAPTURE) {
        await click(a, '共享屏幕')
        await a.getByTestId('screen-0').click()
        await a.waitForTimeout(1000)
        if (!(await a.getByRole('button', { name: '停止共享' }).isVisible()))
          console.log(
            execFileSync('.sdk/picker.exe', [String(A.pid)], { windowsHide: true, encoding: 'utf8' }),
          )
        await expect(a.getByRole('button', { name: '停止共享' })).toBeVisible({ timeout: 15000 })
        console.log(
          'capture',
          await a.getByRole('alert').allTextContents(),
          await a.evaluate(() =>
            window.captures.map((t) => [t.kind, t.getSettings().displaySurface, t.readyState]),
          ),
        )
        await b.getByTestId('remote-sound').evaluate((v: HTMLVideoElement) => (v.volume = 0.001))
        await expect.poll(() => rate()).toBe(420000)
        await expect.poll(() => rate(2)).toBe(2700000)
        await tone(a, 440)
        await tone(b, 880)
        const [levels, voice] = await Promise.all([spectrum(b), spectrum(a, '1')])
        console.log({ levels, voice })
        await check(b, [0, 1, 2, 3])
        await check(a, [0, 1])
        const sharing = {
          levels,
          voice,
          receiver: await stats(b),
          camera: await rate(),
          screen: await rate(2),
        }
        writeFileSync('evidence/v052/sharing.json', JSON.stringify(sharing, null, 2))
        if (process.env.LITE_TIMING) {
          // Allow the earlier 440/880 Hz probes to finish before measuring the 1020 Hz pulses.
          await b.waitForTimeout(6000)
          execFileSync('.sdk/picker.exe', [String(B.pid), 'focus'], { windowsHide: true })
          await measureTiming(a, b, true, 'evidence/v052/timing-lite.json')
        }
        await click(b, '放大共享')
        await b.keyboard.press('Escape')
        await expect(b.getByRole('button', { name: '放大共享' })).toBeVisible()
        await click(a, '关闭系统声音')
        const hasSound = () => a.evaluate(() => !!window.probe.getTransceivers()[3].sender.track)
        await expect.poll(hasSound).toBe(false)
        await check(b, [0, 1, 2])
        await click(a, '开启系统声音')
        await expect.poll(hasSound).toBe(true)
        await tone(b, 880)
        await check(b, [2, 3])
        await click(a, '停止共享')
        await expect.poll(() => rate()).toBe(1350000)
        await expect.poll(async () => (await stats(a)).tracks).toBe(2)
        expect(voice.peer660dB).toBeGreaterThan(-60)
        expect(levels.external880dB).toBeGreaterThan(-70)
        expect(levels.self440dB).toBeLessThan(levels.external880dB - 20)
        expect(levels.peer660dB).toBeLessThan(levels.external880dB - 20)
      }
      await click(b, '挂断')
      for (const p of [a, b]) {
        await expect(p.getByTestId('phase')).toHaveText('未连接')
        await expect.poll(async () => (await stats(p)).tracks).toBe(0)
      }
      writeFileSync('evidence/v052/direct.json', JSON.stringify(result, null, 2))
    } finally {
      await B.close()
    }
  } finally {
    await A.close()
  }
})
test('WebView2 and Electron can call each other', async () => {
  const lite = await start()
  try {
    const electron = await launch()
    try {
      const a = lite.page,
        b = electron.page
      await observe(a)
      await observe(b)
      await link(b, a)
      for (const page of [a, b]) {
        await syntheticInput(page, 440)
        await page.getByTestId('remote-mic').evaluate((v: HTMLVideoElement) => (v.volume = 0.001))
        await click(page, '开启摄像头')
        await click(page, '开启麦克风')
      }
      await Promise.all([check(a, [0, 1]), check(b, [0, 1])])
      await click(b, '共享屏幕')
      await b.getByRole('checkbox').uncheck()
      await b.getByTestId('screen-0').click()
      await check(a, [0, 1, 2])
      writeFileSync(
        'evidence/v052/mixed.json',
        JSON.stringify({ lite: await stats(a), electron: await stats(b) }, null, 2),
      )
      await click(b, '挂断')
      await expect(a.getByTestId('phase')).toHaveText('未连接')
    } finally {
      await electron.app.close()
    }
  } finally {
    await lite.close()
  }
})
test('lightweight endurance, process resources and media release', async () => {
  const seconds = Number(process.env.LITE_SOAK || 0)
  test.skip(!seconds, 'opt in')
  test.setTimeout((seconds + 100) * 1000)
  mkdirSync('evidence/v052', { recursive: true })
  const file = 'evidence/v052/endurance-' + Date.now() + '.jsonl'
  const A = await start()
  try {
    const B = await start()
    try {
      const pair = [A, B]
      const a = A.page,
        b = B.page
      await observe(a)
      await observe(b)
      await link(a, b)
      for (const { page } of pair) {
        await syntheticInput(page, 525)
        await page.getByTestId('remote-mic').evaluate((v: HTMLVideoElement) => (v.volume = 0.001))
        await click(page, '开启摄像头')
        await click(page, '开启麦克风')
      }
      await Promise.all([check(a, [0, 1]), check(b, [0, 1])])
      const measure = () =>
        JSON.parse(
          execFileSync(
            'powershell.exe',
            [
              '-NoProfile',
              '-NonInteractive',
              '-Command',
              `
 $ErrorActionPreference='Stop'
 $rows=Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'"
 $data=foreach($root in @(${A.pid},${B.pid})){
 $ids=@($root)
 for($i=0;$i -lt 4;$i++){foreach($row in $rows){if($ids -contains $row.ParentProcessId -and $ids -notcontains $row.ProcessId){$ids+=$row.ProcessId}}}
 $ps=Get-Process -Id $ids -ErrorAction SilentlyContinue
 [PSCustomObject]@{count=$ps.Count;cpuSeconds=($ps|Measure-Object CPU -Sum).Sum;workingSetMiB=[Math]::Round(($ps|Measure-Object WorkingSet64 -Sum).Sum/1MB,1);privateMiB=[Math]::Round(($ps|Measure-Object PrivateMemorySize64 -Sum).Sum/1MB,1)}
 }
 ConvertTo-Json -Compress -InputObject $data
 `,
            ],
            { encoding: 'utf8', windowsHide: true },
          ),
        )
      const begin = performance.now()
      let prev: Awaited<ReturnType<typeof stats>>[] = []
      for (let i = 0; i <= seconds; i += 10) {
        await new Promise((r) => setTimeout(r, Math.max(0, begin + 1000 * i + 20 - performance.now())))
        const ends = await Promise.all([stats(a), stats(b)])
        const ms = Math.round(performance.now() - begin)
        const usage = i % 60 === 0 || i === seconds ? measure() : undefined
        appendFileSync(file, JSON.stringify({ ms, ends, usage }) + '\n')
        if (i % 300 === 0) console.log(file, ms, usage)
        ends.forEach((t, j) => {
          expect(t).toMatchObject({
            local: 'host',
            remote: 'host',
            dtls: 'connected',
            tracks: 2,
            servers: 0,
          })
          expect(['succeeded', 'in-progress']).toContain(t.pair)
          if (i) {
            expect(t.rx[0][1]).toBeGreaterThan(prev[j].rx[0][1])
            expect(t.rx[1][0]).toBeGreaterThan(prev[j].rx[1][0])
            expect(t.rx[1][2]).toBeGreaterThan(prev[j].rx[1][2])
          }
        })
        prev = ends
      }
      await click(a, '挂断')
      for (const { page } of pair) {
        await expect.poll(async () => (await stats(page)).tracks).toBe(0)
        await expect.poll(() => page.evaluate(() => window.probe.connectionState)).toBe('closed')
      }
      appendFileSync(file, JSON.stringify({ released: true, elapsed: performance.now() - begin }) + '\n')
    } finally {
      await B.close()
    }
  } finally {
    await A.close()
  }
})
test('WebView2 native fake device acquisition, quality and independent stops', async () => {
  const flags = '--use-fake-device-for-media-stream --disable-gpu'
  const A = await start(flags)
  try {
    const B = await start(flags)
    try {
      const a = A.page,
        b = B.page
      await observe(a)
      await observe(b)
      await link(a, b)
      for (const p of [a, b]) {
        await p.getByTestId('remote-mic').evaluate((v: HTMLVideoElement) => (v.volume = 0.001))
        await click(p, '开启摄像头')
        await click(p, '开启麦克风')
      }
      await Promise.all([check(a, [0, 1]), check(b, [0, 1])])
      const dimensions = () =>
        a.evaluate(() => {
          const { width, height, frameRate } = window.probe
            .getTransceivers()[0]
            .sender.track!.getSettings()
          return { width, height, frameRate }
        })
      const balanced = await dimensions()
      await click(a, '设置')
      await click(a, '省流')
      await expect.poll(async () => (await dimensions()).width).toBeLessThanOrEqual(640)
      const economy = await dimensions()
      await click(a, '清晰')
      await expect.poll(async () => (await dimensions()).width).toBeGreaterThan(640)
      const clear = await dimensions()
      await click(a, '关闭设置')
      await expect(a.getByRole('alert')).toHaveCount(0)
      await click(a, '关闭摄像头')
      await check(b, [1])
      await click(a, '开启摄像头')
      await click(b, '关闭麦克风')
      await check(a, [0])
      await click(b, '开启麦克风')
      await Promise.all([check(a, [0, 1]), check(b, [0, 1])])
      mkdirSync('evidence/v052', { recursive: true })
      writeFileSync(
        'evidence/v052/devices.json',
        JSON.stringify({ balanced, economy, clear, receiver: await stats(b) }, null, 2),
      )
      await click(a, '挂断')
      for (const p of [a, b]) await expect.poll(async () => (await stats(p)).tracks).toBe(0)
    } finally {
      await B.close()
    }
  } finally {
    await A.close()
  }
})
