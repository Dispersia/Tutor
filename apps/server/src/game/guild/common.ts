import type { HeroId } from '../../ids'
import type { CombatStyle, GearQuality, GearStats, PrimaryStat, Slot } from '../skills'

export type GuildClassId = 'vanguard' | 'ranger' | 'mage' | 'rogue' | 'cleric' | 'bard'

export interface HeroBuild {
  actives: string[]
  passive: string
}

export interface SkillEffect {
  kind:
    | 'stun'
    | 'armourShred'
    | 'taunt'
    | 'partyShield'
    | 'highCrit'
    | 'multi'
    | 'snare'
    | 'evade'
    | 'weakness'
    | 'delay'
    | 'barrier'
    | 'drain'
    | 'heal'
    | 'revive'
    | 'buff'
    | 'partyEvade'
    | 'poison'
    | 'steal'
    | 'sleep'
    | 'regen'
    | 'execute'
  value: number
}

export interface HeroSkillDef {
  id: string
  name: string
  description: string
  mpCost: number
  cooldown: number
  power: number
  hits?: number
  effect?: SkillEffect
}

export interface PassiveEffect {
  kind:
    | 'armourScaling'
    | 'secondWind'
    | 'crit'
    | 'questTravel'
    | 'weaknessDamage'
    | 'mpCost'
    | 'opportunist'
    | 'treasure'
    | 'healPotency'
    | 'sanctuary'
    | 'extraTurn'
    | 'charisma'
  value: number
}

export interface PassiveDef {
  id: string
  name: string
  description: string
  effect: PassiveEffect
}

interface HeroBaseStats {
  hp: number
  mp: number
  attack: number
  spell: number
  defence: number
  resist: number
  speed: number
  crit: number
  haste: number
}

export interface ClassDef {
  id: GuildClassId
  name: string
  icon: string
  role: string
  stat: PrimaryStat
  weaponTag: 'sword' | 'bow' | 'staff' | 'dagger' | 'mace' | 'lute'
  style: CombatStyle
  tags: string[]
  palette: string[]
  base: HeroBaseStats
  actives: HeroSkillDef[]
  passives: PassiveDef[]
  defaultBuild: HeroBuild
}

export interface HeroStats {
  maxHp: number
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
}

export interface HeroGearPiece {
  slot: Slot
  itemId: string
  instanceId?: string
  quality: GearQuality
  stats: GearStats
  armour: number
  power: number
  enchantStats?: Partial<GearStats>
}

export interface HeroInput {
  id: HeroId
  name: string
  classId: GuildClassId
  level: number
  personality: string
  palette: string
  talents: HeroBuild
  hp: number | null
  gear: HeroGearPiece[]
}

export interface SynergyEffects {
  damagePct?: number
  healPct?: number
  critBonus?: number
  armourPct?: number
  travelPct?: number
  rareDropsPct?: number
  goldPct?: number
  famePct?: number
  elementalPct?: number
  startingCombo?: number
  reagentPct?: number
  reviveOnce?: boolean
}

export interface TriadDef {
  id: string
  name: string
  classes: GuildClassId[]
  description: string
  effects: SynergyEffects
  comboName: string
  comboPower: number
}

export interface PairDef {
  id: string
  name: string
  pair: [GuildClassId, GuildClassId]
  description: string
  effects: SynergyEffects
}

export interface PartySynergy {
  name: string
  description: string
  triad?: TriadDef
  pair?: PairDef
  veteranPair: boolean
  effects: SynergyEffects
  labels: string[]
  comboName?: string
}
