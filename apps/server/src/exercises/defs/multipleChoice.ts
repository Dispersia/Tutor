import type { ExerciseContext, ExerciseDef } from '@tutor/core'
import { hasPayloadSentence, payloadTokens } from '../payload'
import {
  displayReading,
  frontRevealsAnswer,
  furiganaTokens,
  readingsShown,
  shuffle,
} from '../shared'

const PUNCTUATION = /^[\p{P}\p{S}]+$/u
const SENTENCE_END = /[。！？!?…]/
const END_PUNCTUATION = /[.。！？!?…]+$/
const MAX_CHOICES = 4
const MAX_DISTRACTORS = MAX_CHOICES - 1

interface Option {
  text: string
  tokens: string[]
}

const wordOption = (text: string): Option => ({ text, tokens: [text] })

export const multipleChoice: ExerciseDef<string> = {
  id: 'multiple_choice',
  title: 'Pick the right answer',
  modality: 'text',
  supports: (card) => card.back.length <= 12 && !frontRevealsAnswer(card),
  available: (ctx) => distractorOptions(ctx).length >= 1,
  async generate(ctx) {
    const options = shuffle([answerOption(ctx), ...distractorOptions(ctx)]).slice(0, MAX_CHOICES)
    return {
      exerciseId: this.id,
      cardId: ctx.card.id,
      modality: 'text',
      prompt: `Which one means “${ctx.card.front}”?`,
      data: {
        choices: options.map((o) => o.text),
        choiceReadings: optionReadings(ctx, options),
        choiceFurigana: readingsShown(ctx)
          ? options.map((o) => furiganaTokens(ctx, o.text, o.tokens))
          : [],
        reading: displayReading(ctx),
        readingLang: ctx.card.targetLang,
      },
    }
  },
  async grade(ctx, _instance, answer) {
    const picked = String(answer ?? '').trim()
    const correct = picked === ctx.card.back
    return {
      score: correct ? 100 : 0,
      correct,
      expected: ctx.card.back,
      feedback: correct ? undefined : wrongChoice(ctx.card.front, ctx.card.back, picked),
    }
  },
  xp: (r) => (r.correct ? 8 : 1),
}

function wrongChoice(front: string, back: string, picked: string): string {
  if (!picked) return `“${front}” is ${back}.`
  return `“${front}” is ${back}, not “${picked}”.`
}

function answerOption(ctx: ExerciseContext): Option {
  const tokens = payloadTokens(ctx.card)
  return { text: ctx.card.back, tokens: tokens.length >= 2 ? tokens : [ctx.card.back] }
}

function optionReadings(ctx: ExerciseContext, options: Option[]): string[] {
  if (!readingsShown(ctx)) return []
  if (ctx.card.targetLang !== 'zh' && ctx.card.targetLang !== 'yue') return []
  const readings = options.map((option) => optionReading(ctx, option))
  return readings.every((reading) => reading.length > 0) ? readings : []
}

function optionReading(ctx: ExerciseContext, option: Option): string {
  const direct = ctx.readings?.[option.text]
  if (direct) return direct
  const parts = option.tokens.map((token) => ctx.readings?.[token])
  if (parts.length < 2 || !parts.every(Boolean)) return ''
  return (parts as string[]).join(' ')
}

function distractorOptions(ctx: ExerciseContext): Option[] {
  if (!hasPayloadSentence(ctx.card)) return ctx.distractors.map(wordOption)
  const variants = sentenceVariants(ctx)
  return variants.length > 0 ? variants : ctx.distractors.map(wordOption)
}

function sentenceVariants(ctx: ExerciseContext): Option[] {
  const tokens = payloadTokens(ctx.card)
  const back = ctx.card.back
  const tail = back.match(END_PUNCTUATION)?.[0] ?? ''
  const inSentence = new Set(tokens)
  const out: Option[] = []
  for (const word of swapWords(ctx, inSentence)) {
    const variant = withTail(replaceToken(tokens, back, word), tail)
    if (variant.text !== back && !out.some((o) => o.text === variant.text)) out.push(variant)
    if (out.length >= MAX_DISTRACTORS) break
  }
  return out
}

function withTail(option: Option, tail: string): Option {
  if (!tail || option.text.endsWith(tail)) return option
  return { ...option, text: option.text + tail }
}

function swapWords(ctx: ExerciseContext, inSentence: Set<string>): string[] {
  const curated = usableSwapWords(ctx.card.payload?.distractors, inSentence)
  if (curated.length) return curated
  return usableSwapWords([...ctx.distractors, ...(ctx.seen ?? [])], inSentence)
}

function usableSwapWords(raw: unknown, inSentence: Set<string>): string[] {
  const words = Array.isArray(raw) ? raw.filter(isString) : []
  return [...new Set(words)].filter((w) => isSwapWord(w) && !inSentence.has(w))
}

const isString = (v: unknown): v is string => typeof v === 'string'

const isSwapWord = (w: string): boolean => w.length > 0 && !SENTENCE_END.test(w) && !/\s/.test(w)

function replaceToken(tokens: string[], back: string, word: string): Option {
  const next = [...tokens]
  next[bestSwapIndex(tokens, word)] = word
  return { text: joinTokens(next, back), tokens: next }
}

function bestSwapIndex(tokens: string[], word: string): number {
  let best = 0
  let bestScore = -Infinity
  tokens.forEach((token, index) => {
    if (PUNCTUATION.test(token)) return
    const score = matchScore(token, word)
    if (score > bestScore) {
      bestScore = score
      best = index
    }
  })
  return best
}

function matchScore(token: string, word: string): number {
  return commonSuffix(token, word) * 2 - Math.abs(token.length - word.length)
}

function commonSuffix(a: string, b: string): number {
  let n = 0
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++
  return n
}

function joinTokens(tokens: string[], back: string): string {
  const joined = tokens.join('')
  if (joined === back) return joined
  const spaced = tokens.join(' ')
  return spaced === back ? spaced : joined
}
