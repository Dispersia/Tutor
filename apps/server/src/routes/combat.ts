import { toCardId, type UserId, type CardId } from '../ids'
import type { GradeResult } from '@tutor/core'
import type { Context } from 'hono'
import {
  appendEncounterHistory,
  clearCombatMiss,
  clearEncounter,
  countScheduledCards,
  encounterHistory,
  getEncounter,
  recordCombatMiss,
  setPlayerHp,
  type PublicUser,
} from '../db/repo'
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
  loadPlayerCombat,
  loadProgress,
  startEncounter,
  summary,
} from '../services'
import { judgeFor } from './practice/judge'
import { fail } from './errors'
import type { App, AppEnv, Deps } from '../context'
import { bool, idField, jsonBody, str } from './body'
import {
  buildReviewDrill,
  drillEnv,
  gradeReviewHit,
  resolveHitTarget,
  reviewDrillLog,
  type DrillEnv,
  type HitTarget,
} from './reviewDrill'

type PlayerCombat = ReturnType<typeof loadPlayerCombat>
type MonsterRow = NonNullable<ReturnType<typeof getEncounter>>

function envFor(deps: Deps, userId: UserId): DrillEnv {
  return drillEnv(deps, userId, combatQuiet(deps.db, userId))
}

async function currentDrill(deps: Deps, user: PublicUser, env: DrillEnv) {
  const exclude = new Set(encounterHistory(deps.db, user.id).map((h) => toCardId(h.cardId)))
  return buildReviewDrill({ deps, user, env, exclude })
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
  const drill = view ? await currentDrill(deps, user, envFor(deps, user.id)) : null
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
  const drill = await currentDrill(deps, user, envFor(deps, user.id))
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

type HitTargetOk = Extract<HitTarget, { card: unknown }>

async function gradeCombatHit(
  c: Context<AppEnv>,
  target: HitTargetOk,
  body: HitBody,
  env: DrillEnv,
) {
  const deps = c.get('deps')
  const user = c.get('user')!
  return gradeReviewHit({
    deps,
    user,
    card: target.card,
    def: target.def,
    body,
    judge: await judgeFor(c, target.card),
    env,
    timeoutText: 'Out of time — the monster strikes.',
  })
}

async function hitCombat(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const body = readHit(await jsonBody(c))
  const target = resolveHitTarget(deps, user, body)
  if ('status' in target) return fail(c, target.status, target.error)
  const env = envFor(deps, user.id)
  const graded = await gradeCombatHit(c, target, body, env)
  const history = appendEncounterHistory(deps.db, user.id, reviewDrillLog(target.card, graded))
  const hit = combatResolve(deps.db, deps.events, user.id, graded.result.correct)
  if (!hit) return fail(c, 409, 'no active encounter')
  recordHitCounters(deps.db, user.id, target.card.id, graded.result.correct, hit.outcome)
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

async function nextHitDrill(
  deps: Deps,
  user: PublicUser,
  hit: NonNullable<ReturnType<typeof combatResolve>>,
  view: EncounterView,
  env: DrillEnv,
) {
  if (hit.outcome !== 'ongoing' || !view) return null
  return (await currentDrill(deps, user, env))?.instance ?? null
}
