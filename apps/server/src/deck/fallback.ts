import type { UserId, DeckId } from '../ids'
import type { Db } from '../db/client'
import type { PlannedCard } from './plan'
import { persistOne, type DeckContext, type PersistOpts } from './context'
import { pointExplanation } from './inflection'
import { isFunctionWord } from './functionWords'
import { lexiconHints } from './lexicon'

export interface FallbackRequest {
  db: Db
  userId: UserId
  deckId: DeckId
  ctx: DeckContext
  knownWords: string[]
  futureWords: Set<string>
}

export interface FallbackWord {
  word: string
  step: number
}

export function writeFallbackCards(req: FallbackRequest, missing: FallbackWord[]): string[] {
  const written: string[] = []
  for (const { word, step } of missing) {
    const opts: PersistOpts = {
      targetLang: req.ctx.targetLang,
      sourceLang: req.ctx.sourceLang,
      readingScript: req.ctx.readingScript,
      startStep: step,
      futureWords: req.futureWords,
      knownWords: req.knownWords,
    }
    const card = fallbackCard(req.ctx, word)
    if (persistOne({ db: req.db, userId: req.userId, deckId: req.deckId, opts, card, step }))
      written.push(word)
  }
  return written
}

export function fallbackCard(ctx: DeckContext, word: string): PlannedCard {
  const meaning = hintsOf(ctx, word)
  const front = meaning ?? word
  const explanation = fallbackExplanation(ctx, word, front)
  if (!explanation) return { template: 'vocab', front, back: word }
  return { template: 'vocab', front, back: word, payload: { explanation } }
}

function hintsOf(ctx: DeckContext, word: string): string | undefined {
  return { ...lexiconHints(ctx.targetLang, [word]), ...(ctx.hints ?? {}) }[word]?.meaning
}

function fallbackExplanation(ctx: DeckContext, word: string, front: string): string | undefined {
  const point = pointExplanation(ctx.targetLang, word)
  if (point) return point
  if (!isFunctionWord(ctx.targetLang, word) || ctx.sourceLang !== 'en') return undefined
  return `${front} — a word whose job is grammar rather than naming something, so it is learned with the sentences it appears in.`
}
