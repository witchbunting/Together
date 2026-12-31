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
    if(process.env.TEST_BILI_LOGIN){
      expect(await cmd('account')).toBe('guest')
      const result=cmd('login')
      try{
        await expect.poll(async()=>{
          const entry=(await pages()).find(p=>p.url.startsWith('https://passport.bilibili.com/'))
          if(!entry)return false
          return await evaluate(entry.webSocketDebuggerUrl,"document.body?.innerText.includes('登录')&&typeof window.Phone==='undefined'&&typeof window.together==='undefined'")
        },{timeout:23000}).toBe(true)
        console.log('Official login UI loaded without phone bridge')
      }finally{
        adb('shell','input','keyevent','KEYCODE_BACK')
        console.log('Login cancelled',await result)
      }
      expect(await cmd('logout')).toBe('guest')
    }
    console.log(await cmd('open:BV1CAxaeHEeH:7:85'))
    await cmd('rect:5,180,700,420')
    for (let n = 0; n < 8; n++) {
      await new Promise((r) => setTimeout(r, 2600))
      const raw=await cmd('read')
      if(typeof raw==='string'&&raw.startsWith('[')){
        const state=JSON.parse(raw)
        console.log('decoded',state[5],state[6])
        if(state[6]>0)break
      }
    }
    expect(await cmd('read')).toMatch(/^\[/)
  } finally {
    await cmd('close')
    adb('forward', '--remove', 'tcp:' + port)
  }
})
