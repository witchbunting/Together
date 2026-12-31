import { afterEach, expect, it, vi } from 'vitest'
import { parseVideo, validateAuthJson, Watch } from '../../src/watch'
import type { Call } from '../../src/call'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('shares BV, part and time without URL tracking data', () => {
  expect(parseVideo('https://www.bilibili.com/video/BV1CAxaeHEeH/?p=7&t=85.1&token=secret')).toBe(
    'BV1CAxaeHEeH:7:85',
  )
  expect(parseVideo('BV1CAxaeHEeH')).toBe('BV1CAxaeHEeH:1:0')
})

it('refuses arbitrary navigation and invalid parts', () => {
  for (const bad of [
    'https://evil.test/video/BV1CAxaeHEeH',
    'https://www.bilibili.com/video/BV1CAxaeHEeH?p=0',
    'javascript:alert(1)',
    'https://www.bilibili.com@foo.org/video/BV1CAxaeHEeH',
    'https://b23.tv/xyz',
  ])
    expect(() => parseVideo(bad)).toThrow()
})

it('validates Bilibili cookie JSON strictly', () => {
  const valid = validateAuthJson(JSON.stringify({ SESSDATA: 'abc%2C123', DedeUserID: '42', bili_jct: 'xyz' }))
  expect(valid).toBeTruthy()
  expect(validateAuthJson(JSON.stringify({ DedeUserID: '42' }))).toBeNull()
  expect(validateAuthJson(JSON.stringify({ SESSDATA: 'ok', evil: '1' }))).toBeNull()
  expect(validateAuthJson(JSON.stringify({ SESSDATA: 'bad; HttpOnly' }))).toBeNull()
  expect(validateAuthJson(JSON.stringify({ SESSDATA: 123 }))).toBeNull()
  expect(validateAuthJson('not json')).toBeNull()
})

it('syncs Bilibili login from signed peer to guest peer and respects logout/non-overwrite', async () => {
  const sentA: string[] = []
  const sentB: string[] = []
  const auth = JSON.stringify({ SESSDATA: 'token123', DedeUserID: '99' })
  let accA: 'signed' | 'guest' = 'signed'
  let accB: 'signed' | 'guest' = 'guest'
  let importedB = ''
  const makeCall = (sent: string[]) =>
    ({
      peerReady: true,
      role: 'offer',
      media: { owner: '', requesting: false },
      send: (m: string) => sent.push(m),
      update: () => {},
      fail: () => {},
    }) as unknown as Call

  vi.stubGlobal('window', {
    together: {
      systemPicker: false,
      player: async (cmd: string) => {
        if (cmd === 'account') return accA
        if (cmd === 'export-auth') return auth
        return 'ok'
      },
    },
  })
  const watchA = new Watch(makeCall(sentA))
  watchA.shareAccount = true
  await watchA.onPeerReady()
  expect(sentA).toEqual(['bili:state:signed'])

  vi.stubGlobal('window', {
    together: {
      systemPicker: false,
      player: async (cmd: string) => {
        if (cmd === 'account') return accB
        if (cmd.startsWith('import-auth:')) {
          importedB = cmd.slice('import-auth:'.length)
          accB = 'signed'
          return 'signed'
        }
        return 'ok'
      },
    },
  })
  const watchB = new Watch(makeCall(sentB))
  await watchB.receiveAuth('bili:state:signed')
  expect(watchB.peerAccount).toBe('signed')

  // A hears B is guest -> pushes auth
  vi.stubGlobal('window', {
    together: {
      systemPicker: false,
      player: async (cmd: string) => (cmd === 'export-auth' ? auth : accA),
    },
  })
  await watchA.receiveAuth('bili:state:guest')
  await Promise.resolve()
  await Promise.resolve()
  expect(sentA).toContain('bili:auth:' + auth)

  // B receives auth while guest -> imports and marks synced
  vi.stubGlobal('window', {
    together: {
      systemPicker: false,
      player: async (cmd: string) => {
        if (cmd === 'account') return accB
        if (cmd.startsWith('import-auth:')) {
          importedB = cmd.slice('import-auth:'.length)
          accB = 'signed'
          return 'signed'
        }
        return 'ok'
      },
    },
  })
  await watchB.receiveAuth('bili:auth:' + auth)
  expect(importedB).toBe(auth)
  expect(watchB.localAccount).toBe('signed')
  expect(watchB.syncedFromPeer).toBe(true)
  expect(sentB).toContain('bili:state:signed')

  // After B logs out, auto-pushed auth is ignored until manual request
  accB = 'guest'
  importedB = ''
  watchB.onLocalAccountChange('guest', true)
  await watchB.receiveAuth('bili:auth:' + auth)
  expect(importedB).toBe('')
  watchB.requestPeerAuth()
  expect(sentB).toContain('bili:need')
  await watchB.receiveAuth('bili:auth:' + auth)
  expect(importedB).toBe(auth)

  // Already-signed peer does not get overwritten
  importedB = ''
  await watchB.receiveAuth('bili:auth:' + JSON.stringify({ SESSDATA: 'other' }))
  expect(importedB).toBe('')
})
