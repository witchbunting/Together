import { createServer, createConnection, isIP, type Socket, type Server } from 'node:net'
const port = 47683
function line(s: Socket, receive: (text: string) => void) {
  const timer = setTimeout(() => s.destroy(), 6000)
  s.once('close', () => clearTimeout(timer))
  let data = ''
  s.setEncoding('ascii')
  s.on('data', (chunk) => {
    data += chunk
    if (data.length > 196608) return s.destroy()
    const end = data.indexOf('\n')
    if (end >= 0) {
      s.removeAllListeners('data')
      receive(data.slice(0, end))
    }
  })
}
const tokenRe = /^TG1[A-Za-z0-9_-]{43}$/
export class Direct {
  private server?: Server
  private timer?: ReturnType<typeof setTimeout>
  private tokens = new Set<string>()
  private pending = new Map<string, { state: string; until: number }>()
  close() {
    clearTimeout(this.timer)
    this.timer = undefined
    const old = this.server
    this.server = undefined
    this.tokens.clear()
    this.pending.clear()
    return new Promise<void>((resolve) => {
      if (!old) return resolve()
      old.close(() => resolve())
      old.unref()
    })
  }
  async request(op: string, data: string, emit: (answer: string) => void) {
    if (typeof data !== 'string' || data.length > 196608 || /[\r\n]/.test(data)) throw Error()
    if (op === 'close') {
      await this.close()
      return 'ok'
    }
    if (op === 'reply') {
      if (data.length < 49 || data[46] !== '.') throw Error()
      const token = data.slice(0, 46)
      const rest = data.slice(47)
      if (!this.tokens.has(token) || (rest !== 'NO' && !rest.startsWith('ANS.'))) throw Error()
      this.pending.set(token, { state: rest, until: Date.now() + 90000 })
      return 'ok'
    }
    if (op === 'standby') {
      const list = data.split(',').filter(Boolean)
      if (list.length < 1 || list.length > 12 || !list.every((t) => tokenRe.test(t))) throw Error()
      await this.close()
      const tokens = new Set(list)
      const server = (this.server = createServer((socket) => {
        socket.on('error', () => socket.destroy())
        line(socket, (msg) => {
          if (this.server !== server) return socket.destroy()
          if (msg.startsWith('REQ.') && msg.length > 51 && msg[50] === '.') {
            const token = msg.slice(4, 50)
            if (!tokens.has(token)) return socket.destroy()
            this.pending.set(token, { state: 'WAIT', until: Date.now() + 90000 })
            socket.end('RING\n')
            emit(msg)
          } else if (msg.startsWith('POLL.') && msg.length === 51) {
            const token = msg.slice(5)
            if (!tokens.has(token)) return socket.destroy()
            const entry = this.pending.get(token)
            if (!entry || entry.until < Date.now()) {
              this.pending.delete(token)
              return socket.end('NONE\n')
            }
            socket.end(entry.state + '\n')
            if (entry.state === 'NO' || entry.state.startsWith('ANS.')) this.pending.delete(token)
          } else socket.destroy()
        })
      }))
      server.maxConnections = 8
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject)
        server.listen({ port, exclusive: true }, resolve)
      })
      if (server === this.server) this.tokens = tokens
      return 'ok'
    }
    if (op === 'listen') {
      if (data.indexOf('.') !== 46) throw Error()
      await this.close()
      const [token, offer] = data.split('.')
      const server = (this.server = createServer((socket) => {
        socket.on('error', () => socket.destroy())
        line(socket, (msg) => {
          if (this.server !== server) return socket.destroy()
          if (msg === token) socket.end(offer + '\n')
          else if (msg.startsWith(token + '.')) {
            socket.end('ok\n')
            emit(msg.slice(47))
          } else socket.destroy()
        })
      }))
      server.maxConnections = 8
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject)
        server.listen({ port, exclusive: true }, resolve)
      })
      if (server === this.server) this.timer = setTimeout(() => this.close(), 600000)
      return 'ok'
    }
    if (op !== 'exchange') throw Error()
    const [host, request] = data.split(' ')
    if (
      !isIP(host) ||
      !(
        request?.startsWith('TG1') ||
        request?.startsWith('REQ.TG1') ||
        request?.startsWith('POLL.TG1')
      )
    )
      throw Error()
    return new Promise<string>((resolve, reject) => {
      const s = createConnection({ port, host }, () => s.write(request + '\n'))
      s.once('error', reject)
      s.once('close', () => reject(Error('closed')))
      line(s, (value) => {
        resolve(value)
        s.destroy()
      })
    })
  }
}
