import { toDeckId, toCardId, type UserId, type DeckId, type CardId } from '../../ids'
import type { ServerCard } from '../../db/repo'
import type { Card, ExerciseContext, ExerciseDef, ExerciseInstance } from '@tutor/core'
import type { Context } from 'hono'
import type { App, AppEnv, Deps } from '../../context'
import { getCard, getDeck, introducedCardIds, type PublicUser } from '../../db/repo'
import { INTRODUCE_ID, registry } from '../../exercises'
import { fillGrammarTeaching, needsGrammarTeaching } from '../../deck/grammarExamples'
import { plannerFor } from '../../deck/planner'
import { bumpDailyExtra, readStudyPrefs, type StudyPrefs } from '../../services/study'
import { quietState } from '../../services/quiet'
import { isUtterance } from '../../exercises/payload'
import {
  knownWordsFor,
  loadLearnerData,
  studyBudget,
  type LoadedCards,
  type StudyBudget,
} from '../../services'
import { actionGate, type ActionRequest, type GuardError } from './action'
import { exerciseCtx, type SessionUser } from './exerciseCtx'
import { noteIssued } from './issued'
import { judgeFor } from './judge'
import {
  lessonOfCard,
  noDrillMessage,
  pickNextExercise,
  pickStudyCard,
  pickStudyItem,
  resolveLesson,
} from './select'
import { idField, jsonBody, str } from '../body'
import { fail } from '../errors'

interface NextBody extends ActionRequest {
  deckId?: DeckId
  exerciseId?: string
  lessonId?: string
  cardId?: CardId
}

interface Served {
  data: LoadedCards
  budget: StudyBudget
  card?: ServerCard
  lessonId?: string
  error?: GuardError
}

function readNextBody(body: Record<string, unknown>): NextBody {
  return {
    actionId: str(body, 'actionId'),
    choiceId: str(body, 'choiceId'),
    deckId: idField(body, 'deckId', toDeckId),
    exerciseId: str(body, 'exerciseId'),
    lessonId: str(body, 'lessonId'),
    cardId: idField(body, 'cardId', toCardId),
  }
}

export function registerNext(app: App) {
  app.post('/api/practice/next', (c) => nextHandler(c))
}

async function nextHandler(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const body = readNextBody(await jsonBody(c))
  const prefs = readStudyPrefs(deps.db, user.id)
  const gate = actionGate(deps, user.id, body)
  if (gate.error) return c.json(gate.error.body, gate.error.status)
  const deck = resolveDeck(deps, user, body, prefs)
  if (deck.error) return c.json(deck.error.body, deck.error.status)
  return resolveAndServe(c, { deps, user, body, prefs, deckId: deck.deckId })
}

interface NextCall {
  deps: Deps
  user: PublicUser
  body: NextBody
  prefs: StudyPrefs
  deckId?: DeckId
}

async function resolveAndServe(c: Context<AppEnv>, call: NextCall) {
  const served = resolveTarget(call.deps, call.user, call.body, call.deckId)
  if (served.error) return c.json(served.error.body, served.error.status)
  if (!served.card) return c.json(nextResponse(null, null))
  return serveCard(c, {
    deps: call.deps,
    user: call.user,
    body: call.body,
    prefs: call.prefs,
    data: served.data,
    card: served.card,
    lessonId: served.lessonId,
  })
}

function nextResponse(instance: ExerciseInstance | null, lessonId: string | null) {
  return { instance, done: instance === null, lessonId }
}

function resolveDeck(
  deps: Deps,
  user: PublicUser,
  body: NextBody,
  prefs: StudyPrefs,
): { deckId?: DeckId; error?: GuardError } {
  if (body.lessonId) return lessonDeck(deps, user.id, body.lessonId)
  if (body.deckId) return { deckId: body.deckId }
  if (prefs.activeDeckId && getDeck(deps.db, prefs.activeDeckId, user.id)) {
    return { deckId: prefs.activeDeckId }
  }
  return {}
}

function lessonDeck(
  deps: Deps,
  userId: UserId,
  lessonId: string,
): { deckId?: DeckId; error?: GuardError } {
  const lesson = resolveLesson(deps, userId, lessonId)
  return lesson
    ? { deckId: lesson.deckId }
    : { error: { status: 404, body: { error: 'unknown lesson' } } }
}

function resolveTarget(
  deps: Deps,
  user: PublicUser,
  body: NextBody,
  deckId: DeckId | undefined,
): Served {
  const data = loadLearnerData(deps.db, user.id)
  const cards = deckCards(data, deckId)
  const budget = budgetForDeck(deps, user.id, cards, data, {
    targeted: Boolean(body.cardId),
    now: Date.now(),
  })
  const card = pickCard({ deps, user, body, data, budget, deckIds: deckCardIds(data, deckId) })
  if (typeof card === 'string') return { data, budget, error: notFound(card) }
  if (!card) return { data, budget }
  const lessonId = body.lessonId ? lessonOfCard(deps, user.id, card) : undefined
  return { data, budget, card, lessonId }
}

interface PickReq {
  deps: Deps
  user: PublicUser
  body: NextBody
  data: LoadedCards
  budget: StudyBudget
  deckIds: CardId[]
}

function pickCard(req: PickReq): ServerCard | undefined | 'card not found' {
  const { deps, user, body, data, budget, deckIds } = req
  const allowed = allowedCardIds(deckIds, data, budget)
  if (body.cardId && !getCard(deps.db, body.cardId, user.id)) return 'card not found'
  const ids = body.cardId ? allowed.filter((id) => id === body.cardId) : allowed
  if (ids.length === 0) return undefined
  if (body.cardId) return getCard(deps.db, body.cardId, user.id)
  const byId = new Map(data.cards.map((c) => [c.id, c]))
  const ordered = ids.map((id) => byId.get(id)).filter((c): c is ServerCard => Boolean(c))
  return pickStudyCard(deps, user.id, ordered, data.srs)
}

function notFound(message: string): GuardError {
  return { status: 404, body: { error: message } }
}

function deckCards(data: LoadedCards, deckId: DeckId | undefined): ServerCard[] {
  return deckId ? data.cards.filter((c) => c.deckId === deckId) : data.cards
}

function deckCardIds(data: LoadedCards, deckId: DeckId | undefined): CardId[] {
  const rank = new Map<DeckId | null, number>()
  const fresh: { id: CardId; rank: number }[] = []
  const seen: CardId[] = []
  for (const card of deckCards(data, deckId)) {
    const at = rank.get(card.deckId) ?? 0
    rank.set(card.deckId, at + 1)
    if (data.srs.has(card.id)) seen.push(card.id)
    else fresh.push({ id: card.id, rank: at })
  }
  fresh.sort((a, b) => a.rank - b.rank)
  return [...fresh.map((f) => f.id), ...seen]
}

function budgetForDeck(
  deps: Deps,
  userId: UserId,
  cards: ServerCard[],
  data: LoadedCards,
  opts: { targeted: boolean; now: number },
): StudyBudget {
  const budget = studyBudget(deps.db, userId, opts.now, data)
  if (opts.targeted) return budget
  const next = pickStudyItem(deps, userId, cards, data.srs)
  if (!next || withinBudget(next.fresh, budget)) return budget
  raiseAllowance(deps.db, userId, next.fresh, budget)
  return studyBudget(deps.db, userId, opts.now, data)
}

function withinBudget(fresh: boolean, budget: StudyBudget): boolean {
  return fresh
    ? budget.newUnlimited || budget.newRemaining > 0
    : budget.reviewsUnlimited || budget.reviewsRemaining > 0
}

function raiseAllowance(db: Deps['db'], userId: UserId, fresh: boolean, budget: StudyBudget): void {
  bumpDailyExtra(
    db,
    userId,
    fresh
      ? { newExtra: allowanceGap(budget.newToday, budget.newPerDay) }
      : { reviewsExtra: allowanceGap(budget.reviewsToday, budget.maxReviewsPerDay) },
  )
}

function allowanceGap(used: number, limit: number): number {
  return Math.max(1, used - limit + 1)
}

function allowedCardIds(deckIds: CardId[], data: LoadedCards, budget: StudyBudget): CardId[] {
  const allowNew = budget.newUnlimited || budget.newRemaining > 0
  const allowReview = budget.reviewsUnlimited || budget.reviewsRemaining > 0
  return deckIds.filter((id) => (data.srs.has(id) ? allowReview : allowNew))
}

interface ServeCardReq {
  deps: Deps
  user: PublicUser
  body: NextBody
  prefs: StudyPrefs
  data: LoadedCards
  card: ServerCard
  lessonId?: string
}

async function serveCard(c: Context<AppEnv>, req: ServeCardReq) {
  fillTeaching(req)
  const card = req.card
  const ctx = await buildCtx(c, {
    deps: req.deps,
    user: req.user,
    card,
    data: req.data,
    prefs: req.prefs,
  })
  const instance = await serveDrill(drillRequest({ ...req, card }, ctx))
  if (typeof instance === 'string') return fail(c, 409, instance)
  noteIssued(req.user.id, instance)
  if (isUtterance(card)) enqueueListen(req.deps, req.user, card)
  return c.json(nextResponse(instance, req.lessonId ?? null))
}

function fillTeaching(req: ServeCardReq): void {
  const { card } = req
  if (req.body.exerciseId || req.data.srs.has(card.id)) return
  if (!needsGrammarTeaching(card)) return
  const known = [...knownWordsFor(req.deps.db, req.user.id, card.targetLang)]
  void plannerFor(req.deps, req.user.id)
    .then((planner) => {
      if (planner) fillGrammarTeaching(req.deps.db, req.user.id, card, planner, known)
    })
    .catch((err) => console.warn('[grammar] teaching fill failed:', (err as Error).message))
}

function drillRequest(req: ServeCardReq, ctx: ExerciseContext): DrillRequest {
  return {
    deps: req.deps,
    user: req.user,
    card: req.card,
    data: req.data,
    ctx,
    exerciseId: req.body.exerciseId,
    quiet: quietState(req.deps.db, req.user.id).active,
    disabled: new Set(req.prefs.disabledExercises),
  }
}

async function buildCtx(
  c: Context<AppEnv>,
  req: { deps: Deps; user: PublicUser; card: ServerCard; data: LoadedCards; prefs: StudyPrefs },
): Promise<ExerciseContext> {
  return {
    ...exerciseCtx(req.deps, req.user, req.card, {
      known: knownWordsFor(req.deps.db, req.user.id, req.card.targetLang, req.data),
      prefs: req.prefs,
      cardPool: req.data.cards,
      seen: metWords(req.deps, req.user, req.data, req.card),
      distractors: 3,
    }),
    judge: await judgeFor(c, req.card),
  }
}

function metWords(deps: Deps, user: SessionUser, data: LoadedCards, card: Card): string[] {
  const introduced = introducedCardIds(deps.db, user.id)
  const met = new Set(knownWordsFor(deps.db, user.id, card.targetLang, data))
  for (const c of data.cards) {
    if (c.targetLang !== card.targetLang) continue
    if (introduced.has(c.id) || data.srs.has(c.id)) met.add(c.back)
  }
  met.delete(card.back)
  return [...met]
}

function enqueueListen(deps: Deps, user: SessionUser, card: Card): void {
  deps.audio?.enqueue([{ userId: user.id, text: card.back, language: card.targetLang }])
}

interface DrillRequest {
  deps: Deps
  user: PublicUser
  card: ServerCard
  data: LoadedCards
  ctx: ExerciseContext
  exerciseId?: string
  quiet: boolean
  disabled: ReadonlySet<string>
}

async function serveDrill(req: DrillRequest): Promise<ExerciseInstance | string> {
  const { deps, user, card, ctx } = req
  const pick = { ctx, quiet: req.quiet, disabled: req.disabled }
  if (needsIntro(req)) {
    const intro = registry.get(INTRODUCE_ID)
    if (intro) return withSpeech(intro, ctx)
  }
  const def = req.exerciseId
    ? registry.get(req.exerciseId)
    : pickNextExercise(deps.db, user.id, card, ctx.learner, pick)
  if (!def) return noDrillMessage(req.disabled)
  const chosen = isBlocked(def, req)
    ? pickNextExercise(deps.db, user.id, card, ctx.learner, pick)
    : def
  if (!chosen) return noDrillMessage(req.disabled)
  return withSpeech(chosen, ctx)
}

async function withSpeech(
  def: ExerciseDef<unknown>,
  ctx: ExerciseContext,
): Promise<ExerciseInstance> {
  return { ...(await def.generate(ctx)), needsSpeech: Boolean(def.needsSpeech) }
}

function needsIntro(req: DrillRequest): boolean {
  if (req.exerciseId) return false
  const template = req.card.payload?.template
  const teachable = !template || template === 'vocab' || template === 'grammar'
  if (!teachable || req.data.srs.has(req.card.id)) return false
  return !introducedCardIds(req.deps.db, req.user.id).has(req.card.id)
}

function isBlocked(def: ExerciseDef<unknown>, req: DrillRequest): boolean {
  return (
    def.temporarilyDisabled ||
    !def.supports(req.card, req.ctx.learner) ||
    (req.quiet && def.modality === 'voice') ||
    req.disabled.has(def.id)
  )
}
