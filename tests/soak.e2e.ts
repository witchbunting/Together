import { test, expect } from '@playwright/test'
import { syntheticInput } from './sources'
import { launch } from './launch'
import { observe, stats, check } from './probe'
import { link, click } from './link'
import { appendFileSync, mkdirSync } from 'node:fs'
test('30 min two-process duplex AV (canvas and oscillator)', async () => {
  test.skip(!process.env.TOGETHER_SOAK, 'opt in')
  test.setTimeout(1960000)
  const A = await launch(),
    B = await launch(),
    a = A.page,
    b = B.page
  const log = 'evidence/soak-' + Date.now() + '.jsonl'
  mkdirSync('evidence', { recursive: true })
  const record = (v: unknown) => appendFileSync(log, JSON.stringify(v) + '\n')
  try {
    await observe(a)
    await observe(b)
    await link(a, b)
    for (const p of [a, b]) {
      await syntheticInput(p, 525)
      await p.getByTestId('remote-mic').evaluate((v: HTMLVideoElement) => (v.volume = 0.001))
      await click(p, '开启摄像头')
      await expect(p.getByRole('button', { name: '关闭摄像头' })).toBeEnabled()
      await click(p, '开启麦克风')
      await expect(p.getByRole('button', { name: '关闭麦克风' })).toBeEnabled()
    }
    await Promise.all([check(a, [0, 1]), check(b, [0, 1])])
    const sample = async ({ page, app }: typeof A) => ({
      ...(await stats(page)),
      ...(await app.evaluate(({ app }) =>
        app.getAppMetrics().reduce(
          (acc, x) => ({
            cpu: acc.cpu + x.cpu.percentCPUUsage,
            workingSetKiB: acc.workingSetKiB + x.memory.workingSetSize,
          }),
          { cpu: 0, workingSetKiB: 0 },
        ),
      )),
    })
    const start = performance.now()
    let prev: Awaited<ReturnType<typeof sample>>[] = []
    for (let i = 0; i <= 180; i++) {
      await new Promise((r) => setTimeout(r, Math.max(0, start + i * 10000 - performance.now() + 10)))
      const ends = await Promise.all([sample(A), sample(B)])
      const ms = Math.round(performance.now() - start)
      record({ time: new Date().toISOString(), ms, ends })
      if (i % 30 === 0) console.log('seconds', ms / 1000)
      ends.forEach((s, j) => {
        expect(['succeeded', 'in-progress']).toContain(s.pair)
        expect(s).toMatchObject({
          dtls: 'connected',
          local: 'host',
          remote: 'host',
          tracks: 2,
          servers: 0,
        })
        if (i) {
          expect(s.rx[0][1]).toBeGreaterThan(prev[j].rx[0][1])
          expect(s.rx[1][0]).toBeGreaterThan(prev[j].rx[1][0])
          expect(s.rx[1][2]).toBeGreaterThan(prev[j].rx[1][2])
        }
      })
      prev = ends
    }
    for (const p of [a, b]) await check(p, [0, 1])
    await click(a, '挂断')
    for (const p of [a, b]) await expect.poll(async () => (await stats(p)).tracks).toBe(0)
    record({ released: true, elapsed: performance.now() - start })
  } finally {
    await Promise.all([A.app.close(), B.app.close()])
  }
})
