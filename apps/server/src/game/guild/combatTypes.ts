import type { HeroId } from '../../ids'
import type { ArmourType, GearQuality, GearStats } from '../skills'
import type {
  GuildClassId,
  HeroBuild,
  HeroSkillDef,
  HeroStats,
  PartySynergy,
  PassiveDef,
} from './common'

export interface CombatStatus {
  shield: number
  taunt: number
  evade: number
  stun: number
  slow: number
  armourShred: number
  poison: number
  regen: number
  haste: number
  attackPct: number
  defencePct: number
  telegraph: number
}

export interface HeroCombatant {
  kind: 'hero'
  heroId: HeroId
  name: string
  classId: GuildClassId
  palette: string
  level: number
  talents: HeroBuild
  hp: number
  maxHp: number
  mp: number
  maxMp: number
  attack: number
  spell: number
  defence: number
  resist: number
  speed: number
  crit: number
  haste: number
  mastery: number
  lifesteal: number
  at: number
  cooldowns: Record<string, number>
  status: CombatStatus
  passiveUsed: boolean
  reviveUsed: boolean
  regenLeft: number
  regenPower: number
  poisonLeft: number
  poisonPower: number
}

export interface BossCombatant {
  kind: 'boss'
  bossId: string
  name: string
  icon: string
  hp: number
  maxHp: number
  attack: number
  defence: number
  speed: number
  at: number
  enrage: number
  phase: number
  frenzied: boolean
  poison: number
  poisonTurns: number
  status: CombatStatus
}

export interface TurnLogEntry {
  turn: number
  actor: string
  actorKind: 'hero' | 'boss' | 'system'
  name: string
  text: string
  damage?: number
  heal?: number
  crit?: boolean
  weak?: boolean
  correct?: boolean
  combo?: boolean
  turnName?: string
}

export interface BossFightState {
  boss: BossCombatant
  heroes: HeroCombatant[]
  combo: number
  turnCount: number
  synergy: PartySynergy
  contract: string
  powerBonus: number
  potionId: string | null
  foodEaten: number
  startedAt: number
  log: TurnLogEntry[]
  outcome: 'ongoing' | 'won' | 'lost'
  stolenGold?: number
  reward?: BossReward
}

interface BossReward {
  drops: { item: string; name: string; icon: string; count: number; quality?: string }[]
  gear: { instanceId: string; itemId: string; name: string; quality: string; gearScore: number }[]
  xp: number
  heroXp: { heroId: HeroId; name: string; xp: number; level: number; levelUp: boolean }[]
  firstKill: boolean
  story: string[]
  weekly?: { week: string; title: string; bestTurns: number; newBest: boolean }
}

export interface HeroActionChoice {
  skillId: string | null
  name: string
  mpCost: number
  description: string
  targetName: string
}

export interface TurnActor {
  actor: HeroCombatant | BossCombatant
  isHero: boolean
}

export interface HeroGearView {
  slot: GuildSlot
  instanceId?: string
  slotLabel: string
  itemId: string
  name: string
  icon: string
  quality: GearQuality
  stats: GearStats
  power: number
  armour: number
  gearScore: number
  missing: boolean
}

export type GuildSlot =
  'weapon' | 'offHand' | 'head' | 'chest' | 'hands' | 'feet' | 'trinket1' | 'trinket2'

export interface HeroView {
  id: HeroId
  name: string
  classId: GuildClassId
  className: string
  classIcon: string
  role: string
  personality: string
  palette: string
  level: number
  levelCap: number
  xp: number
  xpForNext: number
  active: boolean
  status: 'idle' | 'quest' | 'recovering'
  recoveryEndsAt: number
  hp: number | null
  maxHp: number
  mp: number
  maxMp: number
  stats: HeroStats
  build: HeroBuild
  actives: HeroSkillDef[]
  passives: PassiveDef[]
  gear: HeroGearView[]
  tags: string[]
  armourType?: ArmourType
}
