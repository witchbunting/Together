import { test, expect, type ElectronApplication } from '@playwright/test'
import { launch } from './launch'
import { click } from './link'
import { observe, check } from './probe'
import { readFileSync, existsSync, rmSync } from 'node:fs'

async function redirect(app: ElectronApplication, name: string) {
  return app.evaluate(({ app, dialog }, name) => {
    const filePath = app.getPath('userData') + '/' + name + '.json'
    dialog.showSaveDialog = async () => ({ canceled: false, filePath })
    return filePath
  }, name)
}
test('signal file transfer, diagnostic verdict, privacy and post-call export', async () => {
  const A = await launch(),
    B = await launch(),
    a = A.page,
    b = B.page
  try {
    await observe(a)
    await observe(b)
    await click(a, '创建邀请')
    await a.getByLabel('本端信息').waitFor()
    const file = await redirect(A.app, 'signal')
    await click(a, '另存为文件')
    await expect.poll(() => existsSync(file)).toBe(true)
    const signal = readFileSync(file, 'utf8')
    expect(signal === (await a.getByLabel('本端信息').inputValue())).toBe(true)
    await b.locator('input[type=file]').setInputFiles(file)
    await click(b, '生成应答')
    await b.getByLabel('本端信息').waitFor()
    rmSync(file)
    await a.getByLabel('对方信息').fill(await b.getByLabel('本端信息').inputValue())
    await click(a, '应用应答')
    await expect(a.getByTestId('phase')).toHaveText('已连接')
    await expect(a.getByTestId('verdict')).toContainText('证据不足')
    await click(b, '共享屏幕')
    await b.getByRole('checkbox').uncheck()
    await b.getByTestId('screen-0').click()
    await check(a, [2])
    for (const p of [a, b])
      await expect(p.getByTestId('verdict')).toContainText('未见 TURN', { timeout: 10000 })
    await click(b, '挂断')
    const reports = []
    for (const side of [A, B]) {
      const p = side.page
      await expect(p.getByTestId('phase')).toHaveText('未连接')
      await p.locator('summary').click()
      const out = await redirect(side.app, 'diagnostics')
      await click(p, '导出脱敏报告')
      await expect.poll(() => existsSync(out)).toBe(true)
      const raw = readFileSync(out, 'utf8')
      expect(
        /sdp|ice-pwd|fingerprint|candidate:|\d+\.\d+\.\d+\.\d+|[0-9a-f]{2,}:[0-9a-f]{2,}:/i.test(raw),
      ).toBe(false)
      const report = JSON.parse(raw)
      expect(report.relaySeen).toBe(false)
      expect(report.direct).toBeGreaterThan(0)
      expect(report.ended).toBeGreaterThan(report.started)
      expect(report.iceServers).toBe(0)
      reports.push(report)
    }
    expect(reports[0].id).toBe(reports[1].id)
    const { compare } = require('../scripts/verify.cjs')
    const reviewed = compare(reports[0], reports[1])
    expect(reviewed.relay).toBe(false)
    expect(reviewed.results.every((x: { active: number }) => x.active > 0)).toBe(true)
    expect(reviewed.complete).toBe(false)
    console.log(
      'report',
      reports.map((t) => [t.role, t.direct, t.samples.at(-1).routes[0]]),
    )
  } finally {
    await Promise.all([A.app.close(), B.app.close()])
  }
})
