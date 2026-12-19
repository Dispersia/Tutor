import type { QuestDifficultyDef, QuestDurationDef, QuestKindDef, RegionDef } from './types'

export const QUEST_KINDS: QuestKindDef[] = [
  {
    kind: 'gather',
    name: 'Gather',
    icon: '🌾',
    description: 'Deliver materials from the region.',
    tags: ['Strength', 'Scouting'],
  },
  {
    kind: 'hunt',
    name: 'Hunt',
    icon: '⚔️',
    description: 'Clear monsters from the wilds.',
    tags: ['Strength', 'Agility'],
  },
  {
    kind: 'explore',
    name: 'Explore',
    icon: '🗺️',
    description: 'Chart the roads and find rumours.',
    tags: ['Scouting', 'Lore'],
  },
]

export const QUEST_KIND_BY_ID = new Map(QUEST_KINDS.map((k) => [k.kind, k]))

export const QUEST_DIFFICULTIES: QuestDifficultyDef[] = [
  {
    level: 1,
    name: 'Easy',
    levelReq: 1,
    durationMult: 1,
    rewardMult: 1,
    xpMult: 1,
    successPenalty: 0.05,
    minPurse: 20,
    fame: 3,
  },
  {
    level: 2,
    name: 'Normal',
    levelReq: 3,
    durationMult: 1,
    rewardMult: 1.6,
    xpMult: 1.5,
    successPenalty: 0.1,
    minPurse: 50,
    fame: 6,
  },
  {
    level: 3,
    name: 'Hard',
    levelReq: 6,
    durationMult: 1,
    rewardMult: 2.4,
    xpMult: 2.2,
    successPenalty: 0.18,
    minPurse: 110,
    fame: 12,
  },
]

const QUEST_DIFFICULTY_BY_LEVEL = new Map(QUEST_DIFFICULTIES.map((d) => [d.level, d]))

export const QUEST_DURATIONS: QuestDurationDef[] = [
  { id: 'quick', name: 'Quick · 1 min', ms: 60_000 },
  { id: 'standard', name: 'Standard · 5 min', ms: 300_000 },
  { id: 'long', name: 'Long · 15 min', ms: 900_000 },
]

export const QUEST_DURATION_BY_ID = new Map(QUEST_DURATIONS.map((d) => [d.id, d]))

export const DURATION_REWARD_MULT: Record<string, number> = {
  quick: 0.55,
  standard: 1,
  long: 1.85,
}

export const REGIONS: RegionDef[] = [
  {
    id: 'greenwold',
    name: 'Greenwold',
    icon: '🌿',
    description: 'Quiet woodland roads near the hall.',
    bossId: 'slime',
    requiredFame: 0,
    rumourFlag: 'rumour:greenwold',
    gatherItems: ['oak_log', 'copper_ore', 'raw_shrimp', 'guam'],
    huntMonsters: ['slime', 'goblin'],
    exploreTargets: ['Old Mill', 'Waystone Path', 'Mossy Ruin'],
  },
  {
    id: 'whisperwood',
    name: 'Whisperwood',
    icon: '🌲',
    description: 'Deep woods where goblin bands camp.',
    bossId: 'goblin',
    requiredFame: 15,
    rumourFlag: 'rumour:whisperwood',
    gatherItems: ['willow_log', 'iron_ore', 'raw_trout', 'tarromin'],
    huntMonsters: ['goblin', 'wolf'],
    exploreTargets: ['Goblin Camp', 'Hollow Tree', 'Old Watchtower'],
  },
  {
    id: 'emberfall',
    name: 'Emberfall',
    icon: '🔥',
    description: 'Ashen hills where the great wolf prowls.',
    bossId: 'wolf',
    requiredFame: 45,
    rumourFlag: 'rumour:emberfall',
    gatherItems: ['maple_log', 'coal', 'raw_lobster', 'harralander'],
    huntMonsters: ['wolf', 'skeleton'],
    exploreTargets: ['Ember Ridge', 'Burnt Chapel', 'Wolf Den'],
  },
  {
    id: 'ashen_vault',
    name: 'Ashen Vault',
    icon: '🏛️',
    description: 'Old catacombs beneath the burnt hills.',
    bossId: 'skeleton',
    requiredFame: 80,
    rumourFlag: 'rumour:ashen_vault',
    gatherItems: ['yew_log', 'mithril_ore', 'ranarr', 'raw_lobster'],
    huntMonsters: ['skeleton', 'wolf'],
    exploreTargets: ['Vault Door', 'Bone Stair', 'Sealed Archive'],
  },
  {
    id: 'cinder_rift',
    name: 'Cinder Rift',
    icon: '🌋',
    description: 'A smoking crack full of imps and rune fire.',
    bossId: 'imp',
    requiredFame: 120,
    rumourFlag: 'rumour:cinder_rift',
    gatherItems: ['yew_log', 'adamant_ore', 'ranarr', 'rune_essence'],
    huntMonsters: ['imp', 'skeleton'],
    exploreTargets: ['Rift Edge', 'Rune Forge', 'Cinder Bridge'],
  },
  {
    id: 'dragonspire',
    name: 'Dragonspire',
    icon: '🐉',
    description: 'The high crag where the green dragon nests.',
    bossId: 'dragon',
    requiredFame: 170,
    rumourFlag: 'rumour:dragonspire',
    gatherItems: ['yew_log', 'adamant_ore', 'ranarr', 'nature_rune'],
    huntMonsters: ['dragon', 'imp'],
    exploreTargets: ['Dragon Roost', 'High Pass', 'Broken Spire'],
  },
]

export const REGION_BY_ID = new Map(REGIONS.map((r) => [r.id, r]))

export const NEXT_RUMOUR: Record<string, string> = {
  greenwold: 'rumour:whisperwood',
  whisperwood: 'rumour:emberfall',
  emberfall: 'rumour:ashen_vault',
  ashen_vault: 'rumour:cinder_rift',
  cinder_rift: 'rumour:dragonspire',
}

export function difficultyOf(level: number): QuestDifficultyDef {
  return QUEST_DIFFICULTY_BY_LEVEL.get(level as 1 | 2 | 3) ?? QUEST_DIFFICULTIES[0]!
}

const STORY_OPENERS = [
  'The road out of {region} was quieter than expected.',
  'Rain followed the party through {region}.',
  'They left at dawn with fresh supplies and a map of {region}.',
  'The locals in {region} had plenty of rumours.',
]

const STORY_MIDDLES = [
  '{hero} scouted ahead and kept the party clear of trouble.',
  '{hero} traded stories with a traveller on the road.',
  '{hero} held the rear while the others pressed on.',
  '{hero} found a dry camp before nightfall.',
]

const STORY_ENDINGS = [
  'The caravan reached the hall on time.',
  'They came back dusty, satisfied and a little richer.',
  'The guild ledger has a new line in it today.',
  'Only a torn cloak was lost along the way.',
]

export function storyFragments() {
  return { openers: STORY_OPENERS, middles: STORY_MIDDLES, endings: STORY_ENDINGS }
}
