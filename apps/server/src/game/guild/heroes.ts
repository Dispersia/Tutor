import { seededUnit } from '../engagement'
import { CLASS_BY_ID, CLASSES, classOf, defaultBuildFor, passiveOf } from './classes.data'
import type {
  ClassDef,
  GuildClassId,
  HeroBuild,
  HeroGearPiece,
  HeroInput,
  HeroStats,
  PassiveEffect,
} from './types'
import type { GearStats as CoreGearStats, ItemDef } from '../skills'

const HERO_MAX_LEVEL = 60
const HERO_BASE_CAP = 10
export const QUEST_RECOVERY_MS = 2 * 60_000
export const DEFEAT_RECOVERY_MS = 5 * 60_000

const XP_START = 60
const XP_STEP = 40

export function heroLevelCapForTraining(tier: number): number {
  return Math.min(HERO_MAX_LEVEL, HERO_BASE_CAP + Math.max(0, tier) * 8)
}

export function heroXpForNext(level: number): number {
  return XP_START + Math.max(0, level - 1) * XP_STEP
}

export interface HeroLevelInfo {
  level: number
  intoLevel: number
  forNext: number
  progress: number
}

export function heroLevelInfo(xp: number, cap = HERO_MAX_LEVEL): HeroLevelInfo {
  let left = Math.max(0, Math.round(xp))
  let level = 1
  while (level < cap && left >= heroXpForNext(level)) {
    left -= heroXpForNext(level)
    level += 1
  }
  const forNext = heroXpForNext(level)
  return {
    level,
    intoLevel: level >= cap ? forNext : left,
    forNext,
    progress: level >= cap ? 1 : Math.min(1, left / forNext),
  }
}

export function addHeroXp(level: number, xp: number, amount: number, cap = HERO_MAX_LEVEL) {
  const before = level
  const info = heroLevelInfo(xp + Math.max(0, Math.round(amount)), cap)
  return {
    level: info.level,
    xp: xp + Math.max(0, Math.round(amount)),
    levelUp: info.level > before,
  }
}

function ratingToRate(rating: number, scale = 240): number {
  if (rating <= 0) return 0
  return Math.round((1000 * rating) / (rating + scale)) / 1000
}

function emptyGearStats(): CoreGearStats {
  return { strength: 0, agility: 0, intellect: 0, stamina: 0, haste: 0, crit: 0, mastery: 0 }
}

function gearTotals(gear: HeroGearPiece[]) {
  const stats = emptyGearStats()
  let armour = 0
  let power = 0
  for (const piece of gear) {
    for (const key of Object.keys(stats) as (keyof CoreGearStats)[]) {
      stats[key] += (piece.stats[key] ?? 0) + (piece.enchantStats?.[key] ?? 0)
    }
    armour += piece.armour
    power += piece.power
  }
  return { stats, armour, power }
}

function primaryOf(classDef: ClassDef, stats: CoreGearStats): number {
  if (classDef.stat === 'agility') return stats.agility
  if (classDef.stat === 'intellect') return stats.intellect
  return stats.strength
}

function passiveCrit(hero: HeroInput, classDef: ClassDef): number {
  const passive = passiveOf(classDef, hero.talents.passive)
  return passive?.effect.kind === 'crit' ? passive.effect.value : 0
}

function baseCombatStats(
  b: ClassDef['base'],
  lvl: number,
  totals: ReturnType<typeof gearTotals>,
  classDef: ClassDef,
) {
  const primary = primaryOf(classDef, totals.stats)
  const offensive = primary * 1.35 + totals.power * 1.15
  const main = classDef.style === 'magic'
  return {
    maxHp: Math.round(b.hp + lvl * 6 + totals.stats.stamina * 4 + totals.armour * 2),
    maxMp: Math.round(b.mp + lvl * 2 + totals.stats.intellect * 2),
    attack: Math.round(b.attack + lvl * 2.2 + (main ? 0 : offensive)),
    spell: Math.round(b.spell + lvl * 2.2 + (main ? offensive : 0)),
    defence: Math.round(b.defence + lvl * 1.3 + totals.armour + totals.stats.stamina * 0.25),
    resist: Math.round(b.resist + lvl * 1.2 + totals.stats.intellect * 0.3),
  }
}

function ratingStats(
  hero: HeroInput,
  b: ClassDef['base'],
  totals: ReturnType<typeof gearTotals>,
  classDef: ClassDef,
) {
  return {
    speed: Math.round((b.speed + totals.stats.agility * 0.25) * 100) / 100,
    crit: Math.min(0.75, b.crit + ratingToRate(totals.stats.crit) + passiveCrit(hero, classDef)),
    haste: Math.min(0.75, b.haste + ratingToRate(totals.stats.haste)),
    mastery: ratingToRate(totals.stats.mastery),
    lifesteal: 0,
  }
}

export function heroStats(hero: HeroInput): HeroStats {
  const classDef = classOf(hero.classId)
  const totals = gearTotals(hero.gear)
  const b = classDef.base
  const lvl = Math.max(0, hero.level - 1)
  return {
    ...baseCombatStats(b, lvl, totals, classDef),
    ...ratingStats(hero, b, totals, classDef),
  }
}

export function validateBuild(classDef: ClassDef, build: HeroBuild): string | undefined {
  if (build.actives.length !== 3) return 'pick exactly 3 active skills'
  if (new Set(build.actives).size !== 3) return 'active skills must be distinct'
  for (const id of build.actives) {
    if (!classDef.actives.some((s) => s.id === id)) return `unknown active skill ${id}`
  }
  if (!classDef.passives.some((p) => p.id === build.passive)) return 'unknown passive'
  return undefined
}

export function canHeroEquip(classDef: ClassDef, item: ItemDef): boolean {
  if (!item.slot) return false
  if (item.slot !== 'mainHand') return true
  return Boolean(item.tags?.includes(classDef.weaponTag))
}

const HERO_NAMES = [
  'Aldric',
  'Bryn',
  'Cora',
  'Dain',
  'Elowen',
  'Fenn',
  'Greta',
  'Hollis',
  'Iria',
  'Jorun',
  'Kael',
  'Liora',
  'Maren',
  'Nolan',
  'Orla',
  'Pell',
  'Quill',
  'Rhea',
]

const PERSONALITIES = ['steady', 'bold', 'curious', 'wry', 'warm', 'grave']

const PALETTE_NAMES = ['amber', 'moss', 'violet', 'tide', 'ember', 'gold']

export interface TavernOffer {
  id: string
  name: string
  classId: GuildClassId
  className: string
  icon: string
  role: string
  personality: string
  palette: string
  cost: number
  tags: string[]
}

function pick<T>(list: T[], seed: string, salt: string): T {
  return list[Math.floor(seededUnit(`${seed}:${salt}`) * list.length) % list.length]!
}

function offerAt(day: string, seed: string, i: number): TavernOffer {
  const classDef = pick(CLASSES, seed, `class:${i}`)
  const index = Math.floor(seededUnit(`${seed}:name:${i}`) * HERO_NAMES.length) % HERO_NAMES.length
  return {
    id: `${day}:${i}`,
    name: HERO_NAMES[(index + i * 5) % HERO_NAMES.length]!,
    classId: classDef.id,
    className: classDef.name,
    icon: classDef.icon,
    role: classDef.role,
    personality: pick(PERSONALITIES, seed, `personality:${i}`),
    palette: pick(PALETTE_NAMES, seed, `palette:${i}`),
    cost: i === 0 ? 40 : i === 1 ? 60 : 90,
    tags: classDef.tags,
  }
}

export function tavernOffers(userId: string, day: string): TavernOffer[] {
  const seed = `${userId}|${day}`
  return [0, 1, 2].map((i) => offerAt(day, seed, i))
}

export function recruitCost(offer: TavernOffer, heroCount: number): number {
  return heroCount === 0 ? 0 : offer.cost
}

export function classDefaultBuild(classId: GuildClassId): HeroBuild {
  return defaultBuildFor(classId)
}

export function classOfHero(classId: string): ClassDef {
  return CLASS_BY_ID.get(classId as GuildClassId) ?? CLASSES[0]!
}

interface PassiveTotals {
  travelPct: number
  goldPct: number
  rareDropsPct: number
  famePct: number
}

function addPassiveEffect(totals: PassiveTotals, effect: PassiveEffect | undefined): void {
  if (effect?.kind === 'questTravel') totals.travelPct += effect.value
  if (effect?.kind === 'treasure') {
    totals.goldPct += effect.value
    totals.rareDropsPct += effect.value
  }
  if (effect?.kind === 'charisma') totals.famePct += effect.value
}

export function partyPassiveEffects(
  heroes: { classId: GuildClassId; talents: HeroBuild }[],
): PassiveTotals {
  const totals: PassiveTotals = { travelPct: 0, goldPct: 0, rareDropsPct: 0, famePct: 0 }
  for (const hero of heroes) {
    const passive = passiveOf(classOf(hero.classId), hero.talents.passive)
    addPassiveEffect(totals, passive?.effect)
  }
  return totals
}
