import { _electron as electron, expect } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
export async function launch(fake: boolean | number = false) {
  const profile = mkdtempSync(join(tmpdir(), 'together-e2e-'))
  const executablePath = process.env.TOGETHER_EXE
  const app = await electron.launch({
    executablePath,
    args: [
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      ...(process.env.VIDEO_LOG
        ? ['--enable-logging=stderr', '--vmodule=*video_capture*=3,*media_devices*=2,*media_stream*=2']
        : []),
      '--user-data-dir=' + profile,
      ...(fake
        ? [
            '--use-fake-device-for-media-stream' +
              (typeof fake === 'number' ? '=device-count=' + fake : ''),
            '--disable-gpu',
          ]
        : []),
      ...(executablePath ? [] : ['.']),
    ],
  })
  app.process().stderr?.on('data', (d) => {
    if (process.env.VIDEO_LOG)
      for (const s of String(d).split('\n'))
        if (/camera|capture|device|video|fatal/i.test(s) && !/address|candidate|origin/i.test(s))
          console.log(s.slice(0, 300))
  })
  app.on('console', (msg) => {
    if (msg.text().startsWith('child:')) console.log(msg.text())
  })
  await app.evaluate(({ app }) => {
    app.on('child-process-gone', (_, d) => console.log('child:', d.name, d.reason, d.exitCode))
  })
  app.once('close', () => {
    try {
      rmSync(profile, { force: true, recursive: true, maxRetries: 3 })
    } catch {
      console.warn('临时配置仍被系统占用')
    }
  })
  const page = await app.firstWindow()
  page.on('pageerror', (e) => console.error(e.message))
  try {
    await expect(page.locator('h1')).toHaveText('Together', { timeout: 15000 })
  } catch (e) {
    await app.close()
    throw e
  }
  return { page, app }
}
