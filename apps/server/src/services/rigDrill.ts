import type { UserId } from '../ids'
import { addGatherLog, getRigState, setRigState, spendableCount } from '../db/repo'
import type { Db } from '../db/client'
import type { EventBus } from '../events'
import {
  MAX_LIVE_RIGS,
  capLiveRigs,
  extendRig,
  liveRigCount,
  newRig,
  rigXpPerCraft,
  type RigState,
} from '../game/idle'
import {
  ACTION_BY_ID,
  actionConsumes,
  actionExpected,
  actionOdds,
  actionRoll,
  bandLevelRequired,
  type ActionDef,
  type Cost,
} from '../game/skills'
import { distillPerCraft } from './distill'
import { consumeItems, grantItems } from './items'
import { atomic } from '../db/repo/helpers'
import { bandLevelMap } from './bands'
import { graceForDrill } from './idleEffects'
import { idleView, rigRecipe, settleRigs, type IdleRigView, type SettleReport } from './idle'

export interface DrillRigResult {
  gained: Cost[]
  consumed: Cost[]
  idle: IdleRigView | null
  xp: number
  rigsRunning: number
  maxLiveRigs: number
  stoppedRig: { actionId: string; name: string; skillId: string } | null
  graceUsed: boolean
  graceLeft: number
}

function completeActionTx(
  db: Db,
  bus: EventBus,
  userId: UserId,
  req: { actionId: string; now?: number; rand?: () => number; choiceId?: string },
): DrillRigResult {
  const now = req.now ?? Date.now()
  const report = settleRigs(db, bus, userId, now)
  const settledXp = xpTotal(report)
  const action = ACTION_BY_ID.get(req.actionId)
  if (!action) return noRigResult(report, settledXp, now)
  return drillAction({ db, bus, userId, action, now, report, settledXp, opts: req })
}

export const completeAction = atomic(completeActionTx)

function xpTotal(report: SettleReport): number {
  return [...report.xp.values()].reduce((n, v) => n + v, 0)
}

interface DrillReq {
  db: Db
  bus: EventBus
  userId: UserId
  action: ActionDef
  now: number
  report: SettleReport
  settledXp: number
  opts: { rand?: () => number; choiceId?: string }
}

function drillAction(req: DrillReq): DrillRigResult {
  const rand = req.opts.rand ?? Math.random
  const current = getRigState(req.db, req.userId, req.action.id) ?? newRig()
  const choiceId = req.opts.choiceId ?? (current.choice || undefined)
  const strike = drillStrike(req.db, req.bus, req.userId, {
    action: req.action,
    choiceId,
    rand,
    levels: req.report.progress.levels,
  })
  const power = machinable(req.action, choiceId) ? powerRig(req, current, choiceId) : null
  const stoppedRig = capAfterDrill(req.db, req.userId, req.report.rigs, req.action.id, req.now)
  return drillResult(req, strike, power, stoppedRig)
}

function noRigResult(report: SettleReport, settledXp: number, now: number): DrillRigResult {
  return {
    gained: report.gained,
    consumed: report.spent,
    idle: null,
    xp: settledXp,
    rigsRunning: liveRigCount(report.rigs, now),
    maxLiveRigs: MAX_LIVE_RIGS,
    stoppedRig: null,
    graceUsed: false,
    graceLeft: 0,
  }
}

const NO_STRIKE: DrillStrike = { gained: [], spent: [] }

interface StrikeReq {
  action: ActionDef
  choiceId?: string
  rand: () => number
  levels: Map<string, number>
}

function drillStrike(db: Db, bus: EventBus, userId: UserId, req: StrikeReq): DrillStrike {
  const spent = actionConsumes(req.action, req.choiceId)
  if (spent.some((c) => spendableCount(db, userId, c.item) < c.count)) return NO_STRIKE
  const chance = actionOdds(req.action, req.choiceId, req.levels.get(req.action.id) ?? 1)
  const hit = chance >= 1 || req.rand() < chance
  const gained = hit
    ? grantItems(db, bus, userId, {
        actionId: req.action.id,
        costs: actionRoll(req.action, req.choiceId, req.rand),
      })
    : []
  if (spent.length) consumeItems(db, bus, userId, spent)
  return { gained, spent }
}

interface PowerOutcome {
  powered: RigState
  graceUsed: boolean
  graceLeft: number
}

function powerRig(req: DrillReq, current: RigState, choiceId?: string): PowerOutcome {
  const grace = graceForDrill(req.db, req.userId, req.now)
  const state = { ...current, settledAt: req.now, choice: choiceId ?? '' }
  const powered = extendRig(state, req.now, grace.multiplier)
  setRigState(req.db, req.userId, req.action.id, powered)
  addGatherLog(req.db, req.userId, req.action.id, powered.completions)
  req.report.rigs.set(req.action.id, powered)
  return { powered, graceUsed: grace.used, graceLeft: grace.left }
}

function capAfterDrill(
  db: Db,
  userId: UserId,
  rigs: Map<string, RigState>,
  actionId: string,
  now: number,
): DrillRigResult['stoppedRig'] {
  const stopped = capLiveRigs(rigs, now, [actionId])
  for (const id of stopped) setRigState(db, userId, id, rigs.get(id)!)
  const action = stopped[0] ? ACTION_BY_ID.get(stopped[0]) : undefined
  return action ? { actionId: action.id, name: action.name, skillId: action.skillId } : null
}

interface DrillStrike {
  gained: Cost[]
  spent: Cost[]
}

function machinable(action: ActionDef, choiceId?: string): boolean {
  if (action.id === 'distill') return true
  return actionConsumes(action, choiceId).length > 0 || actionExpected(action, choiceId).length > 0
}

function drillResult(
  req: DrillReq,
  strike: DrillStrike,
  power: PowerOutcome | null,
  stoppedRig: DrillRigResult['stoppedRig'],
): DrillRigResult {
  const powered = power?.powered ?? null
  return {
    gained: mergeCosts(req.report.gained, strike.gained),
    consumed: mergeCosts(req.report.spent, strike.spent),
    idle: drillIdle(req, powered),
    xp: req.settledXp,
    rigsRunning: liveRigCount(req.report.rigs, req.now),
    maxLiveRigs: MAX_LIVE_RIGS,
    stoppedRig,
    graceUsed: power?.graceUsed ?? false,
    graceLeft: power?.graceLeft ?? 0,
  }
}

function drillIdle(req: DrillReq, powered: RigState | null): IdleRigView | null {
  if (!powered) return null
  const perCraft = req.action.id === 'distill' ? distillPerCraft(req.db, req.userId) : undefined
  const recipe = rigRecipe(req.action, powered.choice || undefined, req.report.progress)
  const rate = perCraft ?? rigXpPerCraft(req.action, powered.choice)
  return idleView(powered, req.action, req.now, recipe, rate)
}

function stopRigTx(
  db: Db,
  bus: EventBus,
  userId: UserId,
  actionId: string,
  now = Date.now(),
): boolean {
  const report = settleRigs(db, bus, userId, now)
  const rig = report.rigs.get(actionId)
  if (!rig || rig.runEndsAt <= now) return false
  setRigState(db, userId, actionId, { ...rig, runEndsAt: 0, settledAt: now })
  return true
}

export const stopRig = atomic(stopRigTx)

function setRigChoiceTx(
  db: Db,
  bus: EventBus,
  userId: UserId,
  pick: { actionId: string; choiceId: string },
): boolean {
  const { actionId, choiceId } = pick
  const action = ACTION_BY_ID.get(actionId)
  if (!action?.choices?.length) return false
  if (!action.choices.some((c) => c.id === choiceId)) return false
  const bandLevel = action.band ? (bandLevelMap(db, userId).get(action.band) ?? 1) : 1
  if (bandLevelRequired(action, choiceId) > bandLevel) return false
  const current = settleRigs(db, bus, userId).rigs.get(actionId) ?? newRig()
  setRigState(db, userId, actionId, { ...current, choice: choiceId })
  return true
}

export const setRigChoice = atomic(setRigChoiceTx)

function mergeCosts(...lists: Cost[][]): Cost[] {
  const out = new Map<string, number>()
  for (const list of lists) for (const c of list) out.set(c.item, (out.get(c.item) ?? 0) + c.count)
  return [...out].map(([item, count]) => ({ item, count })).filter((c) => c.count > 0)
}
