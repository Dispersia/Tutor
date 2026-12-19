import type { CombatStyle } from '../skills'

export type * from './common'
export type * from './combatTypes'

export interface FurnitureDef {
  id: string
  itemId: string
  name: string
  icon: string
  comfort: number
  theme: string
  w: number
  h: number
}

export interface RoomDef {
  id: string
  name: string
  icon: string
  description: string
  width: number
  height: number
  startBuilt: boolean
  requiresHallTier?: number
  shellItem?: string
  tierUpShell?: string
  maxTier: number
  theme: string
}

export interface Placement {
  id: string
  itemId: string
  x: number
  y: number
  rotation: number
  flipped: boolean
  swatch: string
}

export interface ComfortBreakdown {
  total: number
  base: number
  themeBonus: number
  itemCount: number
  themes: { theme: string; count: number; bonus: number }[]
}

export type QuestKind = 'gather' | 'hunt' | 'explore'
export type QuestDifficulty = 1 | 2 | 3

export interface QuestDurationDef {
  id: string
  name: string
  ms: number
}

export interface RegionDef {
  id: string
  name: string
  icon: string
  description: string
  bossId: string
  requiredFame: number
  rumourFlag: string
  gatherItems: string[]
  huntMonsters: string[]
  exploreTargets: string[]
}

export interface QuestKindDef {
  kind: QuestKind
  name: string
  icon: string
  description: string
  tags: string[]
}

export interface QuestDifficultyDef {
  level: QuestDifficulty
  name: string
  levelReq: number
  durationMult: number
  rewardMult: number
  xpMult: number
  successPenalty: number
  minPurse: number
  fame: number
}

export interface QuestResultLoot {
  item: string
  count: number
}

export interface QuestStory {
  title: string
  lines: string[]
}

export interface QuestReward {
  success: boolean
  objective: QuestResultLoot[]
  bonus: QuestResultLoot[]
  gold: number
  fame: number
  xp: number
  heroLevelUps: string[]
}

export interface BossMoveDef {
  id: string
  name: string
  description: string
  power: number
  kind: BossMoveKind
  minPhase: number
  weight: number
}

type BossMoveKind = 'single' | 'all' | 'heavy' | 'buff'

interface BossPhaseDef {
  at: number
  name: string
  text: string
  damagePct: number
  defencePct: number
}

export interface BossDropDef {
  item: string
  chance: number
  min: number
  max: number
}

export interface BossDef {
  id: string
  name: string
  icon: string
  description: string
  region: string
  level: number
  hp: number
  attack: number
  defence: number
  speed: number
  xp: number
  weakTo: CombatStyle
  frenzyAt: number
  moves: BossMoveDef[]
  phases: BossPhaseDef[]
  drops: BossDropDef[]
  firstKillItem: string
  trophy: string
  reagent: string
  gearPool: string[]
  requires: { bossId?: string; fame?: number; rumour?: string }
}

export * from './combatTypes'
