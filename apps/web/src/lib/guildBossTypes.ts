import type { Instance } from './exercises'

interface BossMoveDTO {
  id: string
  name: string
  description: string
  power: number
  kind: string
  minPhase: number
  weight: number
}

export interface BossDTO {
  id: string
  name: string
  icon: string
  description: string
  region: string
  regionName: string
  level: number
  hp: number
  attack: number
  defence: number
  speed: number
  xp: number
  weakTo: string
  frenzyAt: number
  moves: BossMoveDTO[]
  phases: { at: number; name: string; text: string }[]
  drops: { item: string; chance: number; min: number; max: number }[]
  firstKillItem: string
  reagent: string
  unlocked: boolean
  lockReason: string | null
  kills: number
}

interface BossContractDTO {
  id: string
  name: string
  description: string
  damageMult: number
  xpMult: number
  dropBonus: number
  noFood: boolean
}

interface CombatStatusDTO {
  shield: number
  taunt: number
  evade: number
  stun: number
  slow: number
  armourShred: number
  regen: number
  haste: number
  attackPct: number
  defencePct: number
  telegraph: number
}

interface HeroCombatantDTO {
  kind: 'hero'
  heroId: string
  name: string
  classId: string
  palette: string
  level: number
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
  status: CombatStatusDTO
}

interface BossCombatantDTO {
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
  status: CombatStatusDTO
}

interface TurnLogDTO {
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

export interface BossRewardDTO {
  drops: { item: string; name: string; icon: string; count: number }[]
  gear: { instanceId: string; itemId: string; name: string; quality: string; gearScore: number }[]
  xp: number
  heroXp: { heroId: string; name: string; xp: number; level: number; levelUp: boolean }[]
  firstKill: boolean
  story: string[]
  weekly?: { week: string; title: string; bestTurns: number; newBest: boolean }
}

export interface BossFightStateDTO {
  boss: BossCombatantDTO
  heroes: HeroCombatantDTO[]
  combo: number
  turnCount: number
  synergy: {
    name: string
    description: string
    labels: string[]
    comboName?: string
  }
  contract: string
  powerBonus: number
  potionId: string | null
  foodEaten: number
  log: TurnLogDTO[]
  outcome: 'ongoing' | 'won' | 'lost'
  reward?: BossRewardDTO
}

export interface BossPreviewTurnDTO {
  actorId: string
  kind: 'hero' | 'boss'
  name: string
  icon: string
  at: number
}

export interface BossEncounterDTO {
  bossId: string
  state: BossFightStateDTO
  preview: BossPreviewTurnDTO[]
  actor: { kind: 'hero' | 'boss'; name: string } | null
  action: {
    skillId: string | null
    name: string
    mpCost: number
    description: string
    targetName: string
  } | null
  heroId: string | null
  history: { cardId: string; exerciseId: string; prompt: string; correct: boolean }[]
}

interface BossPartyHeroDTO {
  id: string
  name: string
  classId: string
  level: number
  active: boolean
  status: string
  hp: number | null
  recoveryEndsAt: number
}

export interface BossBoardDTO {
  bosses: BossDTO[]
  contracts: BossContractDTO[]
  encounter: BossEncounterDTO | null
  heroes: BossPartyHeroDTO[]
  instance: Instance | null
  reviewCount: number
  scouted: boolean
  weekly: {
    week: string
    bossId: string
    bossName: string
    bossIcon: string
    contractId: string
    contractName: string
    title: string
    bestTurns: number | null
    unlocked: boolean
    lockReason: string | null
  }
}
