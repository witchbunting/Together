import { updater } from './update'
import { net, shell } from 'electron'
import { Player } from './player'
import { Direct } from './direct'
import { app, BrowserWindow, session, ipcMain, desktopCapturer, clipboard, dialog } from 'electron'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const html = join(__dirname, '../dist/index.html')
const url = pathToFileURL(html).href
app.commandLine.appendSwitch('disable-background-networking')
app.commandLine.appendSwitch('disable-component-update')
app.commandLine.appendSwitch('disable-sync')
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
app.commandLine.appendSwitch('disable-renderer-backgrounding')
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 940,
    minHeight: 650,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#10151c',
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  })
  win.removeMenu()
  const wc = win.webContents
  const ses = session.defaultSession
  wc.on('will-navigate', (e) => e.preventDefault())
  wc.setWindowOpenHandler(() => ({ action: 'deny' }))
  const allowed = (contents: Electron.WebContents | null, perm: string) =>
    contents === wc &&
    wc.getURL() === url &&
    ['media', 'display-capture', 'local-network', 'local-network-access', 'loopback-network'].includes(
      perm,
    )
  ses.setPermissionCheckHandler((c, p, origin) => origin.startsWith('file:') && allowed(c, p))
  ses.setPermissionRequestHandler((c, p, cb, d) => cb(allowed(c, p) && d.isMainFrame))
  const trusted = (e: Electron.IpcMainInvokeEvent) =>
    e.sender === wc && e.senderFrame === wc.mainFrame && wc.getURL() === url
  const update = updater(app.getVersion(), app.getPath('temp'), net.fetch.bind(net), async (path) => {
    if (win.isDestroyed() || (await shell.openPath(path))) throw Error('Cannot launch setup')
    app.quit()
  })
  ipcMain.handle('update', (e, cmd: string) => {
    if (!trusted(e)) throw Error()
    return update(cmd)
  })
  const player = new Player(win)
  ipcMain.handle('player', (e, cmd: string) => {
    if (!trusted(e)) throw Error()
    return player.handle(cmd)
  })
  wc.on('will-frame-navigate', (e) => {
    if (!e.isMainFrame && e.url !== player.target) e.preventDefault()
  })
  wc.on('before-input-event', (_event, input) => {
    if (player.target && input.type === 'keyDown' && input.key === 'Escape') wc.send('watch-escape')
  })
  ses.on('will-download', (e) => e.preventDefault())
  wc.on('did-start-navigation', (e) => {
    if (e.isMainFrame) player.close()
  })
  win.on('close', () => player.close())
  wc.on('destroyed', () => player.close())
  const direct = new Direct()
  wc.on('did-start-navigation', (e) => {
    if (e.isMainFrame) direct.close()
  })
  wc.on('destroyed', () => direct.close())
  ipcMain.handle('direct', (e, op: string, data: string) => {
    if (!trusted(e)) throw Error()
    return direct.request(op, data, (answer) => {
      if (!wc.isDestroyed() && wc.getURL() === url) wc.send('direct-answer', answer)
    })
  })
  type Kind = 'screen' | 'window'
  const displays = async (kind: Kind) => {
    const list = await desktopCapturer.getSources({
      types: [kind],
      thumbnailSize: { width: 0, height: 0 },
    })
    return list.filter((d) => kind === 'screen' || (d.id !== win.getMediaSourceId() && d.name.trim()))
  }
  let request: { id: string; kind: Kind; until: number } | undefined
  let candidates = new Map<string, Kind>()
  let generation = 0
  ipcMain.handle('displays', async (e, kind: unknown) => {
    if (!trusted(e) || (kind !== 'screen' && kind !== 'window')) return []
    const seq = ++generation
    candidates.clear()
    const list = await displays(kind)
    if (seq !== generation) return []
    candidates = new Map(list.map((d) => [d.id, kind]))
    return list.map(({ id, name }) => ({ id, name }))
  })
  ipcMain.handle('select-display', (e, id: string) => {
    const kind = candidates.get(id)
    if (!trusted(e) || !kind) throw Error('共享选择无效')
    request = { id, kind, until: Date.now() + 5000 }
  })
  ses.setDisplayMediaRequestHandler(async (req, grant) => {
    const pending = request
    request = undefined
    if (
      !pending ||
      pending.until < Date.now() ||
      req.frame !== wc.mainFrame ||
      wc.getURL() !== url ||
      !req.videoRequested
    )
      return grant({})
    const display = (await displays(pending.kind).catch(() => [])).find((d) => d.id === pending.id)
    if (!display) return grant({})
    grant({ video: display, ...(req.audioRequested ? { audio: 'loopback' as const } : {}) })
  })
  ipcMain.handle('save-json', async (e, kind: unknown, value: unknown) => {
    if (
      !trusted(e) ||
      typeof value !== 'string' ||
      value.length > 16 * 1024 * 1024 ||
      (kind !== 'signal' && kind !== 'diagnostics')
    )
      throw Error('数据无效')
    const choice = await dialog.showSaveDialog(win, {
      defaultPath: 'Together-' + Date.now() + '.' + kind + '.json',
      filters: [{ name: 'JSON', extensions: ['json'] }],
    })
    if (choice.canceled || !choice.filePath) return false
    if (!choice.filePath.toLowerCase().endsWith('.json')) throw Error('仅支持 JSON')
    await writeFile(choice.filePath, value, 'utf8')
    return true
  })
  ipcMain.handle('copy', (e, value: unknown) => {
    if (!trusted(e) || typeof value !== 'string' || value.length > 131072) throw Error('无法复制')
    clipboard.writeText(value)
  })
  win.once('ready-to-show', () => win.show())
  await win.loadFile(html)
})
app.on('window-all-closed', () => app.quit())
