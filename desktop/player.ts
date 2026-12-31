import { BrowserWindow, session, type WebContents } from 'electron'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const partition = 'persist:together-bilibili'
const login = 'https://passport.bilibili.com/login'
const site = 'https://www.bilibili.com/'
const authKeys = ['SESSDATA', 'DedeUserID', 'DedeUserID__ckMd5', 'bili_jct', 'buvid3'] as const
const cookieValue = /^[\x21-\x3a\x3c-\x7e]{1,512}$/
function parseAuth(raw: string): Record<string, string> {
  const data = JSON.parse(raw)
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('Invalid auth')
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(data)) {
    if (
      !(authKeys as readonly string[]).includes(k) ||
      typeof v !== 'string' ||
      !cookieValue.test(v)
    )
      throw Error('Invalid auth entry')
    out[k] = v
  }
  if (!out.SESSDATA) throw Error('Missing session')
  return out
}
export function samePlayerTarget(actual: string, target: string) {
  if (!actual || !target) return false
  if (actual === target) return true
  try {
    const a = new URL(actual),
      t = new URL(target)
    if (
      t.origin === 'https://www.bilibili.com' &&
      /^\/video\/BV[A-Za-z0-9]{10}\/?$/.test(t.pathname)
    )
      return (
        a.origin === t.origin && a.pathname.replace(/\/$/, '') === t.pathname.replace(/\/$/, '')
      )
  } catch {}
  return false
}
export class Player {
  private readonly profile = session.fromPartition(partition)
  private guest?: WebContents
  private loginWindow?: BrowserWindow
  constructor(private host: BrowserWindow) {
    const wc = host.webContents
    this.profile.setPermissionCheckHandler(() => false)
    this.profile.setPermissionRequestHandler((_wc, _permission, cb) => cb(false))
    this.profile.setDisplayMediaRequestHandler((_request, cb) => cb({}))
    this.profile.on('will-download', (e) => e.preventDefault())
    wc.on('will-attach-webview', (event, prefs, params) => {
      if (
        !this.target ||
        params.src !== this.target ||
        params.partition !== partition ||
        (this.guest && !this.guest.isDestroyed())
      ) {
        event.preventDefault()
        return
      }
      delete prefs.preload
      Object.assign(prefs, {
        nodeIntegration: false,
        nodeIntegrationInSubFrames: false,
        sandbox: true,
        contextIsolation: true,
        webSecurity: true,
        webviewTag: false,
        devTools: false,
        backgroundThrottling: false,
      })
    })
    wc.on('did-attach-webview', (_, guest) => {
      this.guest = guest
      guest.setWindowOpenHandler(() => ({ action: 'deny' }))
      guest.on('will-navigate', (e, url) => {
        if (!samePlayerTarget(url, this.target)) e.preventDefault()
      })
      guest.on('will-redirect', (e, url) => {
        if (!samePlayerTarget(url, this.target)) e.preventDefault()
      })
      guest.on('before-input-event', (_, key) => {
        if (key.type === 'keyDown' && key.key === 'Escape' && !host.isDestroyed())
          wc.send('watch-escape')
      })
      guest.once('destroyed', () => {
        if (this.guest === guest) this.guest = undefined
      })
    })
  }
  private async account() {
    const cookies = await this.profile.cookies.get({ url: site, name: 'SESSDATA' })
    return cookies.length ? 'signed' : 'guest'
  }
  private async exportAuth() {
    const cookies = await this.profile.cookies.get({ url: site })
    const out: Record<string, string> = {}
    for (const c of cookies) {
      if ((authKeys as readonly string[]).includes(c.name) && cookieValue.test(c.value))
        out[c.name] = c.value
    }
    return out.SESSDATA ? JSON.stringify(out) : ''
  }
  private async importAuth(raw: string) {
    const data = parseAuth(raw)
    const expirationDate = Math.floor(Date.now() / 1000) + 180 * 86400
    for (const [name, value] of Object.entries(data)) {
      await this.profile.cookies.set({
        url: site,
        name,
        value,
        domain: '.bilibili.com',
        path: '/',
        secure: true,
        httpOnly: name === 'SESSDATA',
        expirationDate,
      })
    }
    await this.profile.cookies.flushStore()
    return this.account()
  }
  private async signIn() {
    if (this.loginWindow) throw Error('Login in progress')
    const popup = (this.loginWindow = new BrowserWindow({
      title: '哔哩哔哩官方登录',
      parent: this.host,
      modal: true,
      autoHideMenuBar: true,
      width: 940,
      height: 630,
      webPreferences: {
        partition,
        sandbox: true,
        nodeIntegration: false,
        contextIsolation: true,
        devTools: false,
      },
    }))
    popup.removeMenu()
    const wc = popup.webContents
    wc.setWindowOpenHandler(() => ({ action: 'deny' }))
    const guard = (e: Electron.Event & { url: string }) => {
      const u = new URL(e.url)
      if (u.origin !== 'https://passport.bilibili.com' && u.origin !== 'https://www.bilibili.com')
        e.preventDefault()
    }
    wc.on('will-navigate', guard)
    wc.on('will-redirect', guard)
    const changed = (_: Electron.Event, cookie: Electron.Cookie, _cause: unknown, removed: boolean) => {
      if (!removed && cookie.name === 'SESSDATA' && !popup.isDestroyed())
        setTimeout(() => {
          if (!popup.isDestroyed()) popup.close()
        }, 900)
    }
    this.profile.cookies.on('changed', changed)
    return new Promise<string>((resolve, reject) => {
      let failed = false
      popup.once('closed', () => {
        this.loginWindow = undefined
        this.profile.cookies.off('changed', changed)
        if (failed) reject(Error('Login unavailable'))
        else
          void this.profile.cookies
            .flushStore()
            .then(() => this.account())
            .then(resolve, reject)
      })
      wc.on('did-fail-load',(_event,code,_error,_url,main)=>{
        if (main && code!==-3 && !popup.isDestroyed()) {
          failed = true
          popup.close()
        }
      })
      // An early user close cancels navigation and is not a network failure.
      void popup.loadURL(login).catch(()=>{})
    })
  }
  target = ''
  private source = readFileSync(join(__dirname, '../player/control.js'), 'utf8').trim()
  close() {
    if (this.guest && !this.guest.isDestroyed()) this.guest.setAudioMuted(true)
    this.guest = undefined
    this.target = ''
  }
  async handle(command: string) {
    const maxLen = command.startsWith('import-auth:') ? 3072 : 100
    if (typeof command !== 'string' || command.length > maxLen) throw Error()
    if (command === 'account') return this.account()
    if (command === 'export-auth') return this.exportAuth()
    if (command.startsWith('import-auth:')) return this.importAuth(command.slice('import-auth:'.length))
    if (command === 'login') return this.signIn()
    if (command === 'logout') {
      if (this.loginWindow) throw Error()
      await this.profile.clearStorageData({
        storages: ['cookies', 'localstorage', 'indexdb', 'serviceworkers', 'cachestorage'],
      })
      return this.account()
    }
    if (command === 'close') {
      this.close()
      return 'ok'
    }
    const open = /^open:(BV[A-Za-z0-9]{10}):([1-9]\d{0,3}):(\d{1,6})$/.exec(command)
    if (open) {
      this.close()
      const signed = (await this.account()) === 'signed'
      this.target = signed
        ? 'https://www.bilibili.com/video/' + open[1] + '/?p=' + open[2] + '&t=' + open[3]
        : 'https://player.bilibili.com/player.html?bvid=' +
          open[1] +
          '&p=' +
          open[2] +
          '&t=' +
          open[3] +
          '&autoplay=1&muted=0&danmaku=0'
      return this.target
    }
    if (!this.target) return 'closed'
    if (!/^(read|play|pause|sync:[0-9.]+,[0-9.]+,[01])$/.test(command)) throw Error()
    const frame = this.guest
    if (!frame || frame.isDestroyed() || !samePlayerTarget(frame.getURL(), this.target)) return 'null'
    const result = await frame.executeJavaScriptInIsolatedWorld(
      1001,
      [{ code: this.source + '(' + JSON.stringify(command) + ')' }],
      true,
    )
    return JSON.stringify(result)
  }
}
