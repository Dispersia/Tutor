import type { Cost, GearStats, Slot } from './types'
import { essenceId, type EssenceId } from './essences'

interface ToolEnchantEffect {
  kind: 'speed' | 'yield'
  value: number
}

export interface EnchantDef {
  id: string
  name: string
  slot: Slot
  stat?: keyof GearStats
  value: number
  level: number
  tier: number
  reagents: Cost[]
  tool?: ToolEnchantEffect
}

const SLOT_WORD: Partial<Record<Slot, string>> = {
  head: 'helm',
  neck: 'amulet',
  chest: 'chest',
  waist: 'belt',
  legs: 'greaves',
  feet: 'boots',
  hands: 'gloves',
  mainHand: 'blade',
  offHand: 'guard',
  ring1: 'ring',
  trinket1: 'charm',
}

function familyForStat(stat: keyof GearStats): EssenceId {
  if (stat === 'agility') return 'leather'
  if (stat === 'intellect') return 'cloth'
  if (stat === 'crit' || stat === 'haste' || stat === 'mastery') return 'gem'
  return 'metal'
}

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1)

const ENCHANT_TABLE: [Slot, keyof GearStats, number][] = [
  ['head', 'stamina', 2],
  ['head', 'intellect', 6],
  ['head', 'crit', 14],
  ['head', 'haste', 22],
  ['neck', 'intellect', 4],
  ['neck', 'mastery', 10],
  ['neck', 'stamina', 18],
  ['neck', 'crit', 26],
  ['chest', 'stamina', 3],
  ['chest', 'strength', 5],
  ['chest', 'agility', 9],
  ['chest', 'intellect', 13],
  ['chest', 'haste', 18],
  ['chest', 'crit', 25],
  ['waist', 'stamina', 3],
  ['waist', 'agility', 6],
  ['waist', 'haste', 9],
  ['waist', 'mastery', 15],
  ['legs', 'stamina', 4],
  ['legs', 'agility', 7],
  ['legs', 'strength', 8],
  ['legs', 'intellect', 12],
  ['legs', 'haste', 20],
  ['feet', 'agility', 3],
  ['feet', 'stamina', 11],
  ['feet', 'haste', 16],
  ['feet', 'crit', 21],
  ['hands', 'strength', 6],
  ['hands', 'intellect', 8],
  ['hands', 'crit', 12],
  ['hands', 'haste', 20],
  ['hands', 'mastery', 24],
  ['mainHand', 'strength', 5],
  ['mainHand', 'agility', 7],
  ['mainHand', 'intellect', 9],
  ['mainHand', 'mastery', 10],
  ['mainHand', 'crit', 16],
  ['mainHand', 'haste', 24],
  ['offHand', 'stamina', 4],
  ['offHand', 'crit', 8],
  ['offHand', 'haste', 13],
  ['offHand', 'mastery', 19],
  ['offHand', 'intellect', 23],
  ['ring1', 'crit', 5],
  ['ring1', 'haste', 7],
  ['ring1', 'mastery', 12],
  ['ring1', 'stamina', 16],
  ['ring1', 'intellect', 20],
  ['trinket1', 'stamina', 6],
  ['trinket1', 'crit', 11],
  ['trinket1', 'mastery', 14],
  ['trinket1', 'haste', 21],
  ['trinket1', 'agility', 25],
]

interface ReagentTier {
  ore: string
  combat: string
}

const REAGENT_TIERS: ReagentTier[] = [
  { ore: 'copper_ore', combat: 'slime_goo' },
  { ore: 'iron_ore', combat: 'wolf_fang' },
  { ore: 'coal', combat: 'bone_shard' },
  { ore: 'mythril_ore', combat: 'imp_ember' },
  { ore: 'adamant_ore', combat: 'dragon_scale' },
]

const ENCHANT_TIER_MAX = REAGENT_TIERS.length

function enchantTier(level: number): number {
  return Math.min(ENCHANT_TIER_MAX, Math.max(1, Math.ceil(level / 10)))
}

const TOOL_ENCHANT_REAGENTS: Cost[] = [
  { item: essenceId('metal'), count: 1 },
  { item: 'copper_ore', count: 5 },
  { item: 'slime_goo', count: 1 },
]

const TOOL_ENCHANTS: EnchantDef[] = [
  {
    id: 'tool:speed',
    name: 'Honed edge',
    slot: 'tool',
    value: 0.25,
    level: 5,
    tier: 1,
    reagents: TOOL_ENCHANT_REAGENTS,
    tool: { kind: 'speed', value: 0.25 },
  },
  {
    id: 'tool:yield',
    name: 'Bountiful edge',
    slot: 'tool',
    value: 0.25,
    level: 5,
    tier: 1,
    reagents: TOOL_ENCHANT_REAGENTS,
    tool: { kind: 'yield', value: 0.25 },
  },
]

const BOSS_ENCHANTS: EnchantDef[] = [
  {
    id: 'boss:might',
    name: 'Core-forged might',
    slot: 'mainHand',
    stat: 'strength',
    value: 8,
    level: 1,
    tier: 5,
    reagents: [
      { item: 'boss_core', count: 1 },
      { item: essenceId('metal'), count: 2 },
    ],
  },
  {
    id: 'boss:ward',
    name: 'Core-bound ward',
    slot: 'chest',
    stat: 'stamina',
    value: 10,
    level: 1,
    tier: 5,
    reagents: [
      { item: 'boss_core', count: 1 },
      { item: essenceId('cloth'), count: 2 },
    ],
  },
]

export const ENCHANTS: EnchantDef[] = [
  ...ENCHANT_TABLE.map(([slot, stat, level]) => {
    const tier = enchantTier(level)
    const reagent = REAGENT_TIERS[tier - 1]!
    const reagents: Cost[] = [
      { item: essenceId(familyForStat(stat)), count: Math.max(1, Math.round(level / 4)) },
      { item: reagent.ore, count: 10 * tier + level },
      { item: reagent.combat, count: tier },
    ]
    return {
      id: `${slot}:${stat}`,
      name: `${cap(stat)} ${SLOT_WORD[slot] ?? 'piece'}`,
      slot,
      stat,
      value: 1 + Math.floor(level / 4),
      level,
      tier,
      reagents,
    }
  }),
  ...TOOL_ENCHANTS,
  ...BOSS_ENCHANTS,
]

export const ENCHANT_BY_ID = new Map(ENCHANTS.map((e) => [e.id, e]))
