import { describe, expect, test } from 'bun:test'
import { imeCandidates } from './candidates'

describe('ime candidates', () => {
  test('a zhuyin reading returns Traditional words', () => {
    expect(imeCandidates('zh', 'ㄋㄧˇ ㄏㄠˇ')).toContain('你好')
    expect(imeCandidates('zh', 'ㄋㄧ')).toContain('你')
  })

  test('tones are optional in the query', () => {
    expect(imeCandidates('zh', 'ㄋㄧ ㄏㄠ')).toContain('你好')
  })

  test('a whole zhuyin sentence converts word by word', () => {
    expect(imeCandidates('zh', 'ㄨㄛˇ ㄏㄣˇ ㄏㄠˇ')[0]).toBe('我很好')
    expect(imeCandidates('zh', 'ㄨㄛˇ ㄕˋ ㄒㄩㄝˊ ㄕㄥ')[0]).toBe('我是學生')
  })

  test('a repeated syllable prefers the word over single characters', () => {
    expect(imeCandidates('zh', 'ㄇㄚ ㄇㄚ')[0]).toBe('媽媽')
  })

  test('a toneless reading still segments and converts', () => {
    expect(imeCandidates('zh', 'ㄨㄛㄏㄣㄏㄠ')[0]).toBe('我很好')
    expect(imeCandidates('zh', 'ㄋㄧㄏㄠ')[0]).toBe('你好')
    expect(imeCandidates('zh', 'ㄉㄧㄢˋㄋㄠˇ')[0]).toBe('電腦')
  })

  test('kana converts to kanji, particles stay kana', () => {
    expect(imeCandidates('ja', 'かんじ')).toContain('漢字')
    expect(imeCandidates('ja', 'にほんご')[0]).toBe('日本語')
    expect(imeCandidates('ja', 'わたしは')[0]).toBe('私は')
  })

  test('a word written in kana stays kana', () => {
    expect(imeCandidates('ja', 'あなた')[0]).toBe('あなた')
    expect(imeCandidates('ja', 'これ')[0]).toBe('これ')
    expect(imeCandidates('ja', 'です')[0]).toBe('です')
  })

  test('the kana reading is always offered', () => {
    expect(imeCandidates('ja', 'にほんご')).toContain('にほんご')
    expect(imeCandidates('ja', 'わたし')).toContain('わたし')
  })

  test('a sentence offers variants of the last word', () => {
    expect(imeCandidates('ja', 'あなたはにほん')[0]).toBe('あなたは日本')
    expect(imeCandidates('ja', 'あなたはにほん')).toContain('あなたは二本')
    expect(imeCandidates('ja', 'あなたはにほん')).toContain('あなたはにほん')
  })

  test('a lone particle stays kana', () => {
    expect(imeCandidates('ja', 'は')).toEqual(['は'])
    expect(imeCandidates('ja', 'を')).toEqual(['を'])
    expect(imeCandidates('ja', 'に')).toEqual(['に'])
  })

  test('a kana sentence keeps converting after a particle', () => {
    expect(imeCandidates('ja', 'わたしはがくせい')[0]).toBe('私は学生')
  })

  test('an unknown language has no candidates', () => {
    expect(imeCandidates('de', 'hallo')).toEqual([])
  })

  test('an empty query returns nothing', () => {
    expect(imeCandidates('zh', '   ')).toEqual([])
  })
})

describe('ime strict tone', () => {
  test('keeps a toneless reading as zhuyin', () => {
    expect(imeCandidates('zh', 'ㄋㄧ', { strictTone: true })).not.toContain('你')
    expect(imeCandidates('zh', 'ㄋㄧ', { strictTone: true })[0]).toBe('ㄋㄧ')
  })

  test('converts a reading that carries its tone', () => {
    expect(imeCandidates('zh', 'ㄋㄧˇ ㄏㄠˇ', { strictTone: true })).toContain('你好')
    expect(imeCandidates('zh', 'ㄋㄧˇㄏㄠˇ', { strictTone: true })).toContain('你好')
  })

  test('treats an unmarked first tone as a complete reading', () => {
    expect(imeCandidates('zh', 'ㄇㄚ', { strictTone: true })).toContain('媽')
    expect(imeCandidates('zh', 'ㄇㄚˉ', { strictTone: true })).toContain('媽')
  })

  test('is off by default', () => {
    expect(imeCandidates('zh', 'ㄋㄧ')).toContain('你')
  })
})
