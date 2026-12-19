import { expect, test } from 'bun:test'
import { PLAN_SYSTEM, planPrompt } from './planPrompt'

interface ExampleCard {
  template: string
  front: string
  back: string
  payload?: Record<string, unknown>
}

function exampleCards(targetLang: string): ExampleCard[] {
  const text = planPrompt({
    instruction: 'x',
    targetLang,
    sourceLang: 'en',
    words: ['a'],
    knownWords: [],
    count: 1,
  })
  const json = text.slice(text.indexOf('{'))
  return (JSON.parse(json) as { cards: ExampleCard[] }).cards
}

test('the worked example teaches its grammar point instead of naming it', () => {
  for (const lang of ['ja', 'ko', 'zh']) {
    const point = exampleCards(lang).find((c) => c.template === 'grammar')!
    expect(point).toBeDefined()
    expect(String(point.payload?.explanation ?? '').length).toBeGreaterThan(40)
  }
})

test('a grammar-point word is introduced by a grammar card, never a vocab card', () => {
  for (const lang of ['ja', 'ko']) {
    const cards = exampleCards(lang)
    const point = cards.find((c) => c.template === 'grammar' && c.front.includes(c.back))!
    expect(point).toBeDefined()
    expect(point.payload?.intro).toBe(true)
    expect(cards.some((c) => c.template === 'vocab' && c.back === point.back)).toBe(false)
  }
})

test('the planner is told a distractor must not also answer the gloss', () => {
  expect(PLAN_SYSTEM).toContain('still match the front')
})

test('the planner is told the Mandarin grammar rules', () => {
  const text = planPrompt({
    instruction: 'x',
    targetLang: 'zh',
    sourceLang: 'en',
    words: ['好'],
    knownWords: [],
    count: 1,
  })
  expect(text).toContain('我是好的')
  expect(text).toContain('我喜歡這個')
})

test('a due grammar point reaches the prompt with its forms', () => {
  const text = planPrompt({
    instruction: 'x',
    targetLang: 'ja',
    sourceLang: 'en',
    words: ['書く'],
    knownWords: ['私', '行く'],
    count: 1,
    points: [
      {
        id: 'ja.polite',
        token: 'ます',
        label: 'Polite verb ending: ます / ません / ました / ませんでした',
        explanation: 'Use ます to speak politely.',
        forms: ['ます', 'ません', 'ました', 'ませんでした'],
        example: '行く → 行きます',
      },
    ],
  })
  expect(text).toContain('Grammar points due')
  expect(text).toContain('行く → 行きます')
  expect(text).toContain('payload.intro is true')
})
