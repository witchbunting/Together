import { expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { selectRelease, updater } from '../../desktop/update'
const data = {
  tag_name: 'v0.10.0',
  draft: false,
  prerelease: false,
  assets: [
    {
      name: 'Together-0.10.0-Setup-x64.exe',
      size: 4,
      digest: 'sha256:' + createHash('sha256').update('test').digest('hex'),
      browser_download_url: 'https://example.org/untrusted',
    },
  ],
}
it('uses numeric stable tags, the expected platform and a fixed upstream', () => {
  expect(selectRelease(data, '0.9.9')?.url).toBe(
    'https://github.com/witchbunting/Together/releases/download/v0.10.0/Together-0.10.0-Setup-x64.exe',
  )
  for (const current of ['0.10.0', '0.10.1', '1.0.0'])
    expect(selectRelease(data, current)).toBeUndefined()
  for (const patch of [
    { prerelease: true },
    { draft: true },
    { tag_name: 'v0.10.0-rc' },
    { assets: [] },
    { assets: [{ ...data.assets[0], digest: '' }] },
  ])
    expect(() => selectRelease({ ...data, ...patch }, '0.5.0')).toThrow()
})
it('requires confirmation and rejects wrong hashes and truncated or oversized downloads', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'together-update-test-'))
  let started = '',
    payload = ''
  const run = updater(
    '0.5.0',
    dir,
    async (url) =>
      url.endsWith('/releases/latest/download/update.json')
        ? Response.json(data)
        : new Response(payload),
    async (path) => {
      started = await readFile(path, 'utf8')
    },
  )
  try {
    await expect(run('install:0.10.0')).rejects.toThrow()
    expect(await run('check')).toBe('0.10.0')
    await expect(run('install:1.0.0')).rejects.toThrow()
    for (payload of ['fail', 'tes', 'test!']) await expect(run('install:0.10.0')).rejects.toThrow()
    expect(started).toBe('')
    payload = 'test'
    expect(await run('install:0.10.0')).toBe('started')
    expect(started).toBe('test')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
