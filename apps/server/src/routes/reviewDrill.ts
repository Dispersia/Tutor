import type { CardId } from '../ids'
import type { ExerciseContext, ExerciseInstance, GradeResult } from '@tutor/core'
import type { Deps } from '../context'
import { getCard, listRecentCombatMisses, type PublicUser, type ServerCard } from '../db/repo'
import { fits } from './practice/grade'
import { wasIssued } from './practice/issued'
import { NOT_ISSUED_MESSAGE } from './errors'
import { answerText, registry } from '../exercises'
import { isUtterance } from '../exercises/payload'
import type { CombatDrillLog } from '../game/combat'
import { knownWordsFor, loadLearnerData, type LoadedCards } from '../services'
import { readStudyPrefs, type StudyPrefs } from '../services/study'
import { noteIssued } from './practice/issued'
import {
  exerciseCtx,
  explainWrong,
  pickNextExercise,
  pickReviewCard,
  readingMap,
  studyDeckId,
} from './practice'

export interface DrillEnv {
  prefs: StudyPrefs
  data: LoadedCards
  quiet: boolean
}

export function drillEnv(deps: Deps, userId: PublicUser['id'], quietSetting: boolean): DrillEnv {
  return {
    prefs: readStudyPrefs(deps.db, userId),
    data: loadLearnerData(deps.db, userId),
    quiet: quietSetting,
  }
}

function reviewPriority(deps: Deps, userId: PublicUser['id']): Set<CardId> {
  return new Set(listRecentCombatMisses(deps.db, userId, Date.now() - 24 * 3600 * 1000))
}

function drillContext(
  deps: Deps,
  user: PublicUser,
  card: ServerCard,
  env: DrillEnv,
): ExerciseContext {
  return exerciseCtx(deps, user, card, {
    known: knownWordsFor(deps.db, user.id, card.targetLang, env.data),
    prefs: env.prefs,
    readings: readingMap(deps.db, user.id, card.targetLang, env.data.cards),
    distractors: 3,
  })
}

export interface ReviewDrill {
  instance: ExerciseInstance & { sentence?: boolean }
  card: ServerCard
}

function pickCard(req: {
  deps: Deps
  user: PublicUser
  env: DrillEnv
  exclude?: ReadonlySet<CardId>
}) {
  const { deps, user, env } = req
  return pickReviewCard({
    deps,
    userId: user.id,
    deckId: studyDeckId(deps, user.id, env.prefs),
    loaded: env.data,
    exclude: req.exclude,
    priority: reviewPriority(deps, user.id),
  })
}

async function drillForCard(
  deps: Deps,
  user: PublicUser,
  card: ServerCard,
  env: DrillEnv,
): Promise<ReviewDrill | null> {
  const ctx = drillContext(deps, user, card, env)
  const def = pickNextExercise(deps.db, user.id, card, ctx.learner, {
    ctx,
    quiet: env.quiet,
    disabled: new Set(env.prefs.disabledExercises),
  })
  if (!def) return null
  const instance = await def.generate(ctx)
  noteIssued(user.id, instance)
  if (isUtterance(card)) {
    deps.audio?.enqueue([{ userId: user.id, text: card.back, language: card.targetLang }])
  }
  return { instance: { ...instance, sentence: isUtterance(card) }, card }
}

export async function buildReviewDrill(req: {
  deps: Deps
  user: PublicUser
  env: DrillEnv
  exclude?: ReadonlySet<CardId>
}): Promise<ReviewDrill | null> {
  const card = pickCard(req)
  if (!card) return null
  return drillForCard(req.deps, req.user, card, req.env)
}

export interface ReviewHitBody {
  exerciseId?: string
  cardId?: CardId
  answer?: unknown
  timedOut?: boolean
}

export interface GradedHit {
  result: GradeResult & { xp?: number }
  instance: ExerciseInstance
}

async function rawGrade(
  def: NonNullable<ReturnType<typeof registry.get>>,
  ctx: ExerciseContext,
  instance: ExerciseInstance,
  body: { answer?: unknown; timedOut?: boolean },
  timeoutText?: string,
): Promise<GradeResult & { xp?: number }> {
  if (body.timedOut)
    return { score: 0, correct: false, feedback: timeoutText ?? 'Out of time.', xp: 0 }
  return def.grade(ctx, instance, body.answer)
}

export async function gradeReviewHit(req: {
  deps: Deps
  user: PublicUser
  card: ServerCard
  def: NonNullable<ReturnType<typeof registry.get>>
  body: { answer?: unknown; timedOut?: boolean }
  judge?: ExerciseContext['judge']
  env: DrillEnv
  timeoutText?: string
}): Promise<GradedHit> {
  const { deps, user, card, def, body, env } = req
  const ctx: ExerciseContext = { ...drillContext(deps, user, card, env), judge: req.judge }
  const instance = await def.generate(ctx)
  const raw = await rawGrade(def, ctx, instance, body, req.timeoutText)
  const answer = answerText(body.answer)
  const explained = await explainWrong({ ctx, instance, result: raw, answer })
  const result: GradeResult & { xp?: number } = { ...explained, xp: raw.xp }
  if (answer) result.answer = answer
  return { result, instance }
}

export function reviewDrillLog(card: ServerCard, graded: GradedHit): CombatDrillLog {
  const { result } = graded
  return {
    cardId: card.id,
    exerciseId: graded.instance.exerciseId,
    prompt: graded.instance.prompt,
    answer: result.answer ?? '',
    expected: result.expected ?? null,
    correct: result.correct,
    score: result.score,
    feedback: result.feedback ?? null,
    at: Date.now(),
  }
}

export type HitTarget =
  | { card: ServerCard; def: NonNullable<ReturnType<typeof registry.get>> }
  | { status: 400 | 404 | 409; error: string }

export function resolveHitTarget(
  deps: Deps,
  user: PublicUser,
  body: { exerciseId?: string; cardId?: CardId },
): HitTarget {
  const card = body.cardId ? getCard(deps.db, body.cardId, user.id) : undefined
  if (!card) return { status: 404, error: 'card not found' }
  const def = body.exerciseId ? registry.get(body.exerciseId) : undefined
  if (!def) return { status: 404, error: 'exercise not found' }
  if (!fits(def, card, user)) return { status: 400, error: 'that exercise does not fit this card' }
  if (!wasIssued(user.id, card.id, def.id)) return { status: 409, error: NOT_ISSUED_MESSAGE }
  return { card, def }
}
