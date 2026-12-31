const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const { version } = require('../package.json')

function compiler() {
  const cache = path.join(process.env.LOCALAPPDATA, 'electron-builder', 'Cache')
  const options = [
    process.env.MAKENSIS,
    ...['ProgramFiles(x86)', 'ProgramFiles'].map((k) =>
      path.join(process.env[k] || '', 'NSIS', 'makensis.exe'),
    ),
  ]
  if (fs.existsSync(cache))
    for (const name of fs.readdirSync(cache).filter((s) => s.startsWith('nsis-3.'))) {
      const folder = path.join(cache, name)
      if (fs.statSync(folder).isDirectory())
        for (const dir of fs.readdirSync(folder)) options.push(path.join(folder, dir, 'makensis.exe'))
    }
  const found = options.find((f) => f && fs.existsSync(f))
  if (!found) throw Error('请安装 NSIS 3 或设置 MAKENSIS 为 makensis.exe 的完整路径。')
  return found
}
module.exports = function setup(base) {
  const target = path.resolve('release', 'Together-' + version + '-Setup-x64.exe')
  const list = path.join(path.dirname(base), 'uninstall-files.nsh')
  const lines = []
  function scan(relative) {
    for (const file of fs.readdirSync(path.join(base, relative), { withFileTypes: true })) {
      const name = path.join(relative, file.name)
      if (file.isDirectory()) scan(name)
      lines.push(
        (file.isDirectory() ? 'RMDir' : 'Delete') + ' "$INSTDIR\\' + name.replaceAll('$', '$$$$') + '"',
      )
    }
  }
  scan('')
  fs.writeFileSync(list, '\ufeff' + lines.join('\r\n'))
  execFileSync(
    compiler(),
    [
      '/V2',
      '/INPUTCHARSET',
      'UTF8',
      '/DVERSION=' + version,
      '/DSOURCE=' + base,
      '/DOUTPUT=' + target,
      '/DLIST=' + list,
      path.resolve('windows/setup.nsi'),
    ],
    { stdio: 'inherit' },
  )
  const sha = createHash('sha256').update(fs.readFileSync(target)).digest('hex')
  fs.writeFileSync(target + '.sha256', sha + '  ' + path.basename(target) + '\n')
  console.log(target, sha)
}
