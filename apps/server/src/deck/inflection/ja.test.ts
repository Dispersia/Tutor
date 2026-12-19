import { expect, test } from 'bun:test'
import { buildInflectionIndex, duePoints, inflectionKnown, inflectionReading } from './index'
import { ja } from './ja'

test('polite forms are credited only when the point is known', () => {
  expect(inflectionKnown('ja', '書きます', new Set(['書く']))).toBe(false)
  expect(inflectionKnown('ja', '書きます', new Set(['書く', 'ます']))).toBe(true)
  expect(inflectionKnown('ja', '書きます', new Set(['書く', 'ません']))).toBe(false)
})

test('the index holds every polite form and its stem', () => {
  const index = buildInflectionIndex('ja', new Set(['書く', 'ます']))
  expect(index.has('書きます')).toBe(true)
  expect(index.has('書きませんでした')).toBe(true)
  expect(index.has('書き')).toBe(true)
  expect(index.has('書く')).toBe(false)
})

test('stems are credited only where a grammar prompt needs them', () => {
  const known = new Set(['書く', 'ます'])
  expect(inflectionKnown('ja', '書き', known)).toBe(false)
  expect(inflectionKnown('ja', '書き', known, true)).toBe(true)
})

test('the polite point is due once a verb is known', () => {
  expect(duePoints('ja', new Set(['私', 'です']))).toEqual([])
  expect(duePoints('ja', new Set(['私', 'です', '書く']))[0]?.token).toBe('ます')
  expect(duePoints('ja', new Set(['書く', 'ます']))).toEqual([])
})

test('polite forms and readings follow the verb class', () => {
  const godan = ja.conjugate('書く', 'ja.polite')!
  expect(godan.forms.map((form) => form.surface)).toEqual([
    '書きます',
    '書きません',
    '書きました',
    '書きませんでした',
  ])
  expect(godan.forms[0]!.reading).toBe('かきます')
  expect(godan.stem).toEqual({ surface: '書き', reading: 'かき' })
  expect(ja.conjugate('食べる', 'ja.polite')!.forms[0]!.surface).toBe('食べます')
  expect(ja.conjugate('食べる', 'ja.polite')!.forms[0]!.reading).toBe('たべます')
  expect(ja.conjugate('する', 'ja.polite')!.forms[0]!.surface).toBe('します')
  expect(ja.conjugate('来る', 'ja.polite')!.forms[0]).toEqual({
    surface: '来ます',
    reading: 'きます',
  })
})

test('a language without a module is untouched', () => {
  expect(duePoints('zh', new Set(['我']))).toEqual([])
  expect(inflectionKnown('zh', '書きます', new Set(['書く', 'ます']))).toBe(false)
})

test('the polite point teaches godan, ichidan and the stems', () => {
  const point = duePoints('ja', new Set(['書く']))[0]!
  expect(point.explanation).toContain('Godan')
  expect(point.explanation).toContain('Ichidan')
  expect(point.explanation).toContain('書く→書き')
  expect(point.explanation).toContain('食べる→食べ')
})

test('an inflected token has a kana reading', () => {
  expect(inflectionReading('ja', '書きます')).toBe('かきます')
  expect(inflectionReading('ja', '来ます')).toBe('きます')
  expect(inflectionReading('ja', '書く')).toBeUndefined()
})
