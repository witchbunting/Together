import { expect, type Page } from '@playwright/test'
declare global {
  interface Window {
    probe: RTCPeerConnection
    captures: MediaStreamTrack[]
  }
}
export async function observe(p: Page) {
  await p.evaluate(() => {
    window.captures = []
    window.RTCPeerConnection = new Proxy(RTCPeerConnection, {
      construct(C, args) {
        return (window.probe = new C(...args))
      },
    })
    for (const method of ['getUserMedia', 'getDisplayMedia'] as const) {
      const devices = navigator.mediaDevices
      const capture = devices[method].bind(devices)
      devices[method] = async (constraints) => {
        const s = await capture(constraints)
        window.captures.push(...s.getTracks())
        return s
      }
    }
  })
}
export async function stats(p: Page) {
  return p.evaluate(async () => {
    const r = await window.probe.getStats()
    const all = Array.from(r.values())
    const t = all.find((x) => x.type === 'transport')
    const pair = r.get(t?.selectedCandidatePairId)
    const remote = r.get(pair?.remoteCandidateId),
      local = r.get(pair?.localCandidateId)
    const incoming = all.filter((x) => x.type === 'inbound-rtp')
    return {
      dtls: t?.dtlsState,
      pair: pair?.state,
      local: local?.candidateType,
      remote: remote?.candidateType,
      protocol: local?.protocol,
      ipv6: local?.address?.includes(':'),
      servers: window.probe.getConfiguration().iceServers?.length,
      tracks: window.captures.filter((x) => x.readyState === 'live').length,
      rx: [0, 1, 2, 3].map((i) => {
        const x = incoming.find((y) => y.mid === String(i))
        return [x?.bytesReceived || 0, x?.framesDecoded || 0, x?.totalAudioEnergy || 0]
      }),
    }
  })
}
export async function check(p: Page, indices: number[]) {
  const initial = await stats(p)
  await expect
    .poll(
      async () => {
        const s = await stats(p)
        return indices.every(
          (i) => s.rx[i][0] > initial.rx[i][0] && s.rx[i][i % 2 ? 2 : 1] > initial.rx[i][i % 2 ? 2 : 1],
        )
      },
      { timeout: 15000 },
    )
    .toBe(true)
    .catch(async (e) => {
      console.log(await stats(p), await p.getByRole('alert').allTextContents())
      throw e
    })
  const s = await stats(p)
  await expect.poll(async () => (await stats(p)).pair).toBe('succeeded')
  expect(s).toMatchObject({ dtls: 'connected', servers: 0 })
  for (const type of [s.local, s.remote]) expect(['host', 'prflx']).toContain(type)
}
