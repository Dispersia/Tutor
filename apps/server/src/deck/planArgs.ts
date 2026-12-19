import type { DeckContext } from './context'
import type { PlanRequest } from './plan'
import { duePoints } from './inflection'
import { lexiconHints } from './lexicon'

export interface PlanArgsInput {
  ctx: DeckContext
  words: string[]
  known: ReadonlySet<string>
  size: number
}

export function planArgs(input: PlanArgsInput) {
  const { ctx, words, known, size } = input
  return {
    instruction: ctx.instruction,
    targetLang: ctx.targetLang,
    sourceLang: ctx.sourceLang,
    topic: ctx.topic,
    words,
    knownWords: [...known],
    points: duePoints(ctx.targetLang, known),
    variant: ctx.variant,
    readingScript: ctx.readingScript,
    count: size,
    pitchAccent: ctx.pitchAccent,
    hints: planHints(ctx, words),
  }
}

export function wordRequest(
  ctx: DeckContext,
  word: string,
  knownWords: Iterable<string>,
): PlanRequest {
  return {
    ...planArgs({ ctx, words: [word], known: new Set(knownWords), size: 1 }),
    reinforce: true,
  }
}

function planHints(
  ctx: DeckContext,
  words: string[],
): Record<string, { reading?: string; meaning?: string }> {
  return { ...lexiconHints(ctx.targetLang, words), ...(ctx.hints ?? {}) }
}
