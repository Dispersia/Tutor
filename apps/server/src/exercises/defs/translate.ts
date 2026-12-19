import type { ExerciseContext, ExerciseDef, GradeResult } from '@tutor/core'
import { feedbackFor, gradeText, meaningAlternatives } from '../grading'
import { isUtterance } from '../payload'
import { JUDGE_SCHEMA } from '../schemas'
import {
  displayReading,
  distinctReading,
  frontRevealsAnswer,
  label,
  readingsOf,
  wordView,
} from '../shared'

export const translateFrontToBack: ExerciseDef<string> = {
  id: 'translate.front_to_back',
  title: 'Translate to the target language',
  modality: 'text',
  supports: (card) => !frontRevealsAnswer(card),
  async generate(ctx) {
    return {
      exerciseId: this.id,
      cardId: ctx.card.id,
      modality: 'text',
      prompt: `How do you say “${ctx.card.front}” in ${label(ctx.card.targetLang)}?`,
      data: { answerLang: ctx.card.targetLang },
    }
  },
  async grade(ctx, _instance, answer) {
    const typed = String(answer ?? '')
    const g = gradeText(ctx.card.back, readingsOf(ctx), typed, {
      lang: ctx.card.targetLang,
    })
    if (isUtterance(ctx.card) && !g.correct && typed.trim() && ctx.judge) {
      const judged = await judgeTranslation(ctx, typed)
      if (judged) return judged
    }
    const reading = distinctReading(ctx.card.back, displayReading(ctx))
    return {
      score: g.score,
      correct: g.correct,
      expected: ctx.card.back,
      feedback: feedbackFor(g.score, `${ctx.card.back}${reading ? ` (${reading})` : ''}`),
    }
  },
  xp: (r) => (r.correct ? 10 + (r.score === 100 ? 5 : 0) : 1),
}

export const translateBackToFront: ExerciseDef<string> = {
  id: 'translate.back_to_front',
  title: 'Translate to your language',
  modality: 'text',
  supports: () => true,
  async generate(ctx) {
    return {
      exerciseId: this.id,
      cardId: ctx.card.id,
      modality: 'text',
      prompt: `What does this mean in ${label(ctx.card.sourceLang)}?`,
      data: { ...wordView(ctx), answerLang: ctx.card.sourceLang },
    }
  },
  async grade(ctx, _instance, answer) {
    const typed = String(answer ?? '')
    const alternatives = meaningAlternatives(ctx.card.front)
    const g = gradeText(ctx.card.front, alternatives, typed, { gloss: true })
    if (g.score < 70 && typed.trim() && ctx.judge) {
      const judged = await judgeMeaning(ctx, typed)
      if (judged) return judged
    }
    const correct = g.score >= 70
    return {
      score: correct ? Math.max(g.score, 80) : g.score,
      correct,
      expected: ctx.card.front,
      feedback: correct ? undefined : wrongMeaning(ctx.card.front, typed),
    }
  },
  xp: (r) => (r.correct ? 10 + (r.score === 100 ? 5 : 0) : 1),
}

function wrongMeaning(front: string, typed: string): string {
  const given = typed.trim()
  return given ? `It means “${front}”, not “${given}”.` : `It means “${front}”.`
}

interface JudgeOut {
  score?: number
  correct?: boolean
  feedback?: string
}

async function judgeMeaning(ctx: ExerciseContext, typed: string): Promise<GradeResult | undefined> {
  const out = (await ctx.judge!(meaningPrompt(ctx, typed), JUDGE_SCHEMA)) as JudgeOut | undefined
  if (!out?.correct) return undefined
  return {
    score: Math.max(out.score ?? 80, 80),
    correct: true,
    expected: ctx.card.front,
    feedback: out.feedback,
  }
}

function meaningPrompt(ctx: ExerciseContext, typed: string): string {
  const reading = distinctReading(ctx.card.back, displayReading(ctx))
  const source = label(ctx.card.sourceLang)
  return [
    `Task: decide whether the learner knows what a ${label(ctx.card.targetLang)} word means.`,
    '',
    `Word: ${ctx.card.back}${reading ? ` (${reading})` : ''}`,
    `Accepted meanings in ${source}, separated by "/": ${ctx.card.front}`,
    `Learner's answer: ${typed}`,
    '',
    'correct = true when the answer matches any accepted meaning, or is a synonym or close paraphrase of one. Ignore typos, capital letters, articles and a leading "to".',
    'correct = false when it means something else or is too vague to show they know the word.',
    'score: 100 for an accepted meaning, 80 to 95 for a synonym or paraphrase, under 50 when wrong.',
    `feedback: when wrong, the meaning in one short ${source} sentence. When right, a few words at most.`,
  ].join('\n')
}

async function judgeTranslation(
  ctx: ExerciseContext,
  typed: string,
): Promise<GradeResult | undefined> {
  const out = (await ctx.judge!(translationPrompt(ctx, typed), JUDGE_SCHEMA)) as
    JudgeOut | undefined
  if (!out || typeof out.score !== 'number') return undefined
  const correct = out.correct ?? out.score >= 70
  return {
    score: correct ? Math.max(out.score, 80) : Math.min(out.score, 69),
    correct,
    expected: ctx.card.back,
    feedback: out.feedback,
  }
}

function translationPrompt(ctx: ExerciseContext, typed: string): string {
  const reading = distinctReading(ctx.card.back, displayReading(ctx))
  const source = label(ctx.card.sourceLang)
  const target = label(ctx.card.targetLang)
  return [
    `Task: decide whether the learner translated a ${source} sentence into ${target} correctly.`,
    '',
    `Sentence in ${source}: ${ctx.card.front}`,
    `Expected translation: ${ctx.card.back}${reading ? ` (${reading})` : ''}`,
    `Learner's translation: ${typed}`,
    '',
    'correct = true when the translation means the same as the sentence and is grammatical in the target language.',
    'A different but natural wording, a synonym, or an extra word that keeps the same meaning is correct. The learner may write a more natural sentence than the expected translation.',
    'correct = false when the meaning changes, a key word is missing, the sentence is ungrammatical, or the answer is in the wrong language.',
    'A different person, number, tense or object is a different meaning and is wrong.',
    'score: 100 for a correct translation, 80 to 95 for a correct but awkward one, under 50 when wrong.',
    `feedback: when wrong, say what changed in one short ${source} sentence and give the correct ${target} sentence. When right, a few words at most.`,
  ].join('\n')
}
