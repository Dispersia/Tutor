import type { UserId } from '../ids'
import {
  getEncounter,
  getGearInstance,
  getPlayerHp,
  getUserSetting,
  listEquipment,
  listInventory,
  upsertEncounter,
} from '../db/repo'
import type { Db } from '../db/client'
import { atomic } from '../db/repo/helpers'
import type { EventBus } from '../events'
import {
  clampFoodThreshold,
  CONTRACT_BY_ID,
  FOOD_THRESHOLD_DEFAULT,
  MONSTER_BY_ID,
  playerMaxHp,
  playerPower,
  type CombatContract,
  type MonsterDef,
} from '../game/combat'
import {
  activeSetBonuses,
  addStats,
  applySetBonuses,
  deriveStats,
  emptyStats,
  gearScore,
  parseStats,
  statsOf,
  type ActiveSetBonus,
} from '../game/gear'
import type { Bonuses } from '../game/modifiers'
import {
  ITEM_BY_ID,
  canonicalSlot,
  combatStyleForTags,
  weaponSkill,
  type ArmourType,
  type CombatStyle,
  type GearStats,
  type ItemDef,
  type SkillId,
} from '../game/skills'
import { accountBandBonuses, enchantOf } from './bands'
import { consumeItems } from './items'
import { aggregateBonuses, loadProgress, skillLevelOf } from './progress'

export interface PlayerCombat {
  skill: SkillId
  combatStyle: CombatStyle
  maxHp: number
  power: number
  armour: number
  weaponPower: number
  bodyArmour: number
  stats: GearStats
  stamina: number
  crit: number
  haste: number
  mastery: number
  lifesteal: number
  gearScore: number
  setBonuses: ActiveSetBonus[]
}

type EquipmentRow = ReturnType<typeof listEquipment>[number]

interface Loadout {
  skill: SkillId
  combatStyle: CombatStyle
  stats: GearStats
  totalPower: number
  totalArmour: number
  armourCounts: Partial<Record<ArmourType, number>>
}

export function combatLevel(db: Db, userId: UserId, levels?: Map<string, number>): number {
  return Math.max(
    skillLevelOf(db, userId, 'attack', levels),
    skillLevelOf(db, userId, 'strength', levels),
    skillLevelOf(db, userId, 'ranged', levels),
    skillLevelOf(db, userId, 'magic', levels),
  )
}

export function loadoutSetBonuses(db: Db, userId: UserId): ActiveSetBonus[] {
  return activeSetBonuses(loadout(db, userId).armourCounts)
}

export function loadPlayerCombat(
  db: Db,
  userId: UserId,
  levels?: Map<string, number>,
): PlayerCombat {
  const b = aggregateBonuses(db, userId, levels)
  const load = loadout(db, userId)
  const setBonuses = activeSetBonuses(load.armourCounts)
  const boosted = applySetBonuses(load.stats, load.totalArmour, load.totalPower, setBonuses)
  return combatNumbers({ db, userId, levels, b, load, setBonuses, boosted })
}

function loadout(db: Db, userId: UserId): Loadout {
  const eq = listEquipment(db, userId)
  const weapon = eq.find((e) => canonicalSlot(e.slot) === 'mainHand')
  const weaponItem = weapon ? ITEM_BY_ID.get(weapon.itemId) : undefined
  return {
    skill: weaponSkill(weaponItem?.tags),
    combatStyle: combatStyleForTags(weaponItem?.tags),
    ...gearTotals(db, userId, eq),
  }
}

function gearTotals(db: Db, userId: UserId, eq: EquipmentRow[]) {
  let stats = emptyStats()
  let totalPower = 0
  let totalArmour = 0
  const armourCounts: Partial<Record<ArmourType, number>> = {}
  for (const row of eq) {
    const item = ITEM_BY_ID.get(row.itemId)
    if (!item) continue
    if (item.armourType) armourCounts[item.armourType] = (armourCounts[item.armourType] ?? 0) + 1
    const piece = pieceTotals(db, userId, row, item, stats)
    stats = piece.stats
    totalPower += piece.power
    totalArmour += piece.armour
  }
  return { stats, totalPower, totalArmour, armourCounts }
}

function pieceTotals(db: Db, userId: UserId, row: EquipmentRow, item: ItemDef, running: GearStats) {
  const instance = row.instanceId ? getGearInstance(db, userId, row.instanceId) : undefined
  let stats = addStats(running, instance ? parseStats(instance.statsJson) : statsOf(item))
  const def = instance ? enchantOf(instance) : undefined
  if (def?.stat) stats = { ...stats, [def.stat]: stats[def.stat] + def.value }
  return {
    stats,
    power: numberOr(instance?.power, item.power, 0),
    armour: numberOr(instance?.armour, item.armour, 0),
  }
}

function numberOr(
  first: number | null | undefined,
  second: number | null | undefined,
  fallback: number,
): number {
  return first || second || fallback
}

interface Assembly {
  db: Db
  userId: UserId
  levels?: Map<string, number>
  b: Bonuses
  load: Loadout
  setBonuses: ActiveSetBonus[]
  boosted: { stats: GearStats; armour: number; power: number }
}

function combatNumbers(a: Assembly): PlayerCombat {
  const derived = deriveStats(a.boosted.stats, a.load.skill)
  const band = accountBandBonuses(a.db, a.userId)
  const stamina = Math.round(a.boosted.stats.stamina + band.stamina)
  return {
    skill: a.load.skill,
    combatStyle: a.load.combatStyle,
    armour: a.boosted.armour,
    weaponPower: a.boosted.power,
    bodyArmour: a.boosted.armour,
    gearScore: gearScore(a.boosted.stats, a.boosted.armour, a.boosted.power),
    setBonuses: a.setBonuses,
    ...vitals(a, derived, band, stamina),
    ...passives(a.boosted.stats, derived, band, stamina),
  }
}

function vitals(
  a: Assembly,
  derived: ReturnType<typeof deriveStats>,
  band: ReturnType<typeof accountBandBonuses>,
  stamina: number,
) {
  const level = (skill: SkillId) => skillLevelOf(a.db, a.userId, skill, a.levels)
  return {
    maxHp: playerMaxHp(a.b.hp, a.boosted.armour, stamina),
    power: playerPower(
      level(a.load.skill),
      a.boosted.power,
      a.b.damage,
      derived.primary,
      derived.mastery + band.mastery,
    ),
  }
}

function passives(
  stats: GearStats,
  derived: ReturnType<typeof deriveStats>,
  band: ReturnType<typeof accountBandBonuses>,
  stamina: number,
) {
  return {
    stats: { ...stats, stamina },
    stamina,
    crit: derived.crit + band.crit,
    haste: derived.haste + band.haste,
    mastery: derived.mastery + band.mastery,
    lifesteal: band.lifesteal,
  }
}

export const DEFEAT_HP = 1

export function currentHp(db: Db, userId: UserId, maxHp: number): number {
  const stored = getPlayerHp(db, userId)
  if (stored == null) return maxHp
  return Math.max(DEFEAT_HP, Math.min(stored, maxHp))
}

export interface Eaten {
  item: string
  heal: number
  playerHp: number
}

export function autoEat(
  db: Db,
  bus: EventBus,
  userId: UserId,
  state: { playerHp: number; maxHp: number; foodEaten: number },
): { playerHp: number; foodEaten: number; ate: Eaten | null } {
  const { maxHp, foodEaten } = state
  if (state.playerHp <= 0 || state.playerHp / maxHp >= foodThreshold(db, userId)) {
    return { playerHp: state.playerHp, foodEaten, ate: null }
  }
  const food = bestFood(db, userId)
  if (!food?.heal) return { playerHp: state.playerHp, foodEaten, ate: null }
  consumeItems(db, bus, userId, [{ item: food.id, count: 1 }])
  const healed = Math.min(maxHp, state.playerHp + food.heal)
  return {
    playerHp: healed,
    foodEaten: foodEaten + 1,
    ate: { item: food.id, heal: food.heal, playerHp: healed },
  }
}

export function foodThreshold(db: Db, userId: UserId): number {
  const raw = getUserSetting(db, userId, 'foodThreshold')
  const n = raw ? Number(raw) : NaN
  const percent = Number.isFinite(n) ? clampFoodThreshold(n) : FOOD_THRESHOLD_DEFAULT
  return percent / 100
}

export function combatQuiet(db: Db, userId: UserId): boolean {
  return getUserSetting(db, userId, 'combatQuiet') === '1'
}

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
    if (!item) continue
    const s = score(item)
    if (s === undefined) continue
    if (s > bestScore) {
      bestScore = s
      best = item
    }
  }
  return best
}

function bestFood(db: Db, userId: UserId): ItemDef | undefined {
  return bestConsumable(db, userId, (i) => i.heal)
}

function bestPotion(db: Db, userId: UserId): ItemDef | undefined {
  return bestConsumable(db, userId, (i) => (i.buff ? i.buff.value : undefined))
}

type Drank = { item: string; buff: { kind: 'power' | 'maxHp'; value: number } } | null

interface DrinkResult {
  maxHp: number
  powerBonus: number
  potionId: string | null
  drank: Drank
}

function drinkBestPotion(db: Db, bus: EventBus, userId: UserId, maxHp: number): DrinkResult {
  const potion = bestPotion(db, userId)
  if (!potion?.buff) return { maxHp, powerBonus: 0, potionId: null, drank: null }
  consumeItems(db, bus, userId, [{ item: potion.id, count: 1 }])
  const raisedHp =
    potion.buff.kind === 'maxHp' ? Math.round(maxHp * (1 + potion.buff.value)) : maxHp
  return {
    maxHp: raisedHp,
    powerBonus: potion.buff.kind === 'power' ? potion.buff.value : 0,
    potionId: potion.id,
    drank: { item: potion.id, buff: potion.buff },
  }
}

interface EncounterStart {
  monsterId: string
  monsterHp: number
  monsterMaxHp: number
  monsterDamage: number
  monsterLevel: number
  xpReward: number
  playerHp: number
  playerMaxHp: number
  contract: string
}

export type StartResult =
  | { ok: true; monster: MonsterDef; encounter: EncounterStart; drank: Drank }
  | { ok: false; error: string }

function startEncounterTx(
  db: Db,
  bus: EventBus,
  userId: UserId,
  monsterId: string,
  contractId = 'standard',
): StartResult {
  const m = MONSTER_BY_ID.get(monsterId)
  if (!m) return { ok: false, error: 'unknown monster' }
  const contract = CONTRACT_BY_ID.get(contractId)
  if (!contract) return { ok: false, error: 'unknown contract' }
  if (getEncounter(db, userId))
    return { ok: false, error: 'finish or flee the current fight first' }
  const pc = loadPlayerCombat(db, userId, loadProgress(db, userId).levels)
  const potion = startPotion(db, bus, userId, pc.maxHp, contract)
  const startHp = currentHp(db, userId, potion.maxHp)
  upsertEncounter(db, userId, startRow(monsterId, m, potion, startHp, contract))
  return startOk(monsterId, m, potion, startHp, contract)
}

function startPotion(
  db: Db,
  bus: EventBus,
  userId: UserId,
  maxHp: number,
  contract: CombatContract,
): DrinkResult {
  if (contract.noFood) return { maxHp, powerBonus: 0, potionId: null, drank: null }
  return drinkBestPotion(db, bus, userId, maxHp)
}

export const startEncounter = atomic(startEncounterTx)

function startOk(
  monsterId: string,
  m: MonsterDef,
  potion: DrinkResult,
  startHp: number,
  contract: CombatContract,
): StartResult {
  return {
    ok: true,
    monster: m,
    encounter: startView(monsterId, m, potion, startHp, contract),
    drank: potion.drank,
  }
}

function contractNumbers(m: MonsterDef, contract: CombatContract) {
  return {
    monsterDamage: Math.max(1, Math.round(m.damage * contract.damageMult)),
    xpReward: Math.max(1, Math.round(m.xp * contract.xpMult)),
  }
}

function battleFields(m: MonsterDef, contract: CombatContract) {
  const numbers = contractNumbers(m, contract)
  return {
    monsterHp: m.hp,
    monsterMaxHp: m.hp,
    monsterDamage: numbers.monsterDamage,
    monsterLevel: m.level,
    xpReward: numbers.xpReward,
  }
}

function startRow(
  monsterId: string,
  m: MonsterDef,
  potion: DrinkResult,
  startHp: number,
  contract: CombatContract,
) {
  return {
    monsterId,
    ...battleFields(m, contract),
    playerHp: startHp,
    playerMaxHp: potion.maxHp,
    powerBonus: potion.powerBonus,
    potionId: potion.potionId,
    foodEaten: 0,
    totalDamage: 0,
    xpEarned: 0,
    contract: contract.id,
  }
}

function startView(
  monsterId: string,
  m: MonsterDef,
  potion: DrinkResult,
  startHp: number,
  contract: CombatContract,
): EncounterStart {
  return {
    monsterId,
    ...battleFields(m, contract),
    playerHp: startHp,
    playerMaxHp: potion.maxHp,
    contract: contract.id,
  }
}
