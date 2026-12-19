import type { GuildClassId, PairDef, PartySynergy, SynergyEffects, TriadDef } from './types'

const TRIADS: TriadDef[] = [
  {
    id: 'vanguard-expedition',
    name: 'Vanguard Expedition',
    classes: ['vanguard', 'ranger', 'mage'],
    description: '+15% attack and +10% rare drops. Combo: Tempest Volley.',
    effects: { damagePct: 0.15, rareDropsPct: 0.1 },
    comboName: 'Tempest Volley',
    comboPower: 2.2,
  },
  {
    id: 'halls-chosen',
    name: "Hall's Chosen",
    classes: ['vanguard', 'cleric', 'bard'],
    description: '+20% healing, party revive once.',
    effects: { healPct: 0.2, reviveOnce: true },
    comboName: 'Chorus of Shields',
    comboPower: 1.8,
  },
  {
    id: 'shadow-arcanum',
    name: 'Shadow Arcanum',
    classes: ['ranger', 'rogue', 'mage'],
    description: '+15% crit and a bonus quest loot roll.',
    effects: { critBonus: 0.15, rareDropsPct: 0.1 },
    comboName: 'Shadow Storm',
    comboPower: 2.4,
  },
  {
    id: 'iron-covenant',
    name: 'Iron Covenant',
    classes: ['vanguard', 'rogue', 'cleric'],
    description: '+15% armour and +15% boss reagent chance.',
    effects: { armourPct: 0.15, reagentPct: 0.15 },
    comboName: 'Iron Oath',
    comboPower: 2,
  },
  {
    id: 'choir-of-embers',
    name: 'Choir of Embers',
    classes: ['mage', 'cleric', 'bard'],
    description: '+20% elemental damage, +1 starting Combo.',
    effects: { elementalPct: 0.2, startingCombo: 1 },
    comboName: 'Ember Hymn',
    comboPower: 2.3,
  },
  {
    id: 'silver-tongues',
    name: 'Silver Tongues',
    classes: ['ranger', 'rogue', 'bard'],
    description: '+25% quest purse and fame, faster scouting.',
    effects: { goldPct: 0.25, famePct: 0.25, travelPct: 0.1 },
    comboName: 'Silver Cadence',
    comboPower: 1.9,
  },
]

const GENERIC_TRIAD: TriadDef = {
  id: 'guild-triad',
  name: 'Guild Triad',
  classes: [],
  description: '+8% attack and +1 starting Combo.',
  effects: { damagePct: 0.08, startingCombo: 1 },
  comboName: 'Guild Volley',
  comboPower: 1.8,
}

const PAIRS: PairDef[] = [
  {
    id: 'shield-and-bow',
    name: 'Outriders',
    pair: ['vanguard', 'ranger'],
    description: '+10% armour and +10% travel speed.',
    effects: { armourPct: 0.1, travelPct: 0.1 },
  },
  {
    id: 'runeguard',
    name: 'Runeguard',
    pair: ['vanguard', 'mage'],
    description: '+12% defence.',
    effects: { armourPct: 0.12 },
  },
  {
    id: 'hall-faith',
    name: 'Hall Faith',
    pair: ['vanguard', 'cleric'],
    description: '+10% healing received.',
    effects: { healPct: 0.1 },
  },
  {
    id: 'shadow-purse',
    name: 'Shadow Purse',
    pair: ['ranger', 'rogue'],
    description: '+10% gold from quests.',
    effects: { goldPct: 0.1 },
  },
  {
    id: 'arcane-cunning',
    name: 'Arcane Cunning',
    pair: ['mage', 'rogue'],
    description: '+8% crit chance and +10% rare drops.',
    effects: { critBonus: 0.08, rareDropsPct: 0.1 },
  },
  {
    id: 'lore-song',
    name: 'Lore Song',
    pair: ['mage', 'bard'],
    description: '+10% elemental damage and +10% quest fame.',
    effects: { elementalPct: 0.1, famePct: 0.1 },
  },
  {
    id: 'faith-song',
    name: 'Faith Song',
    pair: ['cleric', 'bard'],
    description: '+12% healing received.',
    effects: { healPct: 0.12 },
  },
  {
    id: 'arcane-volley',
    name: 'Arcane Volley',
    pair: ['ranger', 'mage'],
    description: '+10% crit chance.',
    effects: { critBonus: 0.1 },
  },
]

const PAIR_FALLBACK: PairDef = {
  id: 'guild-pair',
  name: 'Guild Pair',
  pair: ['vanguard', 'ranger'],
  description: '+5% attack.',
  effects: { damagePct: 0.05 },
}

function pairFor(a: GuildClassId, b: GuildClassId): PairDef {
  return (
    PAIRS.find(
      (p) => (p.pair[0] === a && p.pair[1] === b) || (p.pair[0] === b && p.pair[1] === a),
    ) ?? PAIR_FALLBACK
  )
}

function mergeEffects(...list: (SynergyEffects | undefined)[]): SynergyEffects {
  const out: SynergyEffects = {}
  for (const e of list) {
    if (!e) continue
    out.damagePct = (out.damagePct ?? 0) + (e.damagePct ?? 0)
    out.healPct = (out.healPct ?? 0) + (e.healPct ?? 0)
    out.critBonus = (out.critBonus ?? 0) + (e.critBonus ?? 0)
    out.armourPct = (out.armourPct ?? 0) + (e.armourPct ?? 0)
    out.travelPct = (out.travelPct ?? 0) + (e.travelPct ?? 0)
    out.rareDropsPct = (out.rareDropsPct ?? 0) + (e.rareDropsPct ?? 0)
    out.goldPct = (out.goldPct ?? 0) + (e.goldPct ?? 0)
    out.famePct = (out.famePct ?? 0) + (e.famePct ?? 0)
    out.elementalPct = (out.elementalPct ?? 0) + (e.elementalPct ?? 0)
    out.startingCombo = (out.startingCombo ?? 0) + (e.startingCombo ?? 0)
    out.reagentPct = (out.reagentPct ?? 0) + (e.reagentPct ?? 0)
    if (e.reviveOnce) out.reviveOnce = true
  }
  return out
}

function effectLabels(effects: SynergyEffects): string[] {
  const labels: string[] = []
  const pct = (v: number) => `${Math.round(v * 100)}%`
  if (effects.damagePct) labels.push(`+${pct(effects.damagePct)} attack`)
  if (effects.healPct) labels.push(`+${pct(effects.healPct)} healing`)
  if (effects.critBonus) labels.push(`+${pct(effects.critBonus)} crit`)
  if (effects.armourPct) labels.push(`+${pct(effects.armourPct)} armour`)
  if (effects.travelPct) labels.push(`${pct(effects.travelPct)} travel speed`)
  if (effects.rareDropsPct) labels.push(`+${pct(effects.rareDropsPct)} rare drops`)
  if (effects.goldPct) labels.push(`+${pct(effects.goldPct)} quest purse`)
  if (effects.famePct) labels.push(`+${pct(effects.famePct)} quest fame`)
  if (effects.elementalPct) labels.push(`+${pct(effects.elementalPct)} elemental damage`)
  if (effects.startingCombo) labels.push(`+${effects.startingCombo} starting Combo`)
  if (effects.reagentPct) labels.push(`+${pct(effects.reagentPct)} boss reagent chance`)
  if (effects.reviveOnce) labels.push('party revive once')
  return labels
}

export function partySynergy(classIds: GuildClassId[]): PartySynergy {
  const unique = [...new Set(classIds)]
  const triad = unique.length === 3 ? findTriad(unique) : undefined
  const pair = unique.length >= 2 ? pairFor(unique[0]!, unique[1]!) : undefined
  const counts = new Map<GuildClassId, number>()
  for (const c of classIds) counts.set(c, (counts.get(c) ?? 0) + 1)
  const hasDuplicate = [...counts.values()].some((n) => n > 1)
  const veteranPair = hasDuplicate && classIds.length >= 2
  const effects = mergeEffects(
    triad?.effects,
    pair?.effects,
    veteranPair ? { armourPct: 0.1 } : undefined,
  )
  const name = triad?.name ?? pair?.name ?? (veteranPair ? 'Veteran Pair' : 'Solo Adventurer')
  const description = triad?.description ?? pair?.description ?? 'A lone hero walks the road.'
  return {
    name,
    description,
    triad,
    pair: triad ? undefined : pair,
    veteranPair,
    effects,
    labels: effectLabels(effects),
    comboName: triad?.comboName,
  }
}

function findTriad(unique: GuildClassId[]): TriadDef | undefined {
  const exact = TRIADS.find(
    (t) => t.classes.length === unique.length && t.classes.every((c) => unique.includes(c)),
  )
  return exact ?? GENERIC_TRIAD
}
