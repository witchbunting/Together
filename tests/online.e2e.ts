import { test, expect } from '@playwright/test'
import { launch } from './launch'
import { start } from './liteHost'
test('official Bilibili player on both Windows hosts', async () => {
  test.skip(!process.env.TEST_BILI, 'opt in to contact Bilibili')
  const A = await launch()
  try {
    const B = await start('--mute-audio')
    try {
      const read = async (p: typeof A.page, cmd: string) =>
        await p.evaluate((cmd) => window.together.player(cmd), cmd)
      await Promise.all(
        [A.page, B.page].map(async (p, i) => {
          const result = await read(p, 'open:BV1CAxaeHEeH:7:85')
          if (!i)
            await p.evaluate((url) => {
              const frame = document.createElement('iframe')
              frame.sandbox.add('allow-scripts', 'allow-same-origin')
              frame.allow = 'autoplay'
              frame.src = url
              document.body.append(frame)
            }, result)
          else await read(p, 'rect:20,80,550,260')
          let state = 'null'
          for (let k = 0; k < 20; k++) {
            await p.waitForTimeout(1000)
            state = await read(p, 'read')
            if (state.startsWith('[')) break
          }
          console.log('initial', i, state)
          if (state === 'null' && !i) {
            for (const w of A.app.windows().slice(1))
              console.log(
                'player status',
                await w.evaluate(() => [
                  location.hostname,
                  document.title,
                  document.body.innerText.slice(0, 120),
                  document.querySelectorAll('video').length,
                ]),
              )
          }
          expect.soft(state).toMatch(/^\[/)
          if (state.startsWith('[')) {
            await expect
              .poll(
                async () => {
                  const result = JSON.parse(await read(p, 'sync:90.00,1.00,0'))
                  return result && !result[3] && !result[2] && Math.abs(result[0] - 90) < 0.25
                },
                { timeout: 12000 },
              )
              .toBeTruthy()
            await p.waitForTimeout(500)
            const paused = JSON.parse(await read(p, 'read'))
            console.log('paused', i, paused)
            expect.soft(paused[0]).toBeCloseTo(90, 0)
            await read(p, 'play')
            await p.waitForTimeout(2100)
            const playing = JSON.parse(await read(p, 'read'))
            console.log('playing', i, playing)
            expect.soft(playing[0]).toBeGreaterThan(90)
          }
          await read(p, 'close')
        }),
      )
    } finally {
      await B.close()
    }
  } finally {
    await A.app.close()
  }
})
