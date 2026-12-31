import { expect, it } from 'vitest'
import { readLink, box, validPeer } from '../../src/direct'
import { cameraTrack } from '../../src/camera'
import { vi } from 'vitest'
it('validates the lifetime and limits the addresses in the link', () => {
  const key = 'A'.repeat(43)
  const prefix = 'together://1/' + Date.now() + '/' + key + '/'
  expect(readLink(prefix + '192.168.1.9,2409::1').hosts).toHaveLength(2)
  for (const host of [
    'localhost',
    '127.0.0.1',
    '::1',
    '0.0.0.0',
    'fe80::2',
    '999.999.999.999',
    '192.168.0.4:22',
  ])
    expect(() => readLink(prefix + host)).toThrow()
  expect(() => readLink('together://1/1000000000000/' + key + '/10.1.2.3')).toThrow(/过期/)
})
it('binds messages to invitation and direction', async () => {
  const key = 'A'.repeat(43)
  const a = await box(key, 'one'),
    b = await box(key, 'two')
  const offer = await a.seal('sample', 'offer')
  expect(await a.open(offer, 'offer')).toBe('sample')
  await expect(b.open(offer, 'offer')).rejects.toThrow()
  await expect(a.open(offer, 'answer')).rejects.toThrow()
})
it('tries the same camera with plain constraints on unsupported capture settings, never retries denial', async () => {
  const track = { readyState: 'live' }
  const getUserMedia = vi
    .fn()
    .mockRejectedValueOnce(new DOMException('format', 'OverconstrainedError'))
    .mockResolvedValueOnce({ getVideoTracks: () => [track] })
    .mockRejectedValueOnce(new DOMException('deny', 'NotAllowedError'))
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  try {
    expect(await cameraTrack('chosen')).toBe(track)
    expect(getUserMedia.mock.calls[1][0].video).toEqual({ deviceId: { exact: 'chosen' } })
    await expect(cameraTrack()).rejects.toMatchObject({ name: 'NotAllowedError' })
    expect(getUserMedia).toHaveBeenCalledTimes(3)
  } finally {
    vi.unstubAllGlobals()
  }
})
it('validates multi-device paired records with id and name', () => {
  const base = {
    id: 'peer-1',
    name: '书房电脑',
    hosts: ['192.168.1.9'],
    secret: 'A'.repeat(43),
    side: 0 as const,
  }
  expect(validPeer(base)).toBe(true)
  expect(validPeer({ ...base, id: '' })).toBe(false)
  expect(validPeer({ ...base, name: '   ' })).toBe(false)
  expect(validPeer({ ...base, name: '名'.repeat(41) })).toBe(false)
  expect(validPeer({ ...base, hosts: ['127.0.0.1'] })).toBe(false)
})
