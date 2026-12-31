const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { randomBytes, createHash } = require('node:crypto')
const { version } = require('../package.json')
const debug = process.argv.includes('--test')
const cache = path.resolve('.sdk/android')
const sdk = process.env.ANDROID_SDK_ROOT || process.env.ANDROID_HOME || cache
const java = process.env.JAVA_HOME || path.join(cache, 'jdk-17.0.21.1+2')
const platform = path.join(
  sdk,
  fs.existsSync(path.join(sdk, 'android-35')) ? 'android-35' : 'platforms/android-35',
  'android.jar',
)
const tools = path.join(
  sdk,
  fs.existsSync(path.join(sdk, 'android-15')) ? 'android-15' : 'build-tools/35.0.0',
)
fs.mkdirSync(cache, { recursive: true })
const tmp = fs.mkdtempSync(path.join(cache, 'work-'))
const bin = (name) => path.join(java, 'bin', name + '.exe')
const tool = (name) => path.join(tools, name + '.exe')
const run = (file, ...args) => execFileSync(file, args, { stdio: 'inherit' })
const jar = (name, ...args) => run(bin('java'), '-jar', path.join(tools, 'lib', name + '.jar'), ...args)
const target = debug ? path.join(cache, 'test.apk') : 'release/Together-' + version + '-android.apk'
fs.mkdirSync('release', { recursive: true })
const keys = path.join(cache, 'signing')
fs.mkdirSync(keys, { recursive: true })
const pass = path.join(keys, 'password')
const store = path.join(keys, 'together.p12')
if (!fs.existsSync(store)) {
  fs.writeFileSync(pass, randomBytes(30).toString('hex') + '\n', { flag: 'wx', mode: 0o600 })
  run(
    bin('keytool'),
    '-genkeypair',
    '-keystore',
    store,
    '-storepass:file',
    pass,
    '-alias',
    'together',
    '-keyalg',
    'RSA',
    '-keysize',
    '3072',
    '-validity',
    '10000',
    '-dname',
    'CN=Together',
  )
}
const notices = [
  ...['react', 'react-dom', 'scheduler', 'lucide-react', 'jsqr'].map((d) => [d, 'LICENSE']),
  ['qrcode', 'license'],
].map(([d, f]) => d + '\n' + fs.readFileSync('node_modules/' + d + '/' + f, 'utf8'))
fs.copyFileSync('player/control.js', cache + '/assets/control.js')
fs.writeFileSync(
  cache + '/assets/Notices.txt',
  [fs.readFileSync('LICENSE', 'utf8'), ...notices].join('\n\n'),
)
const classes = tmp + '/classes'
fs.mkdirSync(classes)
const files = fs
  .readdirSync('android')
  .filter((n) => n.endsWith('.java'))
  .map((n) => 'android/' + n)
run(
  bin('javac'),
  '-J-Duser.language=en',
  '-encoding',
  'UTF-8',
  '--release',
  '8',
  '-classpath',
  platform,
  '-d',
  classes,
  ...files,
)
run(bin('jar'), 'cf', tmp + '/app.jar', '-C', classes, '.')
run(
  bin('java'),
  '-cp',
  path.join(tools, 'lib/d8.jar'),
  'com.android.tools.r8.D8',
  '--min-api',
  '29',
  '--lib',
  platform,
  '--output',
  tmp,
  tmp + '/app.jar',
)
run(tool('aapt2'), 'compile', '--dir', 'android/res', '-o', tmp + '/res.zip')
run(
  tool('aapt2'),
  'link',
  '-I',
  platform,
  '--manifest',
  'android/AndroidManifest.xml',
  '-o',
  tmp + '/base.apk',
  ...(debug ? ['--debug-mode'] : []),
  tmp + '/res.zip',
)
run(bin('jar'), 'uf', tmp + '/base.apk', '-C', tmp, 'classes.dex', '-C', cache, 'assets')
run(tool('zipalign'), '-f', '4', tmp + '/base.apk', tmp + '/aligned.apk')
jar(
  'apksigner',
  'sign',
  '--ks',
  store,
  '--ks-pass',
  'file:' + pass,
  '--v4-signing-enabled',
  'false',
  '--out',
  target,
  tmp + '/aligned.apk',
)
jar('apksigner', 'verify', '--verbose', target)
const hash = createHash('sha256').update(fs.readFileSync(target)).digest('hex')
fs.writeFileSync(target + '.sha256', hash + '  ' + path.basename(target) + '\n')
console.log(target, fs.statSync(target).size, hash)
if (path.dirname(tmp) === cache && path.basename(tmp).startsWith('work-'))
  fs.rmSync(tmp, { recursive: true })
