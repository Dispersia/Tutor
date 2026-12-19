import type { UserId } from '../ids'
import {
  addGearInstance,
  addGuildLog,
  clearBossEncounter,
  getGuildState,
  listInventory,
  saveHero,
} from '../db/repo'
import type { Db } from '../db/client'
import type { EventBus } from '../events'
import {
  DEFEAT_RECOVERY_MS,
  bossOf,
  planBossReward,
  type BossRewardPlan,
  type BossFightState,
  type CombatHooks,
} from '../game/guild'
import { ITEM_BY_ID, type ItemDef } from '../game/skills'
import { gearScore, parseStats } from '../game/gear'
import { addFame, parseFlags, saveFlags } from './guild'
import { awardHeroXp } from './guildHeroes'
import { consumeItems, grantFixedItems } from './items'
import { awardXp } from './overview'
import { recordWeeklyClear } from './guildWeekly'

function bestConsumable(
  db: Db,
  userId: UserId,
  score: (item: ItemDef) => number | undefined,
): ItemDef | undefined {
  let best: ItemDef | undefined
  let bestScore = -Infinity
  for (const row of listInventory(db, userId)) {
    if (row.count <= 0) continue
    const item = ITEM_BY_ID.get(row.itemId)
    const value = item ? score(item) : undefined
    if (value === undefined || value <= bestScore) continue
    bestScore = value
    best = item
  }
  return best
}

export function bestPotion(db: Db, userId: UserId): ItemDef | undefined {
  return bestConsumable(db, userId, (item) => item.buff?.value)
}

function bestFood(db: Db, userId: UserId): ItemDef | undefined {
  return bestConsumable(db, userId, (item) => item.heal)
}

export function bossHooks(db: Db, bus: EventBus, userId: UserId, rand: () => number): CombatHooks {
  return {
    rand,
    autoEat: () => {
      const food = bestFood(db, userId)
      if (!food?.heal) return null
      consumeItems(db, bus, userId, [{ item: food.id, count: 1 }])
      return { item: food.id, heal: food.heal }
    },
  }
}

export function raisePartyMaxHp(fight: BossFightState, value: number): void {
  for (const hero of fight.heroes) {
    hero.maxHp = Math.round(hero.maxHp * (1 + value))
    hero.hp = Math.round(hero.hp * (1 + value))
  }
}

interface BossCtx {
  db: Db
  bus: EventBus
  userId: UserId
}

function dropCosts(plan: BossRewardPlan) {
  return plan.drops.map((d) => ({ item: d.item, count: d.count }))
}

function grantOneGear(ctx: BossCtx, g: BossRewardPlan['gear'][number]) {
  const item = ITEM_BY_ID.get(g.itemId)!
  const instanceId = addGearInstance(ctx.db, {
    userId: ctx.userId,
    itemId: g.itemId,
    slot: item.slot!,
    quality: g.quality,
    statsJson: g.statsJson,
    armour: g.armour,
    power: g.power,
  })
  ctx.bus.emit('item.gained', { userId: ctx.userId, itemId: g.itemId, count: 1 })
  return {
    instanceId,
    itemId: g.itemId,
    name: g.name,
    quality: g.quality,
    gearScore: gearScore(parseStats(g.statsJson), g.armour, g.power),
  }
}

function grantGearPlan(ctx: BossCtx, plan: BossRewardPlan) {
  return plan.gear.map((g) => grantOneGear(ctx, g))
}

function grantHeroXp(ctx: BossCtx, fight: BossFightState, xp: number) {
  return fight.heroes
    .map((h) => awardHeroXp(ctx.db, ctx.bus, ctx.userId, h.heroId, xp))
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
}

function markBossKilled(
  ctx: BossCtx,
  info: { bossId: string; kills: number; firstKill: boolean; trophy: string },
): void {
  const flags = parseFlags(getGuildState(ctx.db, ctx.userId)!.flagsJson)
  flags.bossKills = { ...(flags.bossKills ?? {}), [info.bossId]: info.kills + 1 }
  if (info.firstKill && info.trophy) {
    const trophies = Array.isArray(flags.trophies) ? (flags.trophies as string[]) : []
    if (!trophies.includes(info.trophy)) flags.trophies = [...trophies, info.trophy]
  }
  saveFlags(ctx.db, ctx.userId, flags)
}

function logBossReward(
  ctx: BossCtx,
  fight: BossFightState,
  info: { firstKill: boolean; kills: number; story: string[] },
): void {
  const def = bossOf(fight.boss.bossId)!
  addGuildLog(ctx.db, ctx.userId, {
    kind: 'boss',
    text: `Defeated ${def.name} (${info.firstKill ? 'first kill' : `kill ${info.kills + 1}`}).`,
    data: { bossId: def.id, firstKill: info.firstKill, story: info.story },
  })
  ctx.bus.emit('boss.defeated', { userId: ctx.userId, bossId: def.id, firstKill: info.firstKill })
}

function bossKillCount(ctx: BossCtx, bossId: string): number {
  return parseFlags(getGuildState(ctx.db, ctx.userId)!.flagsJson).bossKills?.[bossId] ?? 0
}

function rewardView(
  plan: BossRewardPlan,
  gear: ReturnType<typeof grantGearPlan>,
  heroXp: ReturnType<typeof grantHeroXp>,
  weekly?: { week: string; title: string; bestTurns: number; newBest: boolean },
) {
  return {
    drops: plan.drops.map((d) => ({ ...d })),
    gear,
    xp: plan.xp,
    heroXp,
    firstKill: plan.firstKill,
    story: plan.story,
    ...(weekly ? { weekly } : {}),
  }
}

interface WinMeta {
  def: NonNullable<ReturnType<typeof bossOf>>
  firstKill: boolean
  kills: number
  plan: BossRewardPlan
}

function payWinProgress(ctx: FinishCtx, fight: BossFightState, info: WinMeta): void {
  markBossKilled(ctx, {
    bossId: info.def.id,
    kills: info.kills,
    firstKill: info.firstKill,
    trophy: info.def.trophy,
  })
  const xp = { amount: info.plan.xp, reason: 'boss', sourceId: info.def.id }
  awardXp(ctx.db, ctx.bus, ctx.userId, xp)
  addFame(ctx.db, ctx.bus, ctx.userId, info.def.level * 4)
  logBossReward(ctx, fight, {
    firstKill: info.firstKill,
    kills: info.kills,
    story: info.plan.story,
  })
}

function recordWin(ctx: FinishCtx, fight: BossFightState, info: WinMeta) {
  payWinProgress(ctx, fight, info)
  return recordWeeklyClear({
    db: ctx.db,
    userId: ctx.userId,
    now: ctx.now,
    bossId: info.def.id,
    contractId: fight.contract,
    turns: fight.turnCount,
  })
}

function grantReward(ctx: FinishCtx, fight: BossFightState, rand: () => number): void {
  const def = bossOf(fight.boss.bossId)!
  const kills = bossKillCount(ctx, def.id)
  const firstKill = kills === 0
  const plan = planBossReward(fight, firstKill, rand)
  grantFixedItems(ctx.db, ctx.bus, ctx.userId, dropCosts(plan))
  const gear = grantGearPlan(ctx, plan)
  const heroXp = grantHeroXp(ctx, fight, plan.xp)
  const weekly = recordWin(ctx, fight, { def, firstKill, kills, plan })
  fight.reward = rewardView(plan, gear, heroXp, weekly)
}

function defeatParty(ctx: BossCtx, fight: BossFightState, now: number): void {
  for (const hero of fight.heroes) {
    saveHero(ctx.db, ctx.userId, hero.heroId, { hp: 1, recoveryEndsAt: now + DEFEAT_RECOVERY_MS })
  }
  addGuildLog(ctx.db, ctx.userId, {
    kind: 'boss',
    text: `The party fell to ${fight.boss.name} and is recovering at the tavern.`,
    data: { bossId: fight.boss.bossId },
  })
  clearBossEncounter(ctx.db, ctx.userId)
}

function savePartyHp(ctx: BossCtx, fight: BossFightState): void {
  for (const hero of fight.heroes)
    saveHero(ctx.db, ctx.userId, hero.heroId, { hp: Math.max(0, hero.hp) })
}

export interface FinishCtx extends BossCtx {
  now: number
}

export function finishBossFight(ctx: FinishCtx, fight: BossFightState, rand: () => number): void {
  if (fight.outcome === 'ongoing') return
  if (fight.outcome === 'won') {
    savePartyHp(ctx, fight)
    grantReward(ctx, fight, rand)
    clearBossEncounter(ctx.db, ctx.userId)
    return
  }
  defeatParty(ctx, fight, ctx.now)
}
