import type { ExerciseContext, ExerciseInstance, GradeResult } from '@tutor/core'
import { payloadString } from '../../exercises/payload'
import { EXPLAIN_SCHEMA } from '../../exercises/schemas'
import { displayReading, distinctReading } from '../../exercises/shared'
import { cardFacts } from '../../llm/prompts'
import { bareText } from '../../text/normalize'

interface WrongAttempt {
  ctx: ExerciseContext
  instance: Pick<ExerciseInstance, 'prompt'>
  result: GradeResult
  answer?: string
}

interface ExplainOut {
  feedback?: unknown
}

export async function explainWrong(attempt: WrongAttempt): Promise<GradeResult> {
  const { ctx, result } = attempt
  if (result.correct || result.detail?.noSpeech) return result
  const grounded = withDefinition(ctx, result)
  if (!ctx.judge) return grounded
  const out = (await ctx.judge(explainPrompt(attempt), EXPLAIN_SCHEMA)) as ExplainOut | undefined
  const feedback = typeof out?.feedback === 'string' ? out.feedback.trim() : ''
  return feedback ? { ...result, feedback } : grounded
}

function withDefinition(ctx: ExerciseContext, result: GradeResult): GradeResult {
  const definition = definitionText(ctx)
  const existing = result.feedback ?? ''
  if (!definition || existing.includes(definition)) return result
  if (existing && bareText(existing).includes(bareText(ctx.card.front))) return result
  return { ...result, feedback: existing ? `${existing} ${definition}` : definition }
}

function definitionText(ctx: ExerciseContext): string {
  const explanation = payloadString(ctx.card, 'explanation')
  if (explanation) return explanation
  if (!ctx.card.front) return ''
  const reading = distinctReading(ctx.card.back, displayReading(ctx))
  const word = `${ctx.card.back}${reading ? ` (${reading})` : ''}`
  return `“${word}” means “${ctx.card.front}”.`
}

function explainPrompt(attempt: WrongAttempt): string {
  const { ctx, instance, result, answer } = attempt
  const expected = result.expected ?? ctx.card.back
  const given = answer?.trim() || result.answer || '(no answer)'
  return [
    'Task: the learner got this card wrong. Explain the word and the mistake so they learn it.',
    '',
    'Card:',
    ...cardFacts(ctx.card),
    `Drill: ${instance.prompt}`,
    `Learner's answer: ${given}`,
    `Correct answer: ${expected}`,
    graderNote(result.feedback, expected),
    '',
    ...EXPLAIN_RULES,
  ]
    .filter((line): line is string => typeof line === 'string')
    .join('\n')
}

const EXPLAIN_RULES = [
  'Write two to three short sentences:',
  '- Say what is wrong with the learner’s answer and give the right answer.',
  '- Explain the word or sentence: what it means (its definition), how it is read, and how it is used.',
  '- If the learner did not know the meaning, state the definition plainly.',
  '- Teach the point; do not only repeat the answer.',
]

function graderNote(feedback: string | undefined, expected: string): string | undefined {
  return feedback && !feedback.includes(expected) ? `Grader's note: ${feedback}` : undefined
}
