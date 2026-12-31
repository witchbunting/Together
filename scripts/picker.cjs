// This program only drives a test window and is never included in either package.
const { execFileSync } = require('node:child_process')
const path = require('node:path')
const fx = path.join(process.env.WINDIR, 'Microsoft.NET/Framework64/v4.0.30319')
execFileSync(
  path.join(fx, 'csc.exe'),
  [
    '/nologo',
    '/codepage:65001',
    '/out:' + path.resolve('.sdk/picker.exe'),
    '/r:System.Management.dll',
    ...['UIAutomationClient', 'UIAutomationTypes', 'WindowsBase'].map(
      (x) => '/r:' + path.join(fx, 'WPF', x + '.dll'),
    ),
    path.resolve('tests/Picker.cs'),
  ],
  { stdio: 'inherit' },
)
