export interface DropDef {
  item: string
  chance: number
  min: number
  max: number
}

export interface CombatDrillLog {
  cardId: string
  exerciseId: string
  prompt: string
  answer: string
  expected: string | null
  correct: boolean
  score: number
  feedback?: string | null
  at: number
}

import type { CombatStyle } from './skills'

export interface MonsterDef {
  id: string
  name: string
  icon: string
  description: string
  level: number
  hp: number
  damage: number
  xp: number
  drops: DropDef[]
  weakTo?: CombatStyle
  frenzyAt?: number
}

export interface CombatContract {
  id: string
  name: string
  description: string
  damageMult: number
  xpMult: number
  dropBonus: number
  noFood: boolean
}

export const CONTRACTS: CombatContract[] = [
  {
    id: 'standard',
    name: 'Standard',
    description: 'A fair fight on normal terms.',
    damageMult: 1,
    xpMult: 1,
    dropBonus: 0,
    noFood: false,
  },
  {
    id: 'greedy',
    name: 'Greedy',
    description: 'Monster hits 25% harder; +50% XP and +25% drops.',
    damageMult: 1.25,
    xpMult: 1.5,
    dropBonus: 0.25,
    noFood: false,
  },
  {
    id: 'bare-knuckle',
    name: 'Bare-knuckle',
    description: 'No food or potions; monster hits 20% softer, +25% XP.',
    damageMult: 0.8,
    xpMult: 1.25,
    dropBonus: 0,
    noFood: true,
  },
]

export const CONTRACT_BY_ID = new Map(CONTRACTS.map((c) => [c.id, c]))

export function contractOf(id: string | undefined): CombatContract {
  return CONTRACT_BY_ID.get(id ?? 'standard') ?? CONTRACTS[0]!
}

export const MONSTERS: MonsterDef[] = [
  {
    id: 'slime',
    name: 'Slime',
    icon: '🟢',
    description: 'A wobbly blob. Good first fight.',
    level: 1,
    hp: 15,
    damage: 2,
    xp: 8,
    weakTo: 'magic',
    drops: [
      { item: 'bones', chance: 1, min: 1, max: 1 },
      { item: 'slime_goo', chance: 0.6, min: 1, max: 2 },
    ],
  },
  {
    id: 'goblin',
    name: 'Goblin',
    icon: '👺',
    description: 'Sneaky and quick.',
    level: 5,
    hp: 30,
    damage: 3,
    xp: 12,
    weakTo: 'ranged',
    drops: [
      { item: 'bones', chance: 1, min: 1, max: 2 },
      { item: 'coins', chance: 0.8, min: 5, max: 15 },
      { item: 'guam', chance: 0.3, min: 1, max: 1 },
    ],
  },
  {
    id: 'wolf',
    name: 'Wolf',
    icon: '🐺',
    description: 'Fast and territorial.',
    level: 10,
    hp: 55,
    damage: 6,
    xp: 18,
    weakTo: 'melee',
    frenzyAt: 0.5,
    drops: [
      { item: 'hide', chance: 1, min: 1, max: 2 },
      { item: 'bones', chance: 0.7, min: 1, max: 1 },
      { item: 'wolf_fang', chance: 0.5, min: 1, max: 1 },
    ],
  },
  {
    id: 'skeleton',
    name: 'Skeleton',
    icon: '💀',
    description: 'Rattling bones and iron.',
    level: 20,
    hp: 95,
    damage: 10,
    xp: 26,
    weakTo: 'magic',
    frenzyAt: 0.5,
    drops: [
      { item: 'bones', chance: 1, min: 2, max: 4 },
      { item: 'iron_ore', chance: 0.5, min: 1, max: 2 },
      { item: 'bone_shard', chance: 0.6, min: 1, max: 2 },
      { item: 'coins', chance: 0.6, min: 20, max: 60 },
    ],
  },
  {
    id: 'imp',
    name: 'Imp',
    icon: '😈',
    description: 'Flickers with rune energy.',
    level: 30,
    hp: 150,
    damage: 14,
    xp: 40,
    weakTo: 'ranged',
    frenzyAt: 0.5,
    drops: [
      { item: 'air_rune', chance: 0.9, min: 1, max: 3 },
      { item: 'uncut_gem', chance: 0.4, min: 1, max: 1 },
      { item: 'imp_ember', chance: 0.5, min: 1, max: 1 },
      { item: 'bones', chance: 0.5, min: 1, max: 2 },
    ],
  },
  {
    id: 'dragon',
    name: 'Green dragon',
    icon: '🐉',
    description: 'A long fight. Bring food.',
    level: 50,
    hp: 280,
    damage: 22,
    xp: 90,
    weakTo: 'magic',
    frenzyAt: 0.5,
    drops: [
      { item: 'bones', chance: 1, min: 3, max: 6 },
      { item: 'cut_gem', chance: 0.5, min: 1, max: 2 },
      { item: 'nature_rune', chance: 0.4, min: 1, max: 2 },
      { item: 'hide', chance: 0.6, min: 2, max: 4 },
      { item: 'dragon_scale', chance: 0.5, min: 1, max: 2 },
    ],
  },
]

export const MONSTER_BY_ID = new Map(MONSTERS.map((m) => [m.id, m]))

export function playerMaxHp(hpBonus: number, totalArmour: number, stamina = 0): number {
  return Math.round(20 + hpBonus * 20 + totalArmour * 2 + stamina * 3)
}

export function playerPower(
  combatSkillLevel: number,
  weaponPower: number,
  damageBonus: number,
  primary = 0,
  mastery = 0,
): number {
  return Math.max(
    1,
    Math.round(
      (3 + combatSkillLevel * 1.5 + weaponPower + primary * 0.5) * (1 + damageBonus + mastery),
    ),
  )
}

const ENRAGE_MAX = 3
const ENRAGE_DAMAGE_PER_STACK = 0.25

export function nextEnrage(prev: number, correct: boolean): number {
  if (correct) return Math.max(0, prev - 1)
  return Math.min(ENRAGE_MAX, prev + 1)
}

export function incomingDamage(monsterDamage: number, armour: number, enrage = 0): number {
  const base = Math.max(1, monsterDamage - armour)
  return Math.max(1, Math.round(base * (1 + ENRAGE_DAMAGE_PER_STACK * enrage)))
}

const FRENZY_DAMAGE_MULT = 1.25

export interface StrikeMods {
  crit: boolean
  haste: boolean
  weak: boolean
}

export function isWeakness(weakTo: string | undefined, style: string): boolean {
  return Boolean(weakTo && weakTo === style)
}

export function strikeDamage(power: number, powerBonus: number, mods: StrikeMods): number {
  const multiplier = (mods.crit ? 1.75 : 1) * (mods.haste ? 1.5 : 1) * (mods.weak ? 1.25 : 1)
  return Math.max(1, Math.round(power * (1 + powerBonus) * multiplier))
}

function isFrenzied(monster: MonsterDef, hp: number, maxHp: number): boolean {
  if (monster.frenzyAt === undefined || hp <= 0) return false
  return hp <= maxHp * monster.frenzyAt
}

export function monsterHitDamage(
  monster: MonsterDef,
  hp: number,
  maxHp: number,
  damage: number,
): { damage: number; frenzied: boolean } {
  const frenzied = isFrenzied(monster, hp, maxHp)
  return { damage: frenzied ? damage * FRENZY_DAMAGE_MULT : damage, frenzied }
}

export function rollDrops(
  drops: DropDef[],
  dropBonus: number,
  rand: () => number = Math.random,
): { item: string; count: number }[] {
  const out: { item: string; count: number }[] = []
  for (const d of drops) {
    if (rand() > Math.min(1, d.chance * (1 + dropBonus))) continue
    const count = d.min + Math.floor(rand() * (d.max - d.min + 1))
    if (count > 0) out.push({ item: d.item, count })
  }
  return out
}

export const FOOD_THRESHOLD_DEFAULT = 50
const FOOD_THRESHOLD_MIN = 10
const FOOD_THRESHOLD_MAX = 90

export function clampFoodThreshold(n: number): number {
  return Math.min(FOOD_THRESHOLD_MAX, Math.max(FOOD_THRESHOLD_MIN, n))
}
