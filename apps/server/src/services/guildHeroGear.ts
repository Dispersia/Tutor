import type { GearInstanceId, HeroId, UserId } from '../ids'
import {
  clearHeroEquipment,
  getGearInstance,
  getHero,
  listEquipment,
  listGearInstances,
  listHeroEquipment,
  setHeroEquipment,
} from '../db/repo'
import type { Db } from '../db/client'
import { atomic } from '../db/repo/helpers'
import type { EventBus } from '../events'
import { parseStats } from '../game/gear'
import { classOfHero, canHeroEquip, parseGearStats, qualityMultiplier } from '../game/guild'
import type { HeroGearPiece, HeroGearView, GuildSlot } from '../game/guild'
import { enchantOf } from './bands'
import { ITEM_BY_ID, type GearStats, type Slot } from '../game/skills'

const HERO_SLOTS: { id: GuildSlot; label: string; itemSlot: Slot }[] = [
  { id: 'weapon', label: 'Weapon', itemSlot: 'mainHand' },
  { id: 'offHand', label: 'Off hand', itemSlot: 'offHand' },
  { id: 'head', label: 'Head', itemSlot: 'head' },
  { id: 'chest', label: 'Chest', itemSlot: 'chest' },
  { id: 'hands', label: 'Hands', itemSlot: 'hands' },
  { id: 'feet', label: 'Feet', itemSlot: 'feet' },
  { id: 'trinket1', label: 'Trinket 1', itemSlot: 'trinket1' },
  { id: 'trinket2', label: 'Trinket 2', itemSlot: 'trinket2' },
]

function heroSlotForItemSlot(slot: Slot): GuildSlot | undefined {
  if (slot === 'mainHand') return 'weapon'
  if (slot === 'offHand') return 'offHand'
  if (slot === 'head' || slot === 'chest' || slot === 'hands' || slot === 'feet') return slot
  if (slot === 'trinket1' || slot === 'trinket2') return slot
  return undefined
}

function slotAccepts(heroSlot: GuildSlot, itemSlot: Slot): boolean {
  const mapped = heroSlotForItemSlot(itemSlot)
  if (!mapped) return false
  if (heroSlot === mapped) return true
  const trinket = heroSlot === 'trinket1' || heroSlot === 'trinket2'
  return trinket && (itemSlot === 'trinket1' || itemSlot === 'trinket2')
}

function enchantBonus(instance: { enchantJson: string }): Partial<GearStats> {
  const def = enchantOf(instance)
  const out: Partial<GearStats> = {}
  if (def?.stat) out[def.stat] = def.value
  return out
}

function pieceFromRow(
  db: Db,
  userId: UserId,
  row: ReturnType<typeof listHeroEquipment>[number],
): HeroGearPiece | undefined {
  const instance = getGearInstance(db, userId, row.instanceId)
  const item = instance ? ITEM_BY_ID.get(instance.itemId) : undefined
  if (!instance || !item?.slot) return undefined
  return {
    slot: item.slot,
    itemId: item.id,
    instanceId: instance.id,
    quality: instance.quality as HeroGearPiece['quality'],
    stats: parseGearStats(instance.statsJson),
    armour: instance.armour || item.armour || 0,
    power: instance.power || item.power || 0,
    enchantStats: enchantBonus(instance),
  }
}

export function heroGearPieces(db: Db, userId: UserId, heroId: HeroId): HeroGearPiece[] {
  const rows = listHeroEquipment(db, userId).filter((r) => r.heroId === heroId)
  return rows
    .map((row) => pieceFromRow(db, userId, row))
    .filter((p): p is HeroGearPiece => Boolean(p))
}

function emptyStats(): GearStats {
  return { strength: 0, agility: 0, intellect: 0, stamina: 0, haste: 0, crit: 0, mastery: 0 }
}

function scoreOf(stats: GearStats, armour: number, power: number): number {
  const sum = Object.values(stats).reduce((n, v) => n + v, 0)
  return Math.round(sum + armour * 2 + power * 2)
}

function emptyGearView(slotDef: (typeof HERO_SLOTS)[number]): HeroGearView {
  return {
    slot: slotDef.id,
    slotLabel: slotDef.label,
    instanceId: undefined,
    itemId: '',
    name: 'Empty',
    icon: '·',
    quality: 'common',
    stats: emptyStats(),
    power: 0,
    armour: 0,
    gearScore: 0,
    missing: true,
  }
}

function gearViewIdentity(
  slotDef: (typeof HERO_SLOTS)[number],
  instance: NonNullable<ReturnType<typeof getGearInstance>>,
  item: NonNullable<ReturnType<typeof ITEM_BY_ID.get>>,
) {
  return {
    slot: slotDef.id,
    slotLabel: slotDef.label,
    instanceId: instance.id,
    itemId: item.id,
    name: item.name,
    icon: item.icon,
    quality: instance.quality as HeroGearView['quality'],
  }
}

function gearViewNumbers(
  instance: NonNullable<ReturnType<typeof getGearInstance>>,
  item: NonNullable<ReturnType<typeof ITEM_BY_ID.get>>,
  stats: GearStats,
) {
  const power = instance.power || item.power || 0
  const armour = instance.armour || item.armour || 0
  return { stats, power, armour, gearScore: scoreOf(stats, armour, power), missing: false }
}

function filledGearView(
  slotDef: (typeof HERO_SLOTS)[number],
  instance: NonNullable<ReturnType<typeof getGearInstance>>,
  item: NonNullable<ReturnType<typeof ITEM_BY_ID.get>>,
): HeroGearView {
  const stats = parseGearStats(instance.statsJson)
  return { ...gearViewIdentity(slotDef, instance, item), ...gearViewNumbers(instance, item, stats) }
}

function gearViewForSlot(
  db: Db,
  userId: UserId,
  slotDef: (typeof HERO_SLOTS)[number],
  row: ReturnType<typeof listHeroEquipment>[number] | undefined,
): HeroGearView {
  const instance = row ? getGearInstance(db, userId, row.instanceId) : undefined
  const item = instance ? ITEM_BY_ID.get(instance.itemId) : undefined
  return instance && item ? filledGearView(slotDef, instance, item) : emptyGearView(slotDef)
}

export function heroGearViews(
  db: Db,
  userId: UserId,
  rows: ReturnType<typeof listHeroEquipment>,
): HeroGearView[] {
  return HERO_SLOTS.map((slotDef) =>
    gearViewForSlot(
      db,
      userId,
      slotDef,
      rows.find((r) => r.slot === slotDef.id),
    ),
  )
}

function clearSameInstance(db: Db, userId: UserId, heroId: HeroId, instanceId: GearInstanceId) {
  for (const row of listHeroEquipment(db, userId)) {
    if (row.heroId === heroId && row.instanceId === instanceId) {
      clearHeroEquipment(db, userId, heroId, row.slot)
    }
  }
}

function equipProblem(
  db: Db,
  userId: UserId,
  heroId: HeroId,
  req: { slot: GuildSlot; instanceId: GearInstanceId },
  item: NonNullable<ReturnType<typeof ITEM_BY_ID.get>>,
): string | undefined {
  if (!item.slot) return 'not equippable'
  if (!slotAccepts(req.slot, item.slot)) return `does not fit ${req.slot}`
  const classDef = classOfHero(getHero(db, userId, heroId)!.classId)
  if (!canHeroEquip(classDef, item)) return `${classDef.name} cannot use ${item.name}`
  if (listEquipment(db, userId).some((e) => e.instanceId === req.instanceId))
    return 'you are wearing it'
  const other = listHeroEquipment(db, userId).find(
    (e) => e.instanceId === req.instanceId && e.heroId !== heroId,
  )
  if (other) return 'another hero is wearing it'
  return undefined
}

function equipTx(
  db: Db,
  bus: EventBus,
  userId: UserId,
  req: { heroId: HeroId; slot: GuildSlot; instanceId: GearInstanceId },
) {
  const hero = getHero(db, userId, req.heroId)
  if (!hero) return { ok: false as const, error: 'hero not found' }
  const instance = getGearInstance(db, userId, req.instanceId)
  const item = instance ? ITEM_BY_ID.get(instance.itemId) : undefined
  if (!instance || !item) return { ok: false as const, error: 'gear not found' }
  const problem = equipProblem(db, userId, req.heroId, req, item)
  if (problem) return { ok: false as const, error: problem }
  clearSameInstance(db, userId, req.heroId, req.instanceId)
  setHeroEquipment(db, userId, req.heroId, req.slot, req.instanceId)
  bus.emit('item.equipped', { userId, itemId: item.id, slot: req.slot })
  return { ok: true as const }
}

export const equipHeroGear = atomic(equipTx)

export function unequipHeroGear(db: Db, userId: UserId, heroId: HeroId, slot: GuildSlot): boolean {
  if (!getHero(db, userId, heroId)) return false
  clearHeroEquipment(db, userId, heroId, slot)
  return true
}

function gearRowIdentity(
  instance: ReturnType<typeof listGearInstances>[number],
  item: ReturnType<typeof ITEM_BY_ID.get>,
  worn: { player: Set<GearInstanceId | null>; hero: Map<GearInstanceId, HeroId> },
) {
  return {
    id: instance.id,
    itemId: instance.itemId,
    name: item?.name ?? instance.itemId,
    icon: item?.icon ?? '📦',
    slot: item?.slot as Slot | undefined,
    heroSlot: item?.slot ? heroSlotForItemSlot(item.slot) : undefined,
    quality: instance.quality,
    enchant: instance.enchantJson,
    wornBy: worn.player.has(instance.id) ? 'player' : (worn.hero.get(instance.id) ?? null),
    multiplier: qualityMultiplier(instance.quality as HeroGearPiece['quality']),
  }
}

function gearRow(
  instance: ReturnType<typeof listGearInstances>[number],
  worn: { player: Set<GearInstanceId | null>; hero: Map<GearInstanceId, HeroId> },
) {
  const item = ITEM_BY_ID.get(instance.itemId)
  const stats = parseStats(instance.statsJson)
  const power = instance.power || item?.power || 0
  const armour = instance.armour || item?.armour || 0
  return {
    ...gearRowIdentity(instance, item, worn),
    gearScore: scoreOf(stats, armour, power),
    stats,
    power,
    armour,
  }
}

export function gearInventoryForHeroes(db: Db, userId: UserId) {
  const player = new Set(listEquipment(db, userId).map((e) => e.instanceId))
  const hero = new Map(listHeroEquipment(db, userId).map((e) => [e.instanceId, e.heroId]))
  return listGearInstances(db, userId).map((instance) => gearRow(instance, { player, hero }))
}
