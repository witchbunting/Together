// Portable Windows distribution, using the exact runtime installed from the lockfile.
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const manifest = require('../package.json')

if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Windows x64 required')
const release = path.resolve('release')
fs.mkdirSync(release, { recursive: true })
const stage = fs.mkdtempSync(path.join(release, 'stage-'))
const name = 'Together'
const base = path.join(stage, name)
const app = path.join(base, 'resources', 'app')
const runtime = path.dirname(require('electron'))
const zip = path.join(release, 'Together-' + manifest.version + '-win-x64.zip')
fs.cpSync(runtime, base, { recursive: true, filter: (src) => path.basename(src) !== 'default_app.asar' })
fs.renameSync(path.join(base, 'electron.exe'), path.join(base, 'Together.exe'))
fs.mkdirSync(app, { recursive: true })
fs.cpSync('dist', path.join(app, 'dist'), { recursive: true })
fs.mkdirSync(path.join(app, 'out'))
for (const file of ['preload.js', 'main.js', 'direct.js', 'player.js', 'update.js'])
  fs.copyFileSync(path.join('out', file), path.join(app, 'out', file))
fs.mkdirSync(path.join(app, 'player'))
fs.copyFileSync('player/control.js', path.join(app, 'player/control.js'))
const { version, main, productName } = manifest
fs.writeFileSync(
  path.join(app, 'package.json'),
  JSON.stringify({ name: manifest.name, productName, version, main, private: true }),
)
const notices = [
  ...['react', 'react-dom', 'scheduler', 'lucide-react', 'jsqr'].map((d) => [d, 'LICENSE']),
  ['qrcode', 'license'],
].map(([d, f]) => d + '\n' + fs.readFileSync(path.join('node_modules', d, f), 'utf8'))
fs.writeFileSync(path.join(base, 'THIRD-PARTY-NOTICES.txt'), notices.join('\n\n'))
fs.copyFileSync('LICENSE', path.join(base, 'LICENSE-Together.txt'))
fs.copyFileSync('windows/Together.ico', path.join(base, 'Together.ico'))
fs.copyFileSync('使用说明.txt', path.join(base, 'README-zh.txt'))
execFileSync('tar.exe', ['-a', '-cf', zip, '-C', stage, name], { stdio: 'inherit' })
const sha = createHash('sha256').update(fs.readFileSync(zip)).digest('hex')
fs.writeFileSync(zip + '.sha256', sha + '  ' + path.basename(zip) + '\n')
console.log(zip, sha)
require('./setup.cjs')(base)
// Only the private staging folder created in this invocation is disposable.
if (path.dirname(stage) === release && path.basename(stage).startsWith('stage-'))
  fs.rmSync(stage, { recursive: true })
