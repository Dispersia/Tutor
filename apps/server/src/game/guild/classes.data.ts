import type { ClassDef, GuildClassId, HeroBuild } from './types'

export const CLASSES: ClassDef[] = [
  {
    id: 'vanguard',
    name: 'Vanguard',
    icon: '🛡️',
    role: 'Tank / melee',
    stat: 'strength',
    weaponTag: 'sword',
    style: 'melee',
    tags: ['Strength', 'Guard'],
    palette: ['#c98a5e', '#7a4b32', '#e7c9a9'],
    base: {
      hp: 46,
      mp: 16,
      attack: 7,
      spell: 1,
      defence: 6,
      resist: 2,
      speed: 8,
      crit: 0.05,
      haste: 0,
    },
    actives: [
      {
        id: 'shield-bash',
        name: 'Shield Bash',
        description: 'Strike for 110% and stun the boss for a turn.',
        mpCost: 6,
        cooldown: 2,
        power: 1.1,
        effect: { kind: 'stun', value: 1 },
      },
      {
        id: 'cleave',
        name: 'Cleave',
        description: 'Hit for 125% and shred 25% of boss armour.',
        mpCost: 7,
        cooldown: 2,
        power: 1.25,
        effect: { kind: 'armourShred', value: 0.25 },
      },
      {
        id: 'taunt',
        name: 'Taunt',
        description: 'Draw the boss next blow and chip for 40%.',
        mpCost: 4,
        cooldown: 3,
        power: 0.4,
        effect: { kind: 'taunt', value: 2 },
      },
      {
        id: 'iron-skin',
        name: 'Iron Skin',
        description: 'Give every ally a protective shield.',
        mpCost: 8,
        cooldown: 3,
        power: 0.25,
        effect: { kind: 'partyShield', value: 14 },
      },
    ],
    passives: [
      {
        id: 'bulwark',
        name: 'Bulwark',
        description: 'Armour grows as HP drops.',
        effect: { kind: 'armourScaling', value: 0.5 },
      },
      {
        id: 'second-wind',
        name: 'Second Wind',
        description: 'Heal once when dropping under 30% HP.',
        effect: { kind: 'secondWind', value: 0.25 },
      },
    ],
    defaultBuild: { actives: ['shield-bash', 'cleave', 'taunt'], passive: 'bulwark' },
  },
  {
    id: 'ranger',
    name: 'Ranger',
    icon: '🏹',
    role: 'Physical DPS',
    stat: 'agility',
    weaponTag: 'bow',
    style: 'ranged',
    tags: ['Agility', 'Scouting'],
    palette: ['#7fa36b', '#3f5c38', '#d8e2bf'],
    base: {
      hp: 34,
      mp: 18,
      attack: 8,
      spell: 1,
      defence: 3,
      resist: 2,
      speed: 12,
      crit: 0.12,
      haste: 0.02,
    },
    actives: [
      {
        id: 'aimed-shot',
        name: 'Aimed Shot',
        description: 'A high-crit shot for 160% damage.',
        mpCost: 6,
        cooldown: 1,
        power: 1.6,
        effect: { kind: 'highCrit', value: 0.3 },
      },
      {
        id: 'volley',
        name: 'Volley',
        description: 'Three hits of 45% damage.',
        mpCost: 8,
        cooldown: 2,
        power: 0.45,
        hits: 3,
        effect: { kind: 'multi', value: 3 },
      },
      {
        id: 'snare',
        name: 'Snare',
        description: 'Chip for 60% and slow the boss turn order.',
        mpCost: 5,
        cooldown: 3,
        power: 0.6,
        effect: { kind: 'snare', value: 0.35 },
      },
      {
        id: 'camouflage',
        name: 'Camouflage',
        description: 'Vanish and evade the next boss blow.',
        mpCost: 5,
        cooldown: 3,
        power: 0,
        effect: { kind: 'evade', value: 1 },
      },
    ],
    passives: [
      {
        id: 'keen-eye',
        name: 'Keen Eye',
        description: '+15% crit chance.',
        effect: { kind: 'crit', value: 0.15 },
      },
      {
        id: 'pathfinder',
        name: 'Pathfinder',
        description: 'Hero quests take 20% less time.',
        effect: { kind: 'questTravel', value: 0.2 },
      },
    ],
    defaultBuild: { actives: ['aimed-shot', 'volley', 'snare'], passive: 'keen-eye' },
  },
  {
    id: 'mage',
    name: 'Mage',
    icon: '🔮',
    role: 'Magic DPS',
    stat: 'intellect',
    weaponTag: 'staff',
    style: 'magic',
    tags: ['Intellect', 'Lore'],
    palette: ['#8d8ce0', '#4a4a99', '#d9d9ff'],
    base: {
      hp: 30,
      mp: 30,
      attack: 2,
      spell: 9,
      defence: 2,
      resist: 5,
      speed: 9,
      crit: 0.06,
      haste: 0,
    },
    actives: [
      {
        id: 'fireball',
        name: 'Fireball',
        description: 'Burst for 135% magic damage and bonus weakness damage.',
        mpCost: 8,
        cooldown: 1,
        power: 1.35,
        effect: { kind: 'weakness', value: 0.25 },
      },
      {
        id: 'frost-nova',
        name: 'Frost Nova',
        description: 'Chill for 70% and delay the boss turn.',
        mpCost: 7,
        cooldown: 2,
        power: 0.7,
        effect: { kind: 'delay', value: 0.3 },
      },
      {
        id: 'arcane-shield',
        name: 'Arcane Shield',
        description: 'Wrap yourself in a barrier.',
        mpCost: 8,
        cooldown: 3,
        power: 0,
        effect: { kind: 'barrier', value: 18 },
      },
      {
        id: 'drain',
        name: 'Drain',
        description: 'Deal 100% damage and restore MP.',
        mpCost: 6,
        cooldown: 2,
        power: 1,
        effect: { kind: 'drain', value: 8 },
      },
    ],
    passives: [
      {
        id: 'elemental-mastery',
        name: 'Elemental Mastery',
        description: '+35% damage against a weakness.',
        effect: { kind: 'weaknessDamage', value: 0.35 },
      },
      {
        id: 'mana-font',
        name: 'Mana Font',
        description: 'Skills cost 25% less MP.',
        effect: { kind: 'mpCost', value: 0.25 },
      },
    ],
    defaultBuild: { actives: ['fireball', 'frost-nova', 'drain'], passive: 'elemental-mastery' },
  },
]

export const CLASS_BY_ID = new Map<GuildClassId, ClassDef>(CLASSES.map((c) => [c.id, c]))

export function classOf(id: string): ClassDef {
  return CLASS_BY_ID.get(id as GuildClassId) ?? CLASSES[0]!
}

export function passiveOf(classDef: ClassDef, passiveId: string) {
  return classDef.passives.find((p) => p.id === passiveId)
}

export function defaultBuildFor(classId: GuildClassId): HeroBuild {
  const def = CLASS_BY_ID.get(classId) ?? CLASSES[0]!
  return {
    actives: [...def.defaultBuild.actives],
    passive: def.defaultBuild.passive,
  }
}
