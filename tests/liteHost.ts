import { version } from '../package.json'
import { expect, chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdtempSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
export async function start(flags = '') {
  const user = mkdtempSync(join(tmpdir(), 'together-lite-'))
  const exe = resolve('release/Together-' + version + '-x64.exe')
  // Test-only automation port and isolated user profile, absent on normal launches.
  const child = spawn(exe, [], {
    env: {
      ...process.env,
      WEBVIEW2_USER_DATA_FOLDER: user,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=0 ' + flags,
    },
  })
  const stop = () => {
    if (child.exitCode == null) child.kill()
    try {
      rmSync(user, { recursive: true, maxRetries: 5, force: true })
    } catch {}
  }
  try {
    let file = ''
    await expect
      .poll(
        () => {
          file =
            [join(user, 'EBWebView', 'DevToolsActivePort'), join(user, 'DevToolsActivePort')].find((f) =>
              existsSync(f),
            ) ?? ''
          return !!file
        },
        { timeout: 40000 },
      )
      .toBe(true)
    const [port, socket] = readFileSync(file, 'utf8').split(/\r?\n/)
    const browser = await chromium.connectOverCDP('ws://127.0.0.1:' + port + socket)
    const context = browser.contexts()[0]
    await expect
      .poll(() => context.pages().some((p) => p.url().startsWith('https://together.invalid/')), {
        timeout: 30000,
      })
      .toBe(true)
    const page = context.pages().find((p) => p.url().startsWith('https://together.invalid/'))!
    page.on('pageerror', (e) => console.error(e.message))
    await expect(page.locator('h1')).toHaveText('Together', { timeout: 20000 })
    return {
      page,
      pid: child.pid!,
      close: async () => {
        await browser.close().catch(() => {})
        stop()
      },
    }
  } catch (e) {
    console.log('exit', child.exitCode)
    stop()
    throw e
  }
}
