import { test, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
test('Android official player readiness', async () => {
  test.skip(!process.env.TEST_ANDROID || !process.env.TEST_BILI)
  const adb = (...args: string[]) =>
    execFileSync('.sdk/android/platform-tools/adb.exe', ['-s', 'emulator-5584', ...args], {
      windowsHide: true,
      encoding: 'utf8',
    }).trim()
  const pid = adb('shell', 'pidof', 'app.together.call')
  const port = adb('forward', 'tcp:0', 'localabstract:webview_devtools_remote_' + pid)
  const pages = async () =>
    (await (await fetch('http://127.0.0.1:' + port + '/json')).json()) as {
      webSocketDebuggerUrl: string
      url: string
    }[]
  async function evaluate(url: string, expression: string) {
    const ws = new WebSocket(url)
    try {
      await new Promise((r, j) => {
        ws.onopen = r
        ws.onerror = j
      })
      return await new Promise((r, j) => {
        ws.onmessage = (ev) => {
          const v = JSON.parse(ev.data)
          if (v.id === 1) r(v.result?.result?.value)
        }
        ws.onerror = j
        ws.send(
          JSON.stringify({
            id: 1,
            method: 'Runtime.evaluate',
            params: { expression, returnByValue: true, awaitPromise: true },
          }),
        )
      })
    } finally {
      ws.close()
    }
  }
  const app = (await pages()).find(
    (p) => p.url === 'https://together.invalid/index.html',
  )!.webSocketDebuggerUrl
  const cmd = (c: string) => evaluate(app, 'window.together.player(' + JSON.stringify(c) + ')')
  try {
    console.log(await cmd('open:BV1CAxaeHEeH:7:85'))
    await cmd('rect:5,180,700,420')
    for (let n = 0; n < 8; n++) {
      await new Promise((r) => setTimeout(r, 2600))
      const target = (await pages()).find((p) => p.webSocketDebuggerUrl !== app)
      console.log('read', await cmd('read'))
      if (target)
        console.log(
          await evaluate(
            target.webSocketDebuggerUrl,
            '[location.hostname,document.title,document.body?.innerText.slice(-190),document.querySelectorAll("video").length,document.querySelector("video")?.error?.code,performance.getEntriesByType("resource").map(r=>new URL(r.name).hostname).slice(0,15),document.readyState,Array.from(document.scripts).map(s=>s.src?new URL(s.src).hostname:"inline").slice(-5), document.createElement("video").canPlayType("video/mp4")]',
          ),
        )
    }
    expect(await cmd('read')).toMatch(/^\[/)
  } finally {
    await cmd('close')
    adb('forward', '--remove', 'tcp:' + port)
  }
})
