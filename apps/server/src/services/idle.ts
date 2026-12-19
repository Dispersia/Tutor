import type { UserId } from '../ids'
import {
  addItems,
  listEquipment,
  listInventory,
  listRigStates,
  setRigState,
  type HaulEvent,
} from '../db/repo'
import type { Db } from '../db/client'
import type { EventBus } from '../events'
import {
  IDLE,
  SETTLE_ORDER,
  actionSpeed,
  capLiveRigs,
  rigIntervalSec,
  rigRunFill,
  rigRunFull,
  rigRunSec,
  rigXpPerCraft,
  settleRig,
  wholeXp,
  type RigRecipe,
  type RigSettle,
  type RigState,
} from '../game/idle'
import { rigYields, type RigYield } from '@tutor/core'
import { applyLuckyProc, recordAwayHaul } from './idleEffects'
import {
  actionConsumes,
  actionExpected,
  actionOdds,
  type ActionDef,
  type Cost,
} from '../game/skills'
import { distillBurn, getDistillConfig } from './distill'
import { awardAllXp, loadProgress, type ProgressCtx } from './progress'
import { inTransaction } from '../db/repo/helpers'

export interface IdleRigView {
  actionId: string
  completions: number
  active: boolean
  runEndsAt: number
  runStartedAt: number
  secondsLeft: number
  runSec: number
  maxRunSec: number
  runFullAtCompletions: number
  runProgress: number
  maxed: boolean
  intervalSec: number
  crafts: number
  xpPerCraft: number
  produces: RigYield[]
  consumes: Cost[]
  choice: string
}

export interface SettleReport {
  gained: Cost[]
  spent: Cost[]
  xp: Map<string, number>
  awards: Map<string, number>
  levelUps: { actionId: string; level: number }[]
  events: HaulEvent[]
  rigs: Map<string, RigState>
  progress: ProgressCtx
}

export function idleView(
  rig: RigState,
  action: ActionDef,
  now: number,
  recipe: RigRecipe,
  xpPerCraft: number = IDLE.xpPerCraft,
): IdleRigView {
  return {
    actionId: action.id,
    completions: rig.completions,
    ...rigClock(rig, action, now, recipe.speed ?? actionSpeed(action)),
    crafts: rig.crafts,
    xpPerCraft,
    produces: rigYields(recipe.produces ?? [], recipe, rig.remainder),
    consumes: recipe.consumes ?? [],
    choice: rig.choice ?? '',
  }
}

function rigClock(rig: RigState, action: ActionDef, now: number, speed: number) {
  const secondsLeft = Math.max(0, Math.round((rig.runEndsAt - now) / 1000))
  return {
    active: rig.runEndsAt > now,
    runEndsAt: rig.runEndsAt,
    runStartedAt: rig.runStartedAt,
    secondsLeft,
    runSec: Math.round(rigRunSec(rig.completions)),
    maxRunSec: IDLE.maxRunSec,
    runFullAtCompletions: IDLE.runFullAtCompletions,
    runProgress: rigRunFill(secondsLeft),
    maxed: rigRunFull(secondsLeft),
    intervalSec: rigIntervalSec(rig.completions, action.tier, speed),
  }
}

export function settleRigs(
  db: Db,
  bus: EventBus,
  userId: UserId,
  now = Date.now(),
  progress?: ProgressCtx,
): SettleReport {
  return inTransaction(db, (tx) => settleRigsTx(tx, bus, userId, now, progress))
}

function settleRigsTx(
  db: Db,
  bus: EventBus,
  userId: UserId,
  now: number,
  pre?: ProgressCtx,
): SettleReport {
  const bank = inventoryMap(db, userId)
  const before = new Map(bank)
  const rigs = listRigStates(db, userId)
  const progress = pre ?? loadProgress(db, userId)
  const totals = settleEach({ db, bus, userId, now, progress, bank, rigs })
  capAndPersist(db, userId, rigs, now)
  writeBank(db, userId, bank, before)
  return finishSettle({ db, bus, userId, now, totals, progress, rigs })
}

interface FinishArgs {
  db: Db
  bus: EventBus
  userId: UserId
  now: number
  totals: SettleTotals
  progress: ProgressCtx
  rigs: Map<string, RigState>
}

function finishSettle(a: FinishArgs): SettleReport {
  const gained = toCosts(a.totals.produced)
  const spent = toCosts(a.totals.consumed)
  const awards = awardAllXp(a.db, a.bus, a.userId, a.totals.xp, a.progress)
  recordAwayHaul(a.db, a.userId, { totals: a.totals, awards, now: a.now })
  if (gained.length || spent.length) {
    a.bus.emit('idle.settled', { userId: a.userId, gained, spent })
  }
  return {
    gained,
    spent,
    xp: a.totals.xp,
    awards: awards.xp,
    levelUps: awards.levelUps,
    events: a.totals.events,
    rigs: a.rigs,
    progress: a.progress,
  }
}

function inventoryMap(db: Db, userId: UserId): Map<string, number> {
  const bank = new Map<string, number>()
  const worn = new Map<string, number>()
  for (const e of listEquipment(db, userId)) worn.set(e.itemId, (worn.get(e.itemId) ?? 0) + 1)
  for (const r of listInventory(db, userId)) bank.set(r.itemId, r.count - (worn.get(r.itemId) ?? 0))
  return bank
}

interface SettleCtx {
  db: Db
  bus: EventBus
  userId: UserId
  now: number
  progress: ProgressCtx
  bank: Map<string, number>
  rigs: Map<string, RigState>
}

interface SettleTotals {
  produced: Record<string, number>
  consumed: Record<string, number>
  xp: Map<string, number>
  awayMs: number
  events: HaulEvent[]
}

function settleEach(ctx: SettleCtx): SettleTotals {
  const totals: SettleTotals = { produced: {}, consumed: {}, xp: new Map(), awayMs: 0, events: [] }
  for (const action of SETTLE_ORDER) settleOne(ctx, action, totals)
  return totals
}

function settleOne(ctx: SettleCtx, action: ActionDef, totals: SettleTotals): void {
  const rig = ctx.rigs.get(action.id)
  if (!rig) return
  const outcome =
    action.id === 'distill' ? distillOutcome(ctx, rig, action) : recipeOutcome(ctx, rig, action)
  addLuckyProc(ctx, rig, action.id, outcome, totals)
  persistRig(ctx, action.id, rig, outcome.settle)
  mergeInto(totals.produced, outcome.settle.produced)
  mergeInto(totals.consumed, outcome.settle.consumed)
  totals.awayMs = Math.max(totals.awayMs, Math.round(outcome.settle.creditedSec * 1000))
  if (outcome.xp > 0) totals.xp.set(action.id, outcome.xp)
}

function addLuckyProc(
  ctx: SettleCtx,
  rig: RigState,
  actionId: string,
  outcome: Outcome,
  totals: SettleTotals,
): void {
  applyLuckyProc({
    userId: ctx.userId,
    actionId,
    from: rig.settledAt,
    to: ctx.now,
    settle: outcome.settle,
    bank: ctx.bank,
    events: totals.events,
    emit: (item, count) => {
      ctx.bus.emit('item.gained', { userId: ctx.userId, itemId: item, count })
    },
  })
}

interface Outcome {
  settle: RigSettle
  xp: number
}

function recipeOutcome(ctx: SettleCtx, rig: RigState, action: ActionDef): Outcome {
  const choiceId = rig.choice || undefined
  const recipe = rigRecipe(action, choiceId, ctx.progress)
  const settle = settleRig(rig, recipe, ctx.bank, ctx.now)
  const rate = rigXpPerCraft(action, choiceId)
  return { settle, xp: wholeXp(settle.state, settle.crafted, rate) }
}

function distillOutcome(ctx: SettleCtx, rig: RigState, action: ActionDef): Outcome {
  const config = getDistillConfig(ctx.db, ctx.userId)
  return distillBurn(rig, action.tier, ctx.bank, config, ctx.now)
}

function persistRig(ctx: SettleCtx, actionId: string, rig: RigState, settle: RigSettle): void {
  const ranInWindow = rig.runEndsAt > rig.settledAt
  if (ranInWindow || settle.creditedSec > 0 || settle.state.runEndsAt !== rig.runEndsAt) {
    setRigState(ctx.db, ctx.userId, actionId, settle.state)
    ctx.rigs.set(actionId, settle.state)
  }
}

function mergeInto(into: Record<string, number>, from: Record<string, number>): void {
  for (const [item, n] of Object.entries(from)) into[item] = (into[item] ?? 0) + n
}

export function rigRecipe(
  action: ActionDef,
  choiceId: string | undefined,
  progress: ProgressCtx,
): RigRecipe {
  const { bonuses, levels } = progress
  const tool = progress.tools.get(action.skillId)
  const toolScale = Math.max(0.2, 1 - (tool?.speed ?? 0))
  return {
    produces: actionExpected(action, choiceId),
    consumes: actionConsumes(action, choiceId),
    tier: action.tier,
    speed: actionSpeed(action) * toolScale,
    yieldBonus: bonuses.yield(action.id) + bonuses.double(action.id) + (tool?.yield ?? 0),
    itemBonus: { coins: bonuses.coins(action.id) },
    successChance: actionOdds(action, choiceId, levels.get(action.id) ?? 1),
  }
}

function capAndPersist(db: Db, userId: UserId, rigs: Map<string, RigState>, now: number): void {
  for (const id of capLiveRigs(rigs, now)) setRigState(db, userId, id, rigs.get(id)!)
}

function writeBank(
  db: Db,
  userId: UserId,
  bank: Map<string, number>,
  before: Map<string, number>,
): void {
  for (const [item, count] of bank) {
    const delta = count - (before.get(item) ?? 0)
    if (delta !== 0) addItems(db, userId, item, delta)
  }
}

function toCosts(map: Record<string, number>): Cost[] {
  return Object.entries(map)
    .filter(([, n]) => n > 0)
    .map(([item, count]) => ({ item, count }))
}
