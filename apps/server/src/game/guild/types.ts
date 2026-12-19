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

interface Placement {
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

export interface RoomTypeDef {
  id: string
  name: string
  icon: string
  job: string
  description: string
  theme: string
  color: string
}

export interface MapRoom {
  id: string
  typeId: string
  x: number
  y: number
  w: number
  h: number
}

export type MapEdgeKind = 'wall' | 'door'

export interface MapEdgeRef {
  orientation: 'h' | 'v'
  x: number
  y: number
}

export interface MapFurniturePlacement extends Placement {
  roomId: string
}

export interface GuildMapState {
  width: number
  height: number
  floors: Record<string, string>
  edges: Record<string, MapEdgeKind>
  rooms: MapRoom[]
  furniture: MapFurniturePlacement[]
}

export interface MapRoomStatus extends MapRoom {
  active: boolean
  complete: boolean
  floors: { total: number; placed: number }
  edges: { total: number; placed: number }
  doorLinked: boolean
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
