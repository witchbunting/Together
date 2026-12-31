const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const { version } = require('../package.json')
const sha = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const zip = '.sdk/webview.zip'
fs.mkdirSync('.sdk', { recursive: true })
fs.mkdirSync('release', { recursive: true })
if (!fs.existsSync(zip))
  execFileSync('curl.exe', [
    '-fsSL',
    'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4191.47/microsoft.web.webview2.1.0.4191.47.nupkg',
    '-o',
    zip,
  ])
if (sha(zip) !== 'f492bbf547d0da329553b6727435b677579b1e9f91cc9e4a1ad029366d5f23d0')
  throw Error('WebView2 SDK checksum mismatch')
execFileSync('tar.exe', [
  '-xf',
  zip,
  '-C',
  '.sdk',
  'build/native/x64/WebView2Loader.dll',
  'lib/net462',
  'NOTICE.txt',
  'LICENSE.txt',
])
const exe = 'release/Together-' + version + '-x64.exe'
const notices = [
  'LICENSE',
  '.sdk/LICENSE.txt',
  '.sdk/NOTICE.txt',
  ...['react', 'react-dom', 'scheduler', 'lucide-react', 'jsqr'].map(
    (d) => 'node_modules/' + d + '/LICENSE',
  ),
  'node_modules/qrcode/license',
]
fs.writeFileSync(
  '.sdk/Notices.txt',
  notices.map((n) => n + '\n' + fs.readFileSync(n, 'utf8')).join('\n\n'),
)
const args = [
  '/nologo',
  '/target:winexe',
  '/platform:x64',
  '/optimize+',
  '/codepage:65001',
  '/win32manifest:windows/app.manifest',
  '/out:' + exe,
  '/r:System.Web.Extensions.dll',
  '/resource:.sdk/build/native/x64/WebView2Loader.dll,WebView2Loader.dll',
  '/resource:.sdk/Notices.txt,Notices.txt',
  '/resource:player/control.js,control.js',
]
for (const type of ['Core', 'WinForms']) {
  const name = 'Microsoft.Web.WebView2.' + type + '.dll'
  const dll = '.sdk/lib/net462/' + name
  args.push('/r:' + dll, '/resource:' + dll + ',' + name)
}
for (const name of ['index.html', ...fs.readdirSync('dist/assets').map((f) => 'assets/' + f)])
  args.push('/resource:dist/' + name + ',ui/' + name)
if (fs.existsSync('windows/Together.ico')) args.push('/win32icon:windows/Together.ico')
args.push(
  path.resolve('windows/Together.cs'),
  path.resolve('windows/Direct.cs'),
  path.resolve('windows/Update.cs'),
  path.resolve('windows/BiliAccount.cs'),
)
execFileSync(path.join(process.env.WINDIR, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'), args, {
  stdio: 'inherit',
})
fs.writeFileSync(exe + '.sha256', sha(exe) + '  ' + path.basename(exe) + '\n')
console.log(exe, fs.statSync(exe).size, sha(exe))
