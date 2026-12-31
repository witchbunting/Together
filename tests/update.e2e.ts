import { expect, test } from '@playwright/test'
import { launch } from './launch'
import { start } from './liteHost'
import { mkdirSync } from 'node:fs'
import { version } from '../package.json'
test('manual update on Windows hosts', async () => {
  const A = await launch()
  try {
    const B = await start()
    try {
      for (const [index, p] of [A.page, B.page].entries()) {
        const button = p.getByRole('button', { name: '检查更新' })
        await expect(button).toBeVisible()
        if (!index) {
          mkdirSync('docs', { recursive: true })
          await p.screenshot({ path: 'evidence/v054/home.png' })
        }
        await expect(p.getByRole('dialog')).toHaveCount(0)
        expect(
          await p.evaluate(() =>
            window.together.update('install:9.9.9').then(
              () => true,
              () => false,
            ),
          ),
        ).toBe(false)
        if (!process.env.TEST_RELEASE) continue
        await button.click()
        const dialog = p.getByRole('dialog', { name: '软件更新' })
        await expect(dialog).toContainText('v' + version)
        await expect(dialog).not.toContainText('正在查询', { timeout: 35000 })
        console.log(index, await dialog.innerText())
        await p.screenshot({ path: 'evidence/v054/update-' + index + '.png' })
        await expect(dialog).toContainText(
          process.env.TEST_RELEASE === 'live' ? '最新稳定版' : '无法获取',
        )
        await dialog.getByText('关闭').click()
        await expect(dialog).toBeHidden()
      }
    } finally {
      await B.close()
    }
  } finally {
    await A.app.close()
  }
})
