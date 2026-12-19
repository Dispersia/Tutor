import type { UserId } from '../ids'
import {
  getActionXp,
  getGearInstance,
  listActionProgress,
  listEquipment,
  setActionXp,
} from '../db/repo'
import type { Db } from '../db/client'
import type { EventBus } from '../events'
import { computeBonuses, type Bonuses } from '../game/modifiers'
import {
  ACTION_BY_ID,
  actionLevelInfo,
  actionsForSkill,
  ENCHANT_BY_ID,
  ITEM_BY_ID,
  skillLevelOf as meanSkillLevel,
  type ActionDef,
  type SkillId,
} from '../game/skills'

function actionLevelMap(db: Db, userId: UserId): Map<string, number> {
  return new Map(
    listActionProgress(db, userId).map((r) => [r.actionId, actionLevelInfo(r.xp).level]),
  )
}

export interface ToolBonus {
  speed: number
  yield: number
}

export interface ProgressCtx {
  levels: Map<string, number>
  bonuses: Bonuses
  tools: Map<SkillId, ToolBonus>
}

function enchantIds(json: string | null | undefined): string[] {
  if (!json) return []
  try {
    const raw = JSON.parse(json) as unknown
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

function addToolBonus(map: Map<SkillId, ToolBonus>, skill: SkillId, speed: number, yieldB: number) {
  const cur = map.get(skill) ?? { speed: 0, yield: 0 }
  map.set(skill, { speed: cur.speed + speed, yield: cur.yield + yieldB })
}

function toolEnchant(
  db: Db,
  userId: UserId,
  instanceId: string | null | undefined,
): { speed: number; yield: number } {
  if (!instanceId) return { speed: 0, yield: 0 }
  const instance = getGearInstance(db, userId, instanceId as Parameters<typeof getGearInstance>[2])
  let speed = 0
  let yieldB = 0
  for (const id of enchantIds(instance?.enchantJson)) {
    const effect = ENCHANT_BY_ID.get(id)?.tool
    if (!effect) continue
    if (effect.kind === 'speed') speed += effect.value
    else yieldB += effect.value
  }
  return { speed, yield: yieldB }
}

export function loadToolBonuses(db: Db, userId: UserId): Map<SkillId, ToolBonus> {
  const out = new Map<SkillId, ToolBonus>()
  for (const row of listEquipment(db, userId)) {
    if (row.slot !== 'tool') continue
    const base = ITEM_BY_ID.get(row.itemId)?.tool
    if (!base) continue
    const ench = toolEnchant(db, userId, row.instanceId)
    addToolBonus(out, base.skill, base.speed + ench.speed, base.yield + ench.yield)
  }
  return out
}

export function loadProgress(db: Db, userId: UserId): ProgressCtx {
  const levels = actionLevelMap(db, userId)
  return {
    levels,
    bonuses: aggregateBonuses(db, userId, levels),
    tools: loadToolBonuses(db, userId),
  }
}

export function skillLevelOf(
  db: Db,
  userId: UserId,
  skillId: SkillId,
  levels?: Map<string, number>,
): number {
  return meanSkillLevel(skillId, levels ?? actionLevelMap(db, userId))
}

export function primaryActionId(skillId: SkillId): string {
  return actionsForSkill(skillId)[0]!.id
}

export interface AllXpAwards {
  xp: Map<string, number>
  levelUps: { actionId: string; level: number }[]
}

export function awardAllXp(
  db: Db,
  bus: EventBus,
  userId: UserId,
  totals: Map<string, number>,
  ctx: ProgressCtx,
): AllXpAwards {
  const xp = new Map<string, number>()
  const levelUps: { actionId: string; level: number }[] = []
  for (const [actionId, amount] of totals) {
    const award = awardActionXp(db, bus, userId, { actionId, amount, ctx })
    xp.set(actionId, award.xp)
    if (award.leveledUp) levelUps.push({ actionId, level: award.level })
  }
  return { xp, levelUps }
}

export function aggregateBonuses(db: Db, userId: UserId, levels?: Map<string, number>): Bonuses {
  return computeBonuses(levels ?? actionLevelMap(db, userId))
}

export interface ActionAward {
  actionId: string
  skillId: SkillId
  xp: number
  level: number
  skillLevel: number
  leveledUp: boolean
  gained: number
}

export interface XpAward {
  actionId: string
  amount: number
  ctx?: ProgressCtx
}

export function awardActionXp(db: Db, bus: EventBus, userId: UserId, award: XpAward): ActionAward {
  const { actionId, amount, ctx } = award
  const action = ACTION_BY_ID.get(actionId)!
  const levels = ctx?.levels ?? actionLevelMap(db, userId)
  const bonuses = ctx?.bonuses ?? aggregateBonuses(db, userId, levels)
  const beforeXp = getActionXp(db, userId, actionId)
  const gained = Math.max(0, Math.round(amount * (1 + bonuses.xp(actionId) + bonuses.globalXp)))
  const credited = creditXp(db, bus, { userId, actionId, action, beforeXp, gained, levels })
  return { actionId, skillId: action.skillId, gained, ...credited }
}

interface CreditReq {
  userId: UserId
  actionId: string
  action: ActionDef
  beforeXp: number
  gained: number
  levels: Map<string, number>
}

function creditXp(db: Db, bus: EventBus, req: CreditReq) {
  const { userId, actionId, action, beforeXp, gained, levels } = req
  const xp = beforeXp + gained
  const info = actionLevelInfo(xp)
  const before = actionLevelInfo(beforeXp).level
  setActionXp(db, userId, actionId, xp, info.level)
  levels.set(actionId, info.level)
  const skillLevel = skillLevelOf(db, userId, action.skillId, levels)
  emitXp({ bus, userId, action, actionId, gained, xp, level: info.level })
  const leveledUp = info.level > before
  if (leveledUp) emitLevelUp({ bus, userId, action, level: info.level })
  return { xp, level: info.level, skillLevel, leveledUp }
}

interface XpEvent {
  bus: EventBus
  userId: UserId
  action: ActionDef
  actionId: string
  gained: number
  xp: number
  level: number
}

function emitXp(e: XpEvent): void {
  e.bus.emit('skill.xp', {
    userId: e.userId,
    actionId: e.actionId,
    skillId: e.action.skillId,
    amount: e.gained,
    xp: e.xp,
    level: e.level,
  })
}

interface LevelUp {
  bus: EventBus
  userId: UserId
  action: ActionDef
  level: number
}

function emitLevelUp(up: LevelUp): void {
  up.bus.emit('skill.level.up', {
    userId: up.userId,
    actionId: up.action.id,
    skillId: up.action.skillId,
    level: up.level,
  })
}
