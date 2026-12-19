import { expect, test } from 'bun:test'
import { isFunctionWord } from './functionWords'

test('Chinese particles, conjunctions and classifiers are function words', () => {
  for (const word of ['的', '嗎', '了', '和', '個']) {
    expect(isFunctionWord('zh', word)).toBe(true)
  }
  for (const word of ['我', '書', '不', '在', '很']) {
    expect(isFunctionWord('zh', word)).toBe(false)
  }
})

test('Japanese particles and conjunctions are function words, the copula is not', () => {
  for (const word of ['は', 'が', 'を', 'に', 'で', 'と', 'も', 'の', 'でも']) {
    expect(isFunctionWord('ja', word)).toBe(true)
  }
  for (const word of ['私', '本', 'です', 'とても']) {
    expect(isFunctionWord('ja', word)).toBe(false)
  }
})

test('Korean particles are function words', () => {
  for (const word of ['이', '을', '는', '에']) {
    expect(isFunctionWord('ko', word)).toBe(true)
  }
  expect(isFunctionWord('ko', '친구')).toBe(false)
})

test('a language with no curated list, or none at all, classifies nothing', () => {
  expect(isFunctionWord('ru', '的')).toBe(false)
  expect(isFunctionWord(undefined, '的')).toBe(false)
})
