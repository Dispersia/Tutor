import { seededUnit } from '../engagement'
import { MONSTER_BY_ID } from '../combat'
import { CLASSES } from './classes.data'
import { NEXT_RUMOUR, storyFragments } from './quests.data'
import type {
  GuildClassId,
  QuestDifficultyDef,
  QuestKind,
  QuestKindDef,
  QuestResultLoot,
  QuestReward,
  QuestStory,
  RegionDef,
  SynergyEffects,
} from './types'

const HUNT_LOOT: Record<string, string> = {
  slime: 'slime_goo',
  goblin: 'coins',
  wolf: 'wolf_fang',
  skeleton: 'bone_shard',
}

function regionUnlocked(region: RegionDef, fame: number, flags: Record<string, unknown>): boolean {
  if (fame < region.requiredFame) return false
  if (!region.rumourFlag) return true
  if (region.id === 'greenwold') return true
  return flags[region.rumourFlag] === true
}

export function regionLockReason(
  region: RegionDef,
  fame: number,
  flags: Record<string, unknown>,
): string | undefined {
  if (regionUnlocked(region, fame, flags)) return undefined
  if (fame < region.requiredFame) return `needs ${region.requiredFame} fame`
  if (!flags[region.rumourFlag]) return 'needs a rumour from exploring'
  return undefined
}

export function targetOptions(kind: QuestKind, region: RegionDef): string[] {
  if (kind === 'gather') return region.gatherItems
  if (kind === 'hunt') return region.huntMonsters
  return region.exploreTargets
}

function targetName(kind: QuestKind, target: string): string {
  if (kind === 'hunt') return MONSTER_BY_ID.get(target)?.name ?? target
  return target.replaceAll('_', ' ')
}

export function baseQuantity(
  difficulty: QuestDifficultyDef,
  durationMult: number,
  comfortBonus: number,
): number {
  return Math.max(1, Math.round(difficulty.level * 2 * durationMult + comfortBonus))
}

function heroMatchedTags(classIds: GuildClassId[], kindDef: QuestKindDef): number {
  const tags = new Set(classIds.flatMap((id) => CLASSES.find((c) => c.id === id)?.tags ?? []))
  return kindDef.tags.filter((t) => tags.has(t)).length
}

export interface SuccessInput {
  kindDef: QuestKindDef
  difficulty: QuestDifficultyDef
  party: 'locals' | 'heroes'
  classIds: GuildClassId[]
  avgLevel: number
  purse: number
  fame: number
  effects?: SynergyEffects
}

export function successChance(input: SuccessInput): number {
  if (input.party === 'locals') {
    const budget = input.purse / input.difficulty.minPurse
    return clamp(
      0.8 + Math.min(0.12, (budget - 1) * 0.08) + Math.min(0.05, input.fame / 400),
      0.5,
      0.95,
    )
  }
  const matched = heroMatchedTags(input.classIds, input.kindDef)
  const levelDelta = input.avgLevel - input.difficulty.levelReq
  const base =
    0.72 +
    matched * 0.06 -
    input.difficulty.successPenalty +
    Math.max(-0.15, Math.min(0.2, levelDelta * 0.03))
  const bonus = (input.effects?.travelPct ?? 0) * 0.15
  return clamp(base + bonus, 0.15, 0.98)
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n))
}

export function rollQuestSuccess(id: string, chance: number): boolean {
  return seededUnit(`${id}:success`) < chance
}

export function questDuration(
  baseMs: number,
  party: 'locals' | 'heroes',
  effects?: SynergyEffects,
) {
  if (party === 'locals') return baseMs
  const cut = clamp(effects?.travelPct ?? 0, 0, 0.5)
  return Math.round(baseMs * (1 - cut))
}

export interface RewardInput {
  id: string
  kind: QuestKind
  target: string
  region: RegionDef
  difficulty: QuestDifficultyDef
  durationMult: number
  party: 'locals' | 'heroes'
  success: boolean
  quantity: number
  avgLevel: number
  purse: number
  effects?: SynergyEffects
  heroNames: string[]
}

function loot(item: string, count: number): QuestResultLoot {
  return { item, count: Math.max(1, Math.round(count)) }
}

function huntItem(target: string): string {
  return HUNT_LOOT[target] ?? 'bones'
}

function objectiveLoot(input: RewardInput, qty: number): QuestResultLoot[] {
  if (input.kind === 'gather') return [loot(input.target, qty)]
  if (input.kind === 'hunt') return [loot(huntItem(input.target), qty)]
  return [loot('coins', qty * 3)]
}

function bonusLoot(input: RewardInput): QuestResultLoot[] {
  if (input.party !== 'heroes' || !input.success) return []
  const pool = input.region.gatherItems
  const first = pool[Math.floor(seededUnit(`${input.id}:bonus:a`) * pool.length) % pool.length]!
  const got = [loot(first, Math.max(1, input.avgLevel / 2 + input.difficulty.level))]
  if (seededUnit(`${input.id}:bonus:b`) < 0.25 + (input.effects?.rareDropsPct ?? 0)) {
    got.push(loot('uncut_gem', 1))
  }
  return got
}

function heroGold(input: RewardInput): number {
  if (input.party !== 'heroes') return 0
  const base = 12 * input.difficulty.level * input.durationMult
  return Math.max(1, Math.round(base * (1 + (input.effects?.goldPct ?? 0))))
}

export function questReward(input: RewardInput): QuestReward {
  const mult = input.success ? 1 : 0.4
  const objective = objectiveLoot(input, input.quantity * mult)
  const bonus = bonusLoot(input)
  if (input.party === 'heroes') objective.push(loot('coins', heroGold(input)))
  const fameBase = input.difficulty.fame * (input.success ? 1 : 0.4)
  const fameMult = 1 + (input.effects?.famePct ?? 0)
  const xpBase = input.difficulty.xpMult * 25 * (input.success ? 1 : 0.3)
  return {
    success: input.success,
    objective,
    bonus,
    gold: input.party === 'locals' ? 0 : heroGold(input),
    fame: Math.max(0, Math.round(fameBase * fameMult * input.durationMult)),
    xp: Math.max(1, Math.round(xpBase * input.durationMult)),
    heroLevelUps: [],
  }
}

export function questRumourFlag(input: {
  kind: QuestKind
  region: RegionDef
  success: boolean
}): string | undefined {
  if (!input.success || input.kind !== 'explore') return undefined
  return NEXT_RUMOUR[input.region.id]
}

function pickLine(list: string[], seed: string, salt: string): string {
  return list[Math.floor(seededUnit(`${seed}:${salt}`) * list.length) % list.length]!
}

export interface StoryInput {
  id: string
  kind: QuestKind
  target: string
  region: RegionDef
  party: 'locals' | 'heroes'
  success: boolean
  heroNames: string[]
  kindName: string
}

export function questStory(input: StoryInput): QuestStory {
  const frag = storyFragments()
  const seed = input.id
  const opener = fillTemplate(pickLine(frag.openers, seed, 'open'), {
    region: input.region.name,
  })
  const hero = input.heroNames[0] ?? 'The local crew'
  const middle = fillTemplate(pickLine(frag.middles, seed, 'mid'), { hero })
  const ending = pickLine(frag.endings, seed, 'end')
  const outcome = input.success
    ? `The ${input.kindName.toLowerCase()} went well: ${targetName(input.kind, input.target)} delivered.`
    : `The ${input.kindName.toLowerCase()} went badly and only part of the work came back.`
  return {
    title: `${input.kindName} · ${input.region.name} · ${targetName(input.kind, input.target)}`,
    lines: [opener, middle, outcome, ending],
  }
}

function fillTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => vars[key] ?? '')
}
