import { test, expect } from '@playwright/test'
import { launch } from './launch'
test('start twice with isolated renderer', async () => {
  for (let i = 0; i < 2; i++) {
    const { app, page } = await launch()
    try {
      expect(
        await page.evaluate(() => [
          typeof window.require,
          typeof (window as any).together.copy,
          window.isSecureContext,
        ]),
      ).toEqual(['undefined', 'function', true])
    } finally {
      await app.close()
    }
  }
})
