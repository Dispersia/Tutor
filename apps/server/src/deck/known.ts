import type { PlannedCard } from './plan'
import { aliasOf, inflectionKnown } from './inflection'

export interface UnseenParts {
  words: string[]
  distractors: string[]
}

export function unseenParts(
  targetLang: string,
  card: PlannedCard,
  known: ReadonlySet<string>,
): UnseenParts {
  const allowStem = card.template === 'grammar'
  return {
    words: notMet(targetLang, wordFields(card), known, allowStem),
    distractors: notMet(targetLang, distractorFields(card), known, false),
  }
}

export function hasUnseen(parts: UnseenParts): boolean {
  return parts.words.length > 0 || parts.distractors.length > 0
}

function notMet(
  targetLang: string,
  words: string[],
  known: ReadonlySet<string>,
  allowStem: boolean,
): string[] {
  return words.filter((word) => !wordKnown(targetLang, word, known, allowStem))
}

function wordFields(card: PlannedCard): string[] {
  if (card.template === 'sentence') return sentenceWords(card)
  if (card.template === 'grammar') return grammarWords(card.payload)
  return []
}

function sentenceWords(card: PlannedCard): string[] {
  const tokens = stringsOf(card.payload?.tokens)
  return tokens.length ? tokens : wordsIn(card.back)
}

function distractorFields(card: PlannedCard): string[] {
  return card.template === 'sentence' ? stringsOf(card.payload?.distractors) : []
}

function grammarWords(payload: Record<string, unknown> | undefined): string[] {
  const answer = typeof payload?.answer === 'string' ? [payload.answer] : []
  const prompt = typeof payload?.prompt === 'string' ? wordsIn(payload.prompt) : []
  return [...answer, ...prompt]
}

const WORD_RUN = /\p{L}[\p{L}\p{N}]*/gu

function wordsIn(text: string): string[] {
  return text.match(WORD_RUN) ?? []
}

export function stringsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}

function wordKnown(
  targetLang: string,
  word: string,
  known: ReadonlySet<string>,
  allowStem: boolean,
): boolean {
  if (known.has(word)) return true
  const alias = aliasOf(targetLang, word)
  if (alias !== undefined && known.has(alias)) return true
  if (inflectionKnown(targetLang, word, known, allowStem)) return true
  const runs = wordsIn(word)
  if (runs.length === 0) return true
  return runs.every((run) => runKnown(targetLang, run, known, allowStem))
}

function runKnown(
  targetLang: string,
  run: string,
  known: ReadonlySet<string>,
  allowStem: boolean,
): boolean {
  let at = 0
  while (at < run.length) {
    const len = longestKnown(targetLang, run, at, known, allowStem)
    if (len === 0) return false
    at += len
  }
  return true
}

function longestKnown(
  targetLang: string,
  run: string,
  at: number,
  known: ReadonlySet<string>,
  allowStem: boolean,
): number {
  for (let len = run.length - at; len > 0; len--) {
    const slice = run.slice(at, at + len)
    if (known.has(slice) || inflectionKnown(targetLang, slice, known, allowStem)) return len
  }
  return 0
}

export function pruneDistractors(
  targetLang: string,
  card: PlannedCard,
  futureWords: ReadonlySet<string>,
  known: ReadonlySet<string>,
): void {
  if (card.template !== 'sentence' || !card.payload) return
  const raw = card.payload.distractors
  if (!Array.isArray(raw)) return
  card.payload.distractors = raw
    .filter((d): d is string => typeof d === 'string')
    .filter((d) => !futureWords.has(d) && wordKnown(targetLang, d, known, false))
}
