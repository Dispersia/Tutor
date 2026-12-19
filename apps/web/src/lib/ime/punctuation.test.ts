import { describe, expect, test } from 'bun:test'
import { bopomofo } from './bopomofo'
import { hangul } from './hangul'
import { kana } from './kana'
import { latin } from './latin'
import type { ImeEngine } from './types'

const ENGINES: ImeEngine[] = [latin, kana, hangul, bopomofo]

describe('ime punctuation', () => {
  test('every engine declares a comma and a period key', () => {
    for (const engine of ENGINES) expect(engine.punctuation).toHaveLength(2)
  })

  test('pressing a punctuation key writes it', () => {
    for (const engine of ENGINES) {
      for (const key of engine.punctuation ?? []) {
        const state = engine.press(engine.initial(), key)
        expect(engine.finish(state)).toContain(key)
      }
    }
  })
})
