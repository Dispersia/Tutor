import { toCardId, type UserId, type CardId } from '../ids'
import type { ExerciseContext, ExerciseInstance, GradeResult } from '@tutor/core'
import type { Context } from 'hono'
import {
  appendEncounterHistory,
  clearCombatMiss,
  clearEncounter,
  encounterHistory,
  getCard,
  countScheduledCards,
  getEncounter,
  listRecentCombatMisses,
  recordCombatMiss,
  setPlayerHp,
  type PublicUser,
  type ServerCard,
} from '../db/repo'
import { answerText, registry } from '../exercises'
import { isUtterance } from '../exercises/payload'
import {
  CONTRACTS,
  MONSTERS,
  MONSTER_BY_ID,
  type CombatDrillLog,
  type MonsterDef,
} from '../game/combat'
import {
  bumpTodayCounter,
  combatLevel,
  combatQuiet,
  combatResolve,
  currentHp,
  DEFEAT_HP,
  loadLearnerData,
  loadPlayerCombat,
  loadProgress,
  knownWordsFor,
  startEncounter,
  summary,
  type LoadedCards,
} from '../services'
import { readStudyPrefs, type StudyPrefs } from '../services/study'
import {
  exerciseCtx,
  pickNextExercise,
  pickReviewCard,
  readingMap,
  studyDeckId,
  type SessionUser,
} from './practice'
import { fits } from './practice/grade'
import { explainWrong } from './practice'
import { judgeFor } from './practice/judge'
import { noteIssued, wasIssued } from './practice/issued'
import { fail, NOT_ISSUED_MESSAGE } from './errors'
import type { App, AppEnv, Deps } from '../context'
import { idField, bool, jsonBody, str } from './body'

type PlayerCombat = ReturnType<typeof loadPlayerCombat>
type MonsterRow = NonNullable<ReturnType<typeof getEncounter>>

interface DrillEnv {
  prefs: StudyPrefs
  data: LoadedCards
  quiet: boolean
}

function drillEnv(deps: Deps, userId: UserId): DrillEnv {
  return {
    prefs: readStudyPrefs(deps.db, userId),
    data: loadLearnerData(deps.db, userId),
    quiet: combatQuiet(deps.db, userId),
  }
}

function drillContext(deps: Deps, user: SessionUser, card: ServerCard, env: DrillEnv) {
  return exerciseCtx(deps, user, card, {
    known: knownWordsFor(deps.db, user.id, card.targetLang, env.data),
    prefs: env.prefs,
    readings: readingMap(deps.db, user.id, card.targetLang, env.data.cards),
    distractors: 3,
  })
}

function reviewPriority(deps: Deps, userId: UserId): Set<CardId> {
  return new Set(listRecentCombatMisses(deps.db, userId, Date.now() - 24 * 3600 * 1000))
}

function nextReviewCard(deps: Deps, user: SessionUser, env: DrillEnv) {
  const drilled = new Set(encounterHistory(deps.db, user.id).map((h) => toCardId(h.cardId)))
  return pickReviewCard({
    deps,
    userId: user.id,
    deckId: studyDeckId(deps, user.id),
    loaded: env.data,
    exclude: drilled,
    priority: reviewPriority(deps, user.id),
  })
}

async function buildDrill(deps: Deps, user: SessionUser, env: DrillEnv) {
  const card = nextReviewCard(deps, user, env)
  if (!card) return null
  const ctx = drillContext(deps, user, card, env)
  const def = pickNextExercise(deps.db, user.id, card, ctx.learner, {
    ctx,
    quiet: env.quiet,
    disabled: new Set(env.prefs.disabledExercises),
  })
  if (!def) return null
  const instance = await def.generate(ctx)
  noteIssued(user.id, instance)
  return { instance: { ...instance, sentence: isUtterance(card) }, card }
}

function countReviewCards(deps: Deps, userId: UserId): number {
  return countScheduledCards(deps.db, userId)
}

function encounterView(deps: Deps, userId: UserId, levels?: Map<string, number>) {
  const enc = getEncounter(deps.db, userId)
  if (!enc) return null
  const monster = MONSTER_BY_ID.get(enc.monsterId)
  const maxHp = enc.playerMaxHp || loadPlayerCombat(deps.db, userId, levels).maxHp
  return { ...encounterCore(enc, monster), playerMaxHp: maxHp }
}

function encounterCore(enc: MonsterRow, monster: MonsterDef | undefined) {
  const monsterMaxHp = enc.monsterMaxHp || monster?.hp || enc.monsterHp
  return {
    monsterId: enc.monsterId,
    monsterName: monster?.name ?? enc.monsterId,
    monsterIcon: monster?.icon ?? '👾',
    monsterHp: enc.monsterHp,
    monsterMaxHp,
    monsterDamage: enc.monsterDamage || monster?.damage || 0,
    monsterLevel: enc.monsterLevel || monster?.level || 1,
    xpReward: enc.xpReward || monster?.xp || 0,
    playerHp: enc.playerHp,
    potionId: enc.potionId,
    foodEaten: enc.foodEaten,
    totalDamage: enc.totalDamage,
    xpEarned: enc.xpEarned,
    enrage: enc.enrage ?? 0,
    ...contractState(enc, monster, monsterMaxHp),
  }
}

function contractState(enc: MonsterRow, monster: MonsterDef | undefined, maxHp: number) {
  const frenzied =
    monster?.frenzyAt !== undefined &&
    enc.monsterHp > 0 &&
    enc.monsterHp <= maxHp * monster.frenzyAt
  return { contract: enc.contract || 'standard', frenzied }
}

type EncounterView = ReturnType<typeof encounterView>

function playerView(deps: Deps, userId: UserId, player: PlayerCombat, level: number) {
  return {
    skill: player.skill,
    combatStyle: player.combatStyle,
    maxHp: player.maxHp,
    hp: currentHp(deps.db, userId, player.maxHp),
    armour: player.armour,
    weaponPower: player.weaponPower,
    power: player.power,
    stats: player.stats,
    crit: player.crit,
    haste: player.haste,
    mastery: player.mastery,
    lifesteal: player.lifesteal,
    gearScore: player.gearScore,
    setBonuses: player.setBonuses,
    level,
  }
}

export function registerCombat(app: App) {
  app.get('/api/combat', (c) => combatBoard(c))
  app.post('/api/combat/start', (c) => startCombat(c))
  app.post('/api/combat/leave', (c) => leaveCombat(c))
  app.post('/api/combat/hit', (c) => hitCombat(c))
}

async function combatBoard(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const progress = loadProgress(deps.db, user.id)
  const player = loadPlayerCombat(deps.db, user.id, progress.levels)
  const level = combatLevel(deps.db, user.id, progress.levels)
  const view = encounterView(deps, user.id, progress.levels)
  const drill = view ? await buildDrill(deps, user, drillEnv(deps, user.id)) : null
  return c.json({
    monsters: MONSTERS,
    contracts: CONTRACTS,
    player: playerView(deps, user.id, player, level),
    reviewCount: countReviewCards(deps, user.id),
    encounter: view,
    instance: drill?.instance ?? null,
    history: encounterHistory(deps.db, user.id),
  })
}

async function startCombat(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const body = await jsonBody(c)
  const monsterId = str(body, 'monsterId')
  const contract = str(body, 'contract') || 'standard'
  if (!monsterId) return fail(c, 400, 'monsterId required')
  if (countReviewCards(deps, user.id) === 0) {
    return fail(c, 409, 'review some cards in practice before you fight')
  }
  const res = startEncounter(deps.db, deps.events, user.id, monsterId, contract)
  if (!res.ok) return fail(c, startStatus(res.error), res.error)
  return beginFight(c, deps, user, res)
}

function startStatus(error: string): 404 | 409 | 400 {
  if (error === 'unknown monster') return 404
  if (error === 'unknown contract') return 400
  return 409
}

async function beginFight(
  c: Context<AppEnv>,
  deps: Deps,
  user: PublicUser,
  res: NonNullable<ReturnType<typeof startEncounter>> & { ok: true },
) {
  const drill = await buildDrill(deps, user, drillEnv(deps, user.id))
  if (!drill) {
    clearEncounter(deps.db, user.id)
    return fail(c, 409, 'no review cards for this fight')
  }
  return c.json({
    monster: res.monster,
    encounter: encounterView(deps, user.id),
    instance: drill.instance,
    drank: res.drank,
  })
}

function leaveCombat(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const enc = getEncounter(deps.db, user.id)
  if (enc) setPlayerHp(deps.db, user.id, Math.max(DEFEAT_HP, enc.playerHp))
  clearEncounter(deps.db, user.id)
  return c.json({ encounter: null })
}

interface HitBody {
  exerciseId?: string
  cardId?: CardId
  answer?: unknown
  timedOut?: boolean
}

function readHit(body: Record<string, unknown>): HitBody {
  return {
    exerciseId: str(body, 'exerciseId'),
    cardId: idField(body, 'cardId', toCardId),
    answer: body.answer,
    timedOut: bool(body, 'timedOut'),
  }
}

async function hitCombat(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const body = readHit(await jsonBody(c))
  const card = body.cardId ? getCard(deps.db, body.cardId, user.id) : undefined
  if (!card) return fail(c, 404, 'card not found')
  const def = body.exerciseId ? registry.get(body.exerciseId) : undefined
  if (!def) return fail(c, 404, 'exercise not found')
  if (!fits(def, card, user)) return fail(c, 400, 'that exercise does not fit this card')
  if (!wasIssued(user.id, card.id, def.id)) return fail(c, 409, NOT_ISSUED_MESSAGE)
  const env = drillEnv(deps, user.id)
  const judge = await judgeFor(c, card)
  const graded = await gradeHit({ deps, user, card, def, body, judge }, env)
  const history = appendEncounterHistory(deps.db, user.id, drillLog(card, graded))
  const hit = combatResolve(deps.db, deps.events, user.id, graded.result.correct)
  if (!hit) return fail(c, 409, 'no active encounter')
  recordHitCounters(deps.db, user.id, card.id, graded.result.correct, hit.outcome)
  return finishHit(c, deps, user, { result: graded.result, hit, history }, env)
}

function recordHitCounters(
  db: Deps['db'],
  userId: UserId,
  cardId: CardId,
  correct: boolean,
  outcome: 'ongoing' | 'won' | 'lost',
): void {
  bumpTodayCounter(db, userId, 'drills', 1)
  if (correct) bumpTodayCounter(db, userId, 'correct', 1)
  if (outcome === 'won') bumpTodayCounter(db, userId, 'wins', 1)
  if (correct) clearCombatMiss(db, userId, cardId)
  else recordCombatMiss(db, userId, cardId)
}

interface HitSettled {
  result: GradeResult & { xp?: number }
  hit: NonNullable<ReturnType<typeof combatResolve>>
  history: CombatDrillLog[]
}

async function finishHit(
  c: Context<AppEnv>,
  deps: Deps,
  user: PublicUser,
  settled: HitSettled,
  env: DrillEnv,
) {
  const view = encounterView(deps, user.id)
  return c.json({
    ...settled,
    encounter: view,
    instance: await nextHitDrill(deps, user, settled.hit, view, env),
    stats: summary(deps.db, user.id),
  })
}

interface GradeHit {
  deps: Deps
  user: PublicUser
  card: NonNullable<ReturnType<typeof getCard>>
  def: NonNullable<ReturnType<typeof registry.get>>
  body: HitBody
  judge?: ExerciseContext['judge']
}

interface Graded {
  result: GradeResult & { xp?: number }
  instance: ExerciseInstance
}

async function gradeHit(hit: GradeHit, env: DrillEnv): Promise<Graded> {
  const ctx: ExerciseContext = {
    ...drillContext(hit.deps, hit.user, hit.card, env),
    judge: hit.judge,
  }
  const instance = await hit.def.generate(ctx)
  const raw: GradeResult & { xp?: number } = hit.body.timedOut
    ? { score: 0, correct: false, feedback: 'Out of time — the monster strikes.', xp: 0 }
    : await hit.def.grade(ctx, instance, hit.body.answer)
  const answer = answerText(hit.body.answer)
  const explained = await explainWrong({ ctx, instance, result: raw, answer })
  const result: GradeResult & { xp?: number } = { ...explained, xp: raw.xp }
  if (answer) result.answer = answer
  return { result, instance }
}

function drillLog(card: ServerCard, graded: Graded): CombatDrillLog {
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

async function nextHitDrill(
  deps: Deps,
  user: PublicUser,
  hit: NonNullable<ReturnType<typeof combatResolve>>,
  view: EncounterView,
  env: DrillEnv,
) {
  if (hit.outcome !== 'ongoing' || !view) return null
  return (await buildDrill(deps, user, env))?.instance ?? null
}
