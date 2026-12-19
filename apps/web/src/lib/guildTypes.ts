import type { GearStats } from './skills'
import type { BossBoardDTO } from './guildBossTypes'

export type * from './guildBossTypes'

interface ComfortBreakdown {
  total: number
  base: number
  themeBonus: number
  itemCount: number
  themes: { theme: string; count: number; bonus: number }[]
}

interface RoomTypeDTO {
  id: string
  name: string
  icon: string
  job: string
  description: string
  theme: string
  color: string
}

interface FurnitureDefDTO {
  id: string
  itemId: string
  name: string
  icon: string
  comfort: number
  theme: string
  w: number
  h: number
}

interface MapRoomViewDTO {
  id: string
  typeId: string
  name: string
  icon: string
  job: string
  color: string
  x: number
  y: number
  w: number
  h: number
  active: boolean
  complete: boolean
  floors: { total: number; placed: number }
  edges: { total: number; placed: number }
  doorLinked: boolean
}

interface GuildMapFurnitureDTO {
  id: string
  itemId: string
  roomId: string
  x: number
  y: number
  rotation: number
  flipped: boolean
  swatch: string
}

interface GuildMapDTO {
  width: number
  height: number
  floors: Record<string, string>
  edges: Record<string, 'wall' | 'door'>
  furniture: GuildMapFurnitureDTO[]
  furnitureCounts: Record<string, number>
  rooms: MapRoomViewDTO[]
}

interface DigestEntryDTO {
  id: string
  kind: string
  text: string
  data: Record<string, unknown>
  createdAt: number
}

interface GuildDigestDTO {
  entries: DigestEntryDTO[]
  suggestion: string
}

export interface GuildHallDTO {
  now: number
  fame: { earned: number; comfortBonus: number; total: number }
  comfort: ComfortBreakdown
  hallScore: number
  flags: Record<string, unknown>
  planks: number
  inventory: Record<string, number>
  map: GuildMapDTO
  catalog: { roomTypes: RoomTypeDTO[]; furniture: FurnitureDefDTO[]; swatches: string[] }
  digest: GuildDigestDTO
  trophies: { item: string; name: string; icon: string; bossId: string }[]
}

interface HeroSkillDTO {
  id: string
  name: string
  description: string
  mpCost: number
  cooldown: number
  power: number
  effect?: { kind: string; value: number }
}

interface HeroPassiveDTO {
  id: string
  name: string
  description: string
  effect: { kind: string; value: number }
}

interface HeroGearPieceDTO {
  slot: string
  instanceId?: string
  slotLabel: string
  itemId: string
  name: string
  icon: string
  quality: string
  stats: GearStats
  power: number
  armour: number
  gearScore: number
  missing: boolean
}

interface HeroStatsDTO {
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

export interface HeroDTO {
  id: string
  name: string
  classId: string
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
  stats: HeroStatsDTO
  build: { actives: string[]; passive: string }
  actives: HeroSkillDTO[]
  passives: HeroPassiveDTO[]
  gear: HeroGearPieceDTO[]
  tags: string[]
}

interface TavernOfferDTO {
  id: string
  name: string
  classId: string
  className: string
  icon: string
  role: string
  personality: string
  palette: string
  cost: number
  free: boolean
  recruited: boolean
  canAfford: boolean
  tags: string[]
}

export interface TavernDTO {
  day: string
  coins: number
  rosterCap: number
  activeCount: number
  rosterCount: number
  offers: TavernOfferDTO[]
  heroes: HeroDTO[]
}

export interface HeroGearInventoryDTO {
  id: string
  itemId: string
  name: string
  icon: string
  slot?: string
  heroSlot?: string
  quality: string
  gearScore: number
  stats: GearStats
  power: number
  armour: number
  enchant: string
  wornBy: string | null
  multiplier: number
}

export interface QuestViewDTO {
  id: string
  slot: number
  templateId: string
  kind: 'gather' | 'hunt' | 'explore'
  target: string
  region: string
  regionName: string
  difficulty: number
  durationMs: number
  purse: number
  feast: boolean
  party: 'locals' | 'heroes'
  heroIds: string[]
  heroNames: string[]
  startedAt: number
  endsAt: number
  resolvedAt: number
  active: boolean
  remainingMs: number
  chance: number | null
  story: { title: string; lines: string[] } | null
  result: {
    success: boolean
    objective: { item: string; count: number }[]
    bonus: { item: string; count: number }[]
    gold: number
    fame: number
    xp: number
    heroLevelUps: string[]
  } | null
}

interface RegionDTO {
  id: string
  name: string
  icon: string
  description: string
  bossId: string
  requiredFame: number
  unlocked: boolean
  lockReason: string | null
  targets: { gather: string[]; hunt: string[]; explore: string[] }
}

export interface QuestsDTO {
  slots: number
  activeCount: number
  regions: RegionDTO[]
  kinds: { kind: string; name: string; icon: string; description: string; tags: string[] }[]
  difficulties: {
    level: number
    name: string
    levelReq: number
    rewardMult: number
    minPurse: number
    fame: number
  }[]
  durations: { id: string; name: string; ms: number }[]
  active: QuestViewDTO[]
  recent: QuestViewDTO[]
  comfortBonus: number
  feastAvailable: boolean
  feastCost: number
}

export interface GuildView extends GuildHallDTO {
  tavern: TavernDTO
  gear: HeroGearInventoryDTO[]
  quests: QuestsDTO
  boss: BossBoardDTO
}
