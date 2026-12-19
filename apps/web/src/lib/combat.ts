import { api } from './api'
import type { Grade, Instance, Stats } from './exercises'
import type { GearStats, ActiveSetBonusDTO } from './skills'

interface DropDef {
  item: string
  chance: number
  min: number
  max: number
}

export interface MonsterDTO {
  id: string
  name: string
  icon: string
  description: string
  level: number
  hp: number
  damage: number
  xp: number
  drops: DropDef[]
  weakTo?: string
  frenzyAt?: number
}

export interface CombatContractDTO {
  id: string
  name: string
  description: string
  damageMult: number
  xpMult: number
  dropBonus: number
  noFood: boolean
}

export interface EncounterDTO {
  monsterId: string
  monsterName: string
  monsterIcon: string
  monsterHp: number
  monsterMaxHp: number
  monsterDamage: number
  monsterLevel: number
  xpReward: number
  playerHp: number
  playerMaxHp: number
  potionId?: string | null
  foodEaten?: number
  totalDamage: number
  enrage: number
  contract: string
  frenzied: boolean
}

interface CombatPlayerDTO {
  skill: string
  combatStyle: string
  maxHp: number
  hp: number
  armour: number
  weaponPower: number
  power: number
  stats: GearStats
  crit: number
  haste: number
  mastery: number
  lifesteal: number
  gearScore: number
  setBonuses: ActiveSetBonusDTO[]
  level: number
}

export interface CombatResponse {
  monsters: MonsterDTO[]
  contracts: CombatContractDTO[]
  player: CombatPlayerDTO
  reviewCount: number
  encounter: EncounterDTO | null
  instance: Instance | null
  history: CombatDrillLog[]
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

export interface Buff {
  kind: 'power' | 'maxHp'
  value: number
}

export interface HitResult {
  correct: boolean
  skill: string
  damage: number
  crit: boolean
  haste: boolean
  monsterHp: number
  monsterMaxHp: number
  monsterDamage: number
  monsterLevel: number
  playerDamage: number
  playerHp: number
  playerMaxHp: number
  enrage: number
  weak: boolean
  frenzied: boolean
  contract: string
  outcome: 'ongoing' | 'won' | 'lost'
  drops: { item: string; count: number }[]
  xp: number
  ate: { item: string; heal: number; playerHp: number } | null
}

export const startFight = (monsterId: string, contract = 'standard') =>
  api<{
    monster: MonsterDTO
    encounter: EncounterDTO
    instance: Instance | null
    drank: { item: string; buff: Buff } | null
  }>('/api/combat/start', { method: 'POST', body: JSON.stringify({ monsterId, contract }) })

export const abandonFight = () => api<{ encounter: null }>('/api/combat/leave', { method: 'POST' })

export const COMBAT_TIME_LIMIT_MS = 10_000
export const COMBAT_SENTENCE_TIME_LIMIT_MS = 20_000

export function combatTimeLimitMs(sentence: boolean | undefined): number {
  return sentence ? COMBAT_SENTENCE_TIME_LIMIT_MS : COMBAT_TIME_LIMIT_MS
}

export const combatHit = (body: {
  exerciseId: string
  cardId: string
  answer: unknown
  timedOut?: boolean
}) =>
  api<{
    result: Grade
    hit: HitResult
    encounter: EncounterDTO | null
    instance: Instance | null
    history: CombatDrillLog[]
    stats: Stats
  }>('/api/combat/hit', { method: 'POST', body: JSON.stringify(body) })
