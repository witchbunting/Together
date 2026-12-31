import { test, expect } from '@playwright/test'
import { launch } from './launch'
import { link, click } from './link'
import { observe } from './probe'
import { measureTiming } from './timingProbe'

// By default A captures its controlled test page and Windows loopback. Set TOGETHER_TIMING=desktop
// to capture the unmodified whole-screen path with the marker visible on B's primary monitor.
// Only relative event times are retained. No screenshot or audio recording is written.
test('measure marker timing with Windows loopback', async () => {
  test.skip(!process.env.TOGETHER_TIMING, 'opt in')
  const A = await launch(),
    B = await launch(),
    a = A.page,
    b = B.page
  try {
    await observe(a)
    await observe(b)
    await link(a, b)
    await b.getByTestId('remote-sound').evaluate((v: HTMLVideoElement) => (v.volume = 0.001))
    const desktop = process.env.TOGETHER_TIMING === 'desktop'
    if (!desktop) {
      await A.app.evaluate(({ session, BrowserWindow }) => {
        // Test instrumentation only. The distributed application uses an explicit display picker.
        const page = BrowserWindow.getAllWindows()[0].webContents
        session.defaultSession.setDisplayMediaRequestHandler((req, cb) => {
          if (req.frame !== page.mainFrame) return cb({})
          cb({ video: page.mainFrame, audio: 'loopback' })
        })
      })
    }
    await click(a, '共享屏幕')
    await a.getByTestId('screen-0').click()
    await expect(a.getByRole('button', { name: '关闭系统声音' })).toBeEnabled()
    if (desktop)
      await B.app.evaluate(({ BrowserWindow }) => {
        const w = BrowserWindow.getAllWindows()[0]
        w.center()
        w.setAlwaysOnTop(true)
        w.focus()
      })
    await measureTiming(
      a,
      b,
      desktop,
      desktop ? 'evidence/v020/timing-desktop.json' : 'evidence/v020/timing-page.json',
    )
  } finally {
    await Promise.all([A.app.close(), B.app.close()])
  }
})
