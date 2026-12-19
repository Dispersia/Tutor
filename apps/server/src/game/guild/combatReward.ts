import { contractOf } from '../combat'
import { ITEM_BY_ID, type ItemDef } from '../skills'
import { bossOf } from './bosses.data'
import { classOf } from './classes.data'
import { rollAffixGear, type RolledGear } from './gear'
import type { BossDef, BossDropDef, BossFightState } from './types'

interface PlannedGear extends RolledGear {
  itemId: string
  name: string
  icon: string
}

export interface BossRewardPlan {
  drops: { item: string; name: string; icon: string; count: number }[]
  gear: PlannedGear[]
  xp: number
  firstKill: boolean
  story: string[]
}

function rollCount(min: number, max: number, rand: () => number): number {
  if (max <= min) return min
  return min + Math.floor(rand() * (max - min + 1))
}

function itemName(itemId: string): { name: string; icon: string } {
  const item = ITEM_BY_ID.get(itemId)
  return { name: item?.name ?? itemId, icon: item?.icon ?? '📦' }
}

function treasureBonus(state: BossFightState): number {
  return state.heroes.reduce((sum, hero) => {
    const passive = classOf(hero.classId).passives.find((p) => p.id === hero.talents.passive)
    return sum + (passive?.effect.kind === 'treasure' ? passive.effect.value : 0)
  }, 0)
}

function dropChance(drop: BossDropDef, reagent: string, state: BossFightState): number {
  const contract = contractOf(state.contract)
  const shard = (state.synergy.effects.reagentPct ?? 0) + treasureBonus(state)
  return Math.min(
    1,
    drop.chance + (drop.item === reagent ? shard : 0) + (drop.chance < 1 ? contract.dropBonus : 0),
  )
}

function bonusDrops(state: BossFightState): BossRewardPlan['drops'] {
  const out: BossRewardPlan['drops'] = []
  const treasure = treasureBonus(state)
  if (treasure > 0)
    out.push({ item: 'coins', ...itemName('coins'), count: Math.round(12 * (1 + treasure)) })
  const stolen = state.stolenGold ?? 0
  if (stolen > 0) out.push({ item: 'coins', ...itemName('coins'), count: stolen })
  return out
}

function planDrops(def: BossDef, state: BossFightState, firstKill: boolean, rand: () => number) {
  const out: BossRewardPlan['drops'] = []
  if (firstKill && def.trophy) out.push({ item: def.trophy, ...itemName(def.trophy), count: 1 })
  for (const drop of def.drops) {
    if (rand() > dropChance(drop, def.reagent, state)) continue
    out.push({
      item: drop.item,
      ...itemName(drop.item),
      count: rollCount(drop.min, drop.max, rand),
    })
  }
  return [...out, ...bonusDrops(state)]
}

function toPlanned(item: ItemDef, rolled: RolledGear): PlannedGear {
  return { ...rolled, itemId: item.id, name: item.name, icon: item.icon }
}

function firstKillGear(def: BossDef, rand: () => number): PlannedGear | undefined {
  const unique = ITEM_BY_ID.get(def.firstKillItem)
  return unique ? toPlanned(unique, rollAffixGear(unique, def.level + 1, rand, 0.45)) : undefined
}

function randomGear(
  def: BossDef,
  state: BossFightState,
  rand: () => number,
): PlannedGear | undefined {
  const contract = contractOf(state.contract)
  const bonus = treasureBonus(state)
  const rareBonus = contract.dropBonus * 0.5 + (state.synergy.effects.rareDropsPct ?? 0) + bonus
  const chance = Math.min(
    1,
    0.62 + contract.dropBonus + (state.synergy.effects.rareDropsPct ?? 0) + bonus,
  )
  if (rand() >= chance) return undefined
  const pool = def.gearPool.map((id) => ITEM_BY_ID.get(id)).filter((i): i is ItemDef => Boolean(i))
  if (!pool.length) return undefined
  const item = pool[Math.floor(rand() * pool.length) % pool.length]!
  return toPlanned(item, rollAffixGear(item, def.level, rand, rareBonus))
}

function planGear(
  def: BossDef,
  state: BossFightState,
  firstKill: boolean,
  rand: () => number,
): PlannedGear[] {
  const gear: PlannedGear[] = []
  if (firstKill) {
    const unique = firstKillGear(def, rand)
    if (unique) gear.push(unique)
  }
  const extra = randomGear(def, state, rand)
  if (extra) gear.push(extra)
  return gear
}

function rewardStory(def: BossDef, state: BossFightState, firstKill: boolean): string[] {
  const names = state.heroes.map((h) => h.name).join(', ')
  const lines = [`${names || 'The party'} toppled ${def.name} in ${state.turnCount} turns.`]
  if (firstKill) lines.push(`${def.name} had never fallen before — a unique drop joins the stash.`)
  if (state.foodEaten > 0)
    lines.push(`The party ate ${state.foodEaten} ration${state.foodEaten === 1 ? '' : 's'}.`)
  return lines
}

export function planBossReward(
  state: BossFightState,
  firstKill: boolean,
  rand: () => number,
): BossRewardPlan {
  const def = bossOf(state.boss.bossId)!
  const contract = contractOf(state.contract)
  return {
    drops: planDrops(def, state, firstKill, rand),
    gear: planGear(def, state, firstKill, rand),
    xp: Math.max(1, Math.round(def.xp * contract.xpMult)),
    firstKill,
    story: rewardStory(def, state, firstKill),
  }
}
