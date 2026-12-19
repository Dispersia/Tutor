import { expect, test } from 'bun:test'
import type { Card, ExerciseContext, ExerciseInstance, GradeResult } from '@tutor/core'
import { explainWrong } from './explain'

function ctx(partial: Partial<Card> = {}, judge?: ExerciseContext['judge']): ExerciseContext {
  const card: Card = {
    id: 'c1',
    deckId: 'd1',
    type: 'vocab',
    sourceLang: 'en',
    targetLang: 'zh',
    front: 'hello',
    back: '你好',
    readings: { zhuyin: 'ㄋㄧˇ ㄏㄠˇ' },
    tags: [],
    payload: {},
    metadata: {},
    origin: 'curated',
    createdAt: 0,
    ...partial,
  }
  return {
    card,
    learner: { id: 'u1', nativeLang: 'en', targetLang: 'zh', level: 'hsk1' },
    distractors: [],
    judge,
  }
}

const instance: ExerciseInstance = {
  exerciseId: 'translate.front_to_back',
  cardId: 'c1',
  modality: 'text',
  prompt: 'How do you say “hello” in Mandarin?',
  data: {},
}

const wrong: GradeResult = {
  score: 20,
  correct: false,
  expected: '你好',
  feedback: 'Not quite. The answer is 你好 (ㄋㄧˇ ㄏㄠˇ).',
}

test('a correct answer is left alone and never sent to the judge', async () => {
  let called = false
  const c = ctx({}, async () => {
    called = true
    return { feedback: 'no' }
  })
  const right: GradeResult = { score: 100, correct: true, expected: '你好' }
  expect(await explainWrong({ ctx: c, instance, result: right, answer: '你好' })).toBe(right)
  expect(called).toBe(false)
})

test('a wrong answer asks the judge to explain the word, the mistake and the definition', async () => {
  let prompt = ''
  const c = ctx({}, async (p) => {
    prompt = p
    return { feedback: '你好 means hello. You answered goodbye, which is 再見.' }
  })
  const result = await explainWrong({ ctx: c, instance, result: wrong, answer: '再見' })
  expect(result.feedback).toBe('你好 means hello. You answered goodbye, which is 再見.')
  expect(result.correct).toBe(false)
  expect(prompt).toContain('你好')
  expect(prompt).toContain('hello')
  expect(prompt).toContain("Learner's answer: 再見")
  expect(prompt).toContain('definition')
  expect(prompt).toContain('what is wrong with the learner')
})

test('with no judge the fallback adds the definition to feedback', async () => {
  const c = ctx()
  const result = await explainWrong({ ctx: c, instance, result: wrong, answer: '再見' })
  expect(result.feedback).toContain('Not quite')
  expect(result.feedback).toContain('“你好 (ㄋㄧˇ ㄏㄠˇ)” means “hello”.')
})

test('with no judge a grammar card falls back to its explanation', async () => {
  const c = ctx({
    type: 'grammar',
    front: 'Topic particle 는 / 은',
    back: '는',
    readings: {},
    payload: { explanation: '는 follows a vowel and 은 follows a consonant.' },
  })
  const result = await explainWrong({
    ctx: c,
    instance,
    result: { score: 0, correct: false, expected: '는', feedback: 'The answer is 는.' },
    answer: '은',
  })
  expect(result.feedback).toContain('는 follows a vowel and 은 follows a consonant.')
})

test('a failed judge call keeps the fallback feedback', async () => {
  const c = ctx({}, async () => undefined)
  const result = await explainWrong({ ctx: c, instance, result: wrong, answer: '再見' })
  expect(result.feedback).toBe(`${wrong.feedback} “你好 (ㄋㄧˇ ㄏㄠˇ)” means “hello”.`)
})

test('no-speech results are not explained', async () => {
  const c = ctx({}, async () => ({ feedback: 'should not run' }))
  const silent: GradeResult = {
    score: 0,
    correct: false,
    feedback: "Didn't catch that.",
    detail: { noSpeech: true },
  }
  expect(await explainWrong({ ctx: c, instance, result: silent })).toBe(silent)
})
