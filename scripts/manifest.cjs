const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { version } = require('../package.json')
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Expected a stable version')
const assets = ['Setup-x64.exe', 'x64.exe', 'android.apk', 'win-x64.zip'].map((suffix) => {
  const name = 'Together-' + version + '-' + suffix
  const file = path.join('release', name)
  const size = fs.statSync(file).size
  const hash = createHash('sha256').update(fs.readFileSync(file)).digest('hex')
  if (fs.readFileSync(file + '.sha256', 'utf8').trim() !== hash + '  ' + name)
    throw Error('Hash mismatch ' + name)
  return { name, size, digest: 'sha256:' + hash }
})
const folder = path.join('release', version)
fs.mkdirSync(folder, { recursive: true })
fs.writeFileSync(
  path.join(folder, 'update.json'),
  JSON.stringify({ tag_name: 'v' + version, draft: false, prerelease: false, assets }, null, 2) + '\n',
)
fs.writeFileSync(
  path.join(folder, 'SHA256SUMS.txt'),
  assets.map((a) => a.digest.slice(7) + '  ' + a.name + '\n').join(''),
)
console.log('Generated update.json and SHA256SUMS.txt in ' + folder)
