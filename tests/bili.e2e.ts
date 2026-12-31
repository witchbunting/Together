import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { launch } from './launch'
import { start } from './liteHost'

test('Bilibili auth export/import validation, persistence, official sign-in and logout', async () => {
  test.setTimeout(150000)
  const A = await launch()
  try {
    const B = await start()
    try {
      const sampleAuth = JSON.stringify({
        SESSDATA: 'test_sess_12345%2C67890',
        DedeUserID: '123456',
        bili_jct: 'csrf_token_abc',
      })
      for (const [i, page] of [A.page, B.page].entries()) {
        const player = (cmd: string) => page.evaluate((cmd) => window.together.player(cmd), cmd)
        // Validation: reject malformed/disallowed keys
        await expect(player('import-auth:{"evil":"1"}')).rejects.toThrow()
        await expect(player('import-auth:{"SESSDATA":"bad; HttpOnly"}')).rejects.toThrow()
        expect(await player('logout')).toBe('guest')
        expect(await player('account')).toBe('guest')
        expect(await player('export-auth')).toBe('')

        // Import & verify persistence across host query and reload
        expect(await player('import-auth:' + sampleAuth)).toBe('signed')
        expect(await player('account')).toBe('signed')
        const exported = JSON.parse(await player('export-auth'))
        expect(exported.SESSDATA).toBe('test_sess_12345%2C67890')
        expect(exported.DedeUserID).toBe('123456')
        expect(exported.bili_jct).toBe('csrf_token_abc')

        // Signed open routes to high-quality www.bilibili.com/video/
        if (i === 0) {
          const url = await player('open:BV1CAxaeHEeH:1:0')
          expect(url).toBe('https://www.bilibili.com/video/BV1CAxaeHEeH/?p=1&t=0')
          await player('close')
        }

        // Reload renderer and confirm cookie persistence
        await page.reload()
        await page.waitForSelector('h1')
        expect(await player('account')).toBe('signed')

        // Logout clears cookies
        expect(await player('logout')).toBe('guest')
        expect(await player('account')).toBe('guest')
        expect(await player('export-auth')).toBe('')

        if (process.env.TEST_BILI) {
          await page.getByRole('button', { name: 'B 站账号' }).click()
          const dialog = page.getByRole('dialog', { name: 'B 站登录与画质' })
          await expect(dialog).toContainText('未登录', { timeout: 25000 })
          await dialog.getByRole('button', { name: '登录 B 站' }).click()
          const find = () =>
            page
              .context()
              .pages()
              .find((p) => p.url().startsWith('https://passport.bilibili.com/'))
          await expect.poll(() => !!find(), { timeout: 25000 }).toBe(true)
          const login = find()!
          await expect
            .poll(
              () =>
                login.evaluate(
                  () =>
                    !!document.querySelector('[class*=qrcode]') &&
                    document.body.innerText.includes('登录'),
                ),
              { timeout: 20000 },
            )
            .toBe(true)
          expect(
            await login.evaluate(() => [
              typeof (window as any).require,
              typeof window.together,
              typeof window.Phone,
            ]),
          ).toEqual(['undefined', 'undefined', 'undefined'])
          if (i === 0) {
            await A.app.evaluate(({ BrowserWindow, session }) => {
              const login = BrowserWindow.getAllWindows().find((x) =>
                x.webContents.getURL().startsWith('https://passport.bilibili.com/'),
              )!
              if (login.webContents.session !== session.fromPartition('persist:together-bilibili'))
                throw Error('account profile')
              login.close()
            })
          } else {
            execFileSync(
              'powershell.exe',
              [
                '-NoProfile',
                '-Command',
                `
       Add-Type -AssemblyName UIAutomationClient
       $condition=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty,[int]${B.pid})
       $wins=[System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children,$condition)
       foreach($win in $wins){
         if($win.Current.Name -like '*passport.bilibili.com*'){
           $win.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close()
           exit 0
         }
         foreach($sub in $win.FindAll([System.Windows.Automation.TreeScope]::Children,$condition)){
           if($sub.Current.Name -like '*passport.bilibili.com*'){
             $sub.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close()
             exit 0
           }
         }
       }
       exit 2`,
              ],
              { windowsHide: true },
            )
          }
          await expect(dialog).toContainText('未完成登录', { timeout: 20000 })
          await dialog.getByRole('button', { name: '返回' }).click()
          expect(await player('logout')).toBe('guest')
          expect(await player('account')).toBe('guest')
        }
      }
    } finally {
      await B.close()
    }
  } finally {
    await A.app.close()
  }
})
