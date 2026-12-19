import { expect, test } from 'bun:test'
import { prefetchCardAudio, speakable } from './speech'

test('speakable strips what a speech model would read out or stumble on', () => {
  expect(speakable('**你好**！今天好嗎？')).toBe('你好 ！今天好嗎？')
  expect(speakable('我喜歡喝茶 (ㄏㄜ ㄔㄚˊ)。')).toBe('我喜歡喝茶 。')
  expect(speakable('你好 (nǐ hǎo)!')).toBe('你好 !')
  expect(speakable('学生（がくせい）です。')).toBe('学生です。')
  expect(speakable('- Great job! 🎉')).toBe('Great job!')
  expect(speakable('See [the docs](https://example.com).')).toBe('See the docs.')
})

test('speakable keeps ordinary brackets and plain sentences', () => {
  expect(speakable('I have (it).')).toBe('I have (it).')
  expect(speakable('今日は何をしますか？')).toBe('今日は何をしますか？')
})

test('speakable is empty when nothing is left to say', () => {
  expect(speakable('🎉')).toBe('')
  expect(speakable('***')).toBe('')
})

test('prefetchCardAudio fetches every voice variant one after the other', async () => {
  const original = globalThis.fetch
  const seen: string[] = []
  let active = 0
  let peak = 0
  const release: (() => void)[] = []
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    seen.push(String(input))
    active++
    peak = Math.max(peak, active)
    await new Promise<void>((resolve) => release.push(resolve))
    active--
    return new Response(new Uint8Array([1, 2]), { status: 200 })
  }) as typeof fetch
  try {
    const run = prefetchCardAudio('prefetch-sequential')
    while (seen.length < 4) {
      await Bun.sleep(1)
      release.shift()?.()
    }
    release.shift()?.()
    await run
    expect(peak).toBe(1)
    expect(seen).toEqual([
      '/api/cards/prefetch-sequential/audio?variant=0',
      '/api/cards/prefetch-sequential/audio?variant=1',
      '/api/cards/prefetch-sequential/audio?variant=2',
      '/api/cards/prefetch-sequential/audio?variant=3',
    ])
  } finally {
    globalThis.fetch = original
  }
})
