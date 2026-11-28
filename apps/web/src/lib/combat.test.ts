import { expect, test } from 'bun:test'
import { COMBAT_SENTENCE_TIME_LIMIT_MS, COMBAT_TIME_LIMIT_MS, combatTimeLimitMs } from './combat'

test('combat drills get ten seconds, sentence cards twenty', () => {
  expect(combatTimeLimitMs(undefined)).toBe(10_000)
  expect(combatTimeLimitMs(false)).toBe(COMBAT_TIME_LIMIT_MS)
  expect(combatTimeLimitMs(true)).toBe(COMBAT_SENTENCE_TIME_LIMIT_MS)
  expect(COMBAT_TIME_LIMIT_MS).toBe(10_000)
  expect(COMBAT_SENTENCE_TIME_LIMIT_MS).toBe(20_000)
})
