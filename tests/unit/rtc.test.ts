import { describe, it, expect } from 'vitest'
import { family, parseSignal, summary, lifetime } from '../../src/signal'
import { verdict, readStats } from '../../src/diagnostics'
const sdp = [
  'v=0',
  'a=group:BUNDLE 0 1 2 3 4',
  ...['video', 'audio', 'video', 'audio', 'application'].flatMap((name, i) => [
    'm=' + name + ' 9',
    'a=mid:' + i,
  ]),
  'a=candidate:2 1 udp 1 192.168.0.2 3456 typ host',
].join('\r\n')
const invite = { version: 1, id: crypto.randomUUID(), type: 'offer', created: Date.now(), sdp }
describe('manual signaling', () => {
  it('accepts same-session answers', () => {
    expect(parseSignal(JSON.stringify(invite))).toEqual(invite)
    const ans = { ...invite, type: 'answer' }
    expect(parseSignal(JSON.stringify(ans), invite.id)).toEqual(ans)
    expect(() => parseSignal(JSON.stringify(ans), crypto.randomUUID())).toThrow()
  })
  it.each([
    null,
    {},
    { ...invite, version: 2 },
    { ...invite, created: Date.now() - lifetime - 100 },
    { ...invite, sdp: 'v=0' },
    { ...invite, sdp: sdp.replace('typ host', 'typ relay') },
    { ...invite, sdp: sdp.replace('mid:3', 'mid:7') },
  ])('rejects invalid input %#', (value) => expect(() => parseSignal(JSON.stringify(value))).toThrow())
  it('identifies private and link-local candidates', () => {
    for (const v of ['100.64.0.1', '100.127.2.8', '172.31.254.254', '192.168.1.2', '10.4.3.2'])
      expect(family(v)).toBe('内网 IPv4')
    expect(family('abcd.local')).toBe('mDNS')
    expect(family('fe80::1')).toBe('本地 IPv6')
    expect(family('2400::3')).toBe('全局 IPv6')
    expect(summary(sdp)).toContain('缺少公网候选')
    expect(family('203.0.113.2')).toBe('特殊 IPv4')
    expect(family('test.local.')).toBe('mDNS')
    expect(family('unknown')).toBe('未知')
    expect(family('2001:db8::1')).not.toBe('全局 IPv6')
    expect(summary(sdp)).not.toContain('本端')
  })
})
describe('media path evidence', () => {
  const ok = { dtls: 'connected', state: 'succeeded', local: 'host', remote: 'host', from: '', to: '' }
  it('requires a selected pair for every transport and active RTP', () => {
    expect(verdict([], true, 'connected')).toBe('unknown')
    expect(verdict([ok], false, 'connected')).toBe('unknown')
    expect(verdict([ok], true, 'completed')).toBe('direct')
    expect(verdict([ok, { ...ok, remote: 'prflx' }], true, 'connected')).toBe('direct')
    expect(verdict([ok, { ...ok, local: undefined }], true, 'connected')).toBe('unknown')
    expect(verdict([ok, { ...ok, state: 'in-progress' }], true, 'connected')).toBe('unknown')
    expect(verdict([ok], true, 'failed')).toBe('failed')
    expect(verdict([ok, { ...ok, remote: 'relay' }], false, 'checking')).toBe('relay')
  })
  it('uses selected route instead of first candidate, redacts IP', () => {
    const pc = { iceConnectionState: 'connected', connectionState: 'connected' } as RTCPeerConnection
    const report = new Map<string, any>([
      ['unused', { type: 'candidate-pair', localCandidateId: 'relay' }],
      ['relay', { candidateType: 'relay' }],
      ['transport', { type: 'transport', selectedCandidatePairId: 'used', dtlsState: 'connected' }],
      [
        'used',
        {
          type: 'candidate-pair',
          localCandidateId: 'a',
          remoteCandidateId: 'b',
          state: 'succeeded',
          currentRoundTripTime: 0.042,
        },
      ],
      ['a', { candidateType: 'host', address: '10.0.0.1' }],
      ['b', { candidateType: 'host', address: '10.0.0.2' }],
      [
        'media',
        {
          type: 'inbound-rtp',
          transportId: 'transport',
          mid: '0',
          bytesReceived: 5000,
          framesDecoded: 60,
        },
      ],
    ]) as RTCStatsReport
    const prev = readStats(report, pc)
    prev.time -= 1000
    prev.media[0].rx = 0
    const now = readStats(report, pc, prev)
    expect(now.verdict).toBe('direct')
    expect(now.routes[0].rttMs).toBe(42)
    expect(now.media[0].frames).toBe(60)
    expect(JSON.stringify(now)).not.toContain('10.0.0.')
  })
})
