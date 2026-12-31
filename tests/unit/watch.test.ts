import { it, expect } from 'vitest'
import { parseVideo } from '../../src/watch'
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
