import type { SkillId } from './skills'

export interface WorkshopUpgrade {
  id: string
  name: string
  icon: string
  description: string
  cost: number
  skill: SkillId | null
  level: number
}

export const WORKSHOP_UPGRADES: WorkshopUpgrade[] = [
  {
    id: 'campfire',
    name: 'Campfire',
    icon: '🔥',
    description: 'A warm hearth where every workshop begins.',
    cost: 0,
    skill: null,
    level: 1,
  },
  {
    id: 'mine-headframe',
    name: 'Mine headframe',
    icon: '⛏️',
    description: 'A timber frame over the shaft.',
    cost: 20,
    skill: 'mining',
    level: 2,
  },
  {
    id: 'smithy',
    name: 'Smithy',
    icon: '🔨',
    description: 'A proper forge with a roaring bellows.',
    cost: 50,
    skill: 'blacksmithing',
    level: 2,
  },
  {
    id: 'kitchen',
    name: 'Kitchen',
    icon: '🍳',
    description: 'A stove and a smokehouse for your catch.',
    cost: 90,
    skill: 'cooking',
    level: 2,
  },
  {
    id: 'herb-garden',
    name: 'Herb garden',
    icon: '🌿',
    description: 'Neat beds of herbs behind the hut.',
    cost: 140,
    skill: 'farming',
    level: 2,
  },
  {
    id: 'rune-altar',
    name: 'Rune altar',
    icon: '🔮',
    description: 'A standing stone humming with essence.',
    cost: 200,
    skill: 'runecrafting',
    level: 3,
  },
  {
    id: 'gem-bench',
    name: 'Gem bench',
    icon: '💎',
    description: 'A jeweller’s bench with a cutting wheel.',
    cost: 280,
    skill: 'jewelcrafting',
    level: 3,
  },
  {
    id: 'enchanter-tower',
    name: 'Enchanter tower',
    icon: '🔯',
    description: 'A tall tower that glows at dusk.',
    cost: 380,
    skill: 'enchanting',
    level: 3,
  },
  {
    id: 'trophy-hall',
    name: 'Trophy hall',
    icon: '🏆',
    description: 'A hall to display your greatest finds.',
    cost: 500,
    skill: 'agility',
    level: 5,
  },
]

export const WORKSHOP_BY_ID = new Map(WORKSHOP_UPGRADES.map((u) => [u.id, u]))
