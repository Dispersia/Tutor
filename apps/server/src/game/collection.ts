interface AchievementCtx {
  items: Map<string, number>
  monsters: Map<string, number>
  levels: Map<string, number>
  accountLevel: number
  equipped: number
  coins: number
}

export interface AchievementDef {
  id: string
  name: string
  description: string
  icon: string
  unlocked: (ctx: AchievementCtx) => boolean
}

const skillAt = (ctx: AchievementCtx, skill: string, level: number): boolean =>
  (ctx.levels.get(skill) ?? 1) >= level

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first-gather',
    name: 'First harvest',
    description: 'Gather your first material',
    icon: '🌱',
    unlocked: (c) => c.items.size > 0,
  },
  {
    id: 'collector',
    name: 'Collector',
    description: 'Discover 20 different items',
    icon: '📦',
    unlocked: (c) => c.items.size >= 20,
  },
  {
    id: 'slime-slayer',
    name: 'Slime slayer',
    description: 'Defeat a slime',
    icon: '🟢',
    unlocked: (c) => (c.monsters.get('slime') ?? 0) >= 1,
  },
  {
    id: 'goblin-hunter',
    name: 'Goblin hunter',
    description: 'Defeat a goblin',
    icon: '👺',
    unlocked: (c) => (c.monsters.get('goblin') ?? 0) >= 1,
  },
  {
    id: 'beast-tamer',
    name: 'Beast tamer',
    description: 'Defeat a wolf',
    icon: '🐺',
    unlocked: (c) => (c.monsters.get('wolf') ?? 0) >= 1,
  },
  {
    id: 'bone-breaker',
    name: 'Bone breaker',
    description: 'Defeat a skeleton',
    icon: '💀',
    unlocked: (c) => (c.monsters.get('skeleton') ?? 0) >= 1,
  },
  {
    id: 'demon-bane',
    name: 'Demon bane',
    description: 'Defeat an imp',
    icon: '😈',
    unlocked: (c) => (c.monsters.get('imp') ?? 0) >= 1,
  },
  {
    id: 'dragon-slayer',
    name: 'Dragon slayer',
    description: 'Defeat a green dragon',
    icon: '🐉',
    unlocked: (c) => (c.monsters.get('dragon') ?? 0) >= 1,
  },
  {
    id: 'apprentice-smith',
    name: 'Apprentice smith',
    description: 'Reach Blacksmithing level 5',
    icon: '🔨',
    unlocked: (c) => skillAt(c, 'blacksmithing', 5),
  },
  {
    id: 'seasoned-miner',
    name: 'Seasoned miner',
    description: 'Reach Mining level 5',
    icon: '⛏️',
    unlocked: (c) => skillAt(c, 'mining', 5),
  },
  {
    id: 'enchanter',
    name: 'Enchanter',
    description: 'Reach Enchanting level 3',
    icon: '🔯',
    unlocked: (c) => skillAt(c, 'enchanting', 3),
  },
  {
    id: 'gearmaster',
    name: 'Gearmaster',
    description: 'Equip 8 pieces of gear at once',
    icon: '🛡️',
    unlocked: (c) => c.equipped >= 8,
  },
  {
    id: 'wealthy',
    name: 'Deep pockets',
    description: 'Hold 100 coins at once',
    icon: '🪙',
    unlocked: (c) => c.coins >= 100,
  },
  {
    id: 'level-10',
    name: 'Level 10',
    description: 'Reach account level 10',
    icon: '🌟',
    unlocked: (c) => c.accountLevel >= 10,
  },
]
