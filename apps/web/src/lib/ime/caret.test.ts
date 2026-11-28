import { describe, expect, test } from 'bun:test'
import { bopomofo } from './bopomofo'
import { hangul } from './hangul'
import { kana } from './kana'
import { latin } from './latin'
import { BACKSPACE, SPACE, display, emptyState, type ImeState } from './types'

function at(value: string, tail: string): ImeState {
  return { ...emptyState(), value, tail }
}

describe('caret editing', () => {
  test('latin inserts and deletes at the caret, before the tail', () => {
    const typed = latin.press(at('a', 'c'), 'b')
    expect(display(typed)).toBe('abc')
    const deleted = latin.press(typed, BACKSPACE)
    expect(display(deleted)).toBe('ac')
  })

  test('hangul composes at the caret and commits before the tail', () => {
    let state = at('', '요')
    state = hangul.press(state, 'ㄱ')
    state = hangul.press(state, 'ㅏ')
    expect(display(state)).toBe('가요')
    expect(hangul.finish(hangul.press(state, SPACE))).toBe('가 요')
  })

  test('kana commits the caret composition before the tail', () => {
    let state = at('', 'です')
    state = kana.press(state, 'n')
    state = kana.press(state, 'a')
    expect(display(state)).toBe('なです')
    expect(kana.finish(state)).toBe('なです')
  })

  test('bopomofo keeps the tail through a commit', () => {
    const state = at('', '好')
    const typed = bopomofo.press(state, 'ㄋ')
    expect(display(typed)).toBe('ㄋ好')
    expect(bopomofo.finish(typed)).toBe('ㄋ好')
  })
})
