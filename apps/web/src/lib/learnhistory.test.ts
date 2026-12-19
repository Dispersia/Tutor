import { expect, test } from 'bun:test'
import { compactAgo } from './learnhistory'

const now = Date.UTC(2026, 0, 1, 12, 0, 0)
const day = 86_400_000

test('compactAgo renders the coarsest useful unit', () => {
  expect(compactAgo(now, now)).toBe('now')
  expect(compactAgo(now - 5 * 60_000, now)).toBe('5m')
  expect(compactAgo(now - 3 * 3_600_000, now)).toBe('3h')
  expect(compactAgo(now - 2 * day, now)).toBe('2d')
  expect(compactAgo(now - 14 * day, now)).toBe('2w')
  expect(compactAgo(now - 90 * day, now)).toBe('3mo')
  expect(compactAgo(now - 800 * day, now)).toBe('2y')
})
