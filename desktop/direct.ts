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
export class Direct {
  private server?: Server
  private timer?: ReturnType<typeof setTimeout>
  close() {
    clearTimeout(this.timer)
    this.server?.close()
    this.server = undefined
  }
  async request(op: string, data: string, emit: (answer: string) => void) {
    if (typeof data !== 'string' || data.length > 196608 || /[\r\n]/.test(data)) throw Error()
    if (op === 'close') {
      this.close()
      return 'ok'
    }
    if (op === 'listen') {
      if (data.indexOf('.') !== 46) throw Error()
      this.close()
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
    if (!isIP(host) || !request?.startsWith('TG1')) throw Error()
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
