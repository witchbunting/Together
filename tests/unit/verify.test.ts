import { it, expect } from 'vitest'
const { compare } = require('../../scripts/verify.cjs')
function report(role: string) {
  return {
    id: 'test',
    schema: 1,
    version: '0.1.0',
    role,
    states: [],
    iceServers: 0,
    relaySeen: false,
    missed: 0,
    samples: Array.from({ length: 1802 }, (_, i) => ({
      time: i * 1000,
      ice: 'completed',
      connection: 'connected',
      routes: [{ local: 'host', remote: 'host', state: 'succeeded', dtls: 'connected' }],
      media: [0, 1, 2, 3].map((j) => ({
        tx: j < 2 || role === 'offer' ? i : 0,
        rx: j < 2 || role === 'answer' ? i : 0,
        frames: i,
        energy: i,
      })),
    })),
  }
}
it('checks both directions and rejects unrelated reports', () => {
  const a = report('offer'),
    b = report('answer')
  expect(compare(b, a).complete).toBe(true)
  expect(() => compare(a, a)).toThrow()
  expect(() => compare(a, { ...b, id: 'other' })).toThrow()
  b.samples.forEach((s) => (s.media[3].energy = 0))
  expect(compare(a, b).share).toBe(false)
})
it('denies a clean verdict on a single relay observation, missing interval or short run', () => {
  const a = report('offer'),
    b = report('answer')
  a.samples[15].routes[0].remote = 'relay'
  expect(compare(a, b).relay).toBe(true)
  a.samples[15].routes[0].remote = 'host'
  a.samples.splice(100, 15)
  expect(compare(a, b).steady).toBe(false)
  expect(compare({ ...a, samples: a.samples.slice(0, 5) }, b).complete).toBe(false)
})
