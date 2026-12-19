import { parseStats, statsOf } from '../gear'
import type { GearQuality, GearStats, ItemDef } from '../skills'

const QUALITY_WEIGHT: [GearQuality, number][] = [
  ['common', 1],
  ['uncommon', 0.75],
  ['rare', 0.3],
  ['epic', 0.08],
]

const AFFIX_KEYS = [
  'strength',
  'agility',
  'intellect',
  'stamina',
  'crit',
  'haste',
  'mastery',
] as const

const AFFIX_COUNT: Record<GearQuality, number> = {
  common: 1,
  uncommon: 2,
  rare: 2,
  epic: 3,
}

const QUALITY_MULT: Record<GearQuality, number> = {
  common: 1,
  uncommon: 1.35,
  rare: 1.75,
  epic: 2.25,
}

function rollQuality(level: number, rand: () => number, rareBonus = 0): GearQuality {
  const boost = 1 + Math.max(0, level - 1) * 0.08 + rareBonus
  const weighted = QUALITY_WEIGHT.map(([q, w]) => {
    if (q === 'common') return [q, w] as const
    return [q, w * boost] as const
  })
  const total = weighted.reduce((n, [, w]) => n + w, 0)
  let r = rand() * total
  for (const [q, w] of weighted) {
    r -= w
    if (r < 0) return q
  }
  return 'common'
}

function baseStatsOf(item: ItemDef): GearStats {
  return statsOf(item)
}

function addAffix(stats: GearStats, key: (typeof AFFIX_KEYS)[number], amount: number): void {
  stats[key] += Math.max(1, Math.round(amount))
}

function rollAffixes(
  stats: GearStats,
  level: number,
  quality: GearQuality,
  rand: () => number,
): void {
  const count = AFFIX_COUNT[quality]
  const used = new Set<number>()
  for (let i = 0; i < count; i++) {
    const index = Math.floor(rand() * AFFIX_KEYS.length) % AFFIX_KEYS.length
    const key = AFFIX_KEYS[(index + i) % AFFIX_KEYS.length]!
    if (used.has(AFFIX_KEYS.indexOf(key))) continue
    used.add(AFFIX_KEYS.indexOf(key))
    const scale = QUALITY_MULT[quality] * (1 + Math.max(0, level - 1) * 0.35)
    const isRating = key === 'crit' || key === 'haste' || key === 'mastery'
    addAffix(stats, key, (isRating ? 2 : 1.5) * scale)
  }
}

export interface RolledGear {
  quality: GearQuality
  stats: GearStats
  statsJson: string
  armour: number
  power: number
}

export function rollAffixGear(
  item: ItemDef,
  level: number,
  rand: () => number,
  rareBonus = 0,
): RolledGear {
  const quality = rollQuality(level, rand, rareBonus)
  const stats = { ...baseStatsOf(item) }
  rollAffixes(stats, level, quality, rand)
  const bonus = quality === 'common' ? 0 : quality === 'uncommon' ? 1 : quality === 'rare' ? 2 : 3
  return {
    quality,
    stats,
    statsJson: JSON.stringify(stats),
    armour: (item.armour ?? 0) + (item.armour ? bonus : 0),
    power: (item.power ?? 0) + (item.power ? bonus : 0),
  }
}

export function parseGearStats(json: string): GearStats {
  return parseStats(json)
}

export function qualityMultiplier(quality: GearQuality): number {
  return QUALITY_MULT[quality] ?? 1
}
