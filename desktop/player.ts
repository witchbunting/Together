import { BrowserWindow } from 'electron'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
export class Player {
  constructor(private host: BrowserWindow) {}
  target = ''
  private source = readFileSync(join(__dirname, '../player/control.js'), 'utf8').trim()
  close() {
    this.target = ''
  }
  async handle(command: string) {
    if (typeof command !== 'string' || command.length > 100) throw Error()
    if (command === 'close') {
      this.close()
      return 'ok'
    }
    const open = /^open:(BV[A-Za-z0-9]{10}):([1-9]\d{0,3}):(\d{1,6})$/.exec(command)
    if (open) {
      this.close()
      this.target =
        'https://player.bilibili.com/player.html?bvid=' +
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
    const frame = this.host.webContents.mainFrame.frames.find((f) => f.url === this.target)
    if (!frame) return 'null'
    const result = await frame.executeJavaScript(this.source + '(' + JSON.stringify(command) + ')', true)
    return JSON.stringify(result)
  }
}
