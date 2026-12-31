import { createHash } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const repo = 'witchbunting/Together'
const triplet = /^v(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})$/
interface Release {
  tag_name: string
  draft: boolean
  prerelease: boolean
  assets: { name: string; digest: string; size: number }[]
}
export function selectRelease(data: Release, current: string) {
  if (data.draft !== false || data.prerelease !== false || !triplet.test(data.tag_name))
    throw Error('Invalid release')
  const version = data.tag_name.slice(1)
  const old = current.split('.').map(Number)
  const value = version.split('.').map(Number)
  const diff = value.findIndex((v, i) => v !== old[i])
  if (diff === -1 || value[diff] < old[diff]) return
  const name = 'Together-' + version + '-Setup-x64.exe'
  const asset = data.assets.find((a) => a.name === name)
  if (
    !asset ||
    !/^sha256:[0-9a-f]{64}$/.test(asset.digest) ||
    !Number.isSafeInteger(asset.size) ||
    asset.size < 1 ||
    asset.size > 400 * 1024 * 1024
  )
    throw Error('Invalid asset')
  return {
    version,
    name,
    hash: asset.digest.slice(7),
    size: asset.size,
    url: 'https://github.com/' + repo + '/releases/download/v' + version + '/' + name,
  }
}
export function updater(
  current: string,
  temp: string,
  get: (input: string, init: RequestInit) => Promise<Response>,
  launch: (path: string) => Promise<void>,
) {
  let selected: ReturnType<typeof selectRelease>
  let busy = false
  return async (command: string) => {
    if (busy) throw Error('Busy')
    busy = true
    try {
      if (command === 'check') {
        selected = undefined
        const res = await get('https://github.com/' + repo + '/releases/latest/download/update.json', {
          credentials: 'omit',
          cache: 'no-store',
          signal: AbortSignal.timeout(15000),
        })
        if (!res.ok) throw Error('GitHub unavailable')
        selected = selectRelease(await res.json(), current)
        return selected?.version ?? 'current'
      }
      const target = selected
      if (!target || command !== 'install:' + target.version) throw Error('Check again')
      const dir = await mkdtemp(join(temp, 'Together-'))
      try {
        const path = join(dir, target.name)
        const response = await get(target.url, {
          credentials: 'omit',
          signal: AbortSignal.timeout(600000),
        })
        if (!response.ok || !response.body) throw Error('Download failed')
        const hash = createHash('sha256')
        let size = 0
        await pipeline(
          Readable.fromWeb(response.body as import('node:stream/web').ReadableStream),
          new Transform({
            transform(chunk, _, next) {
              size += chunk.length
              if (size > target.size) return next(Error('Oversized asset'))
              hash.update(chunk)
              next(null, chunk)
            },
          }),
          createWriteStream(path, { flags: 'wx' }),
        )
        if (size !== target.size || hash.digest('hex') !== target.hash)
          throw Error('Integrity check failed')
        await launch(path)
        return 'started'
      } catch (error) {
        await rm(dir, { recursive: true, force: true })
        throw error
      }
    } finally {
      busy = false
    }
  }
}
