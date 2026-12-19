import { toHeroId, type HeroId, type UserId } from '../ids'
import { getGuildState, getHero, listHeroes } from '../db/repo'
import type { Db } from '../db/client'
import {
  QUEST_KINDS,
  QUEST_KIND_BY_ID,
  classOfHero,
  difficultyOf,
  classOf,
  defaultBuildFor,
  partyPassiveEffects,
  partySynergy,
  successChance,
  type GuildClassId,
  type HeroBuild,
  type QuestKind,
  type SynergyEffects,
} from '../game/guild'
import { effectiveFame, guildRoomStates, totalComfort } from './guild'

export type HeroRow = ReturnType<typeof listHeroes>[number]

export interface QuestRow {
  id: string
  userId: UserId
  slot: number
  templateId: string
  kind: string
  target: string
  region: string
  difficulty: number
  durationMs: number
  purse: number
  party: string
  heroIdsJson: string
  startedAt: number
  endsAt: number
  resolvedAt: number
  resultJson: string
  storyJson: string
  feast: number
}

export function parseJson<T>(json: string, fallback: T): T {
  try {
    const parsed = JSON.parse(json) as unknown
    return (parsed && typeof parsed === 'object' ? parsed : fallback) as T
  } catch {
    return fallback
  }
}

export function parseHeroIds(json: string): HeroId[] {
  const raw = parseJson<unknown[]>(json, [])
  return raw.filter((v): v is string => typeof v === 'string').map((s) => toHeroId(s))
}

export function questHeroRows(db: Db, userId: UserId, ids: HeroId[]): HeroRow[] {
  return ids.map((id) => getHero(db, userId, id)).filter((r): r is HeroRow => Boolean(r))
}

export function heroNames(rows: { name: string }[]): string[] {
  return rows.map((r) => r.name)
}

export function heroAvgLevel(rows: { level: number }[]): number {
  if (!rows.length) return 1
  return rows.reduce((n, r) => n + r.level, 0) / rows.length
}

function heroClassIds(rows: { classId: string }[]): GuildClassId[] {
  return rows.map((r) => classOfHero(r.classId).id)
}

function rowBuild(row: HeroRow): HeroBuild {
  try {
    const parsed = JSON.parse(row.talentsJson) as HeroBuild
    if (Array.isArray(parsed.actives) && typeof parsed.passive === 'string') return parsed
  } catch {}
  return defaultBuildFor(classOf(row.classId).id)
}

export function mergedQuestEffects(rows: HeroRow[]): SynergyEffects {
  const synergy = partySynergy(heroClassIds(rows)).effects
  const passives = partyPassiveEffects(
    rows.map((row) => ({ classId: classOf(row.classId).id, talents: rowBuild(row) })),
  )
  return {
    ...synergy,
    travelPct: (synergy.travelPct ?? 0) + passives.travelPct,
    goldPct: (synergy.goldPct ?? 0) + passives.goldPct,
    rareDropsPct: (synergy.rareDropsPct ?? 0) + passives.rareDropsPct,
    famePct: (synergy.famePct ?? 0) + passives.famePct,
  }
}

function chanceParty(db: Db, userId: UserId, row: Pick<QuestRow, 'party' | 'heroIdsJson'>) {
  const heroRows =
    row.party === 'heroes' ? questHeroRows(db, userId, parseHeroIds(row.heroIdsJson)) : []
  return {
    party: row.party === 'heroes' ? ('heroes' as const) : ('locals' as const),
    classIds: heroClassIds(heroRows),
    avgLevel: heroAvgLevel(heroRows),
    effects: mergedQuestEffects(heroRows),
  }
}

function chanceInput(
  db: Db,
  userId: UserId,
  row: Pick<QuestRow, 'kind' | 'difficulty' | 'purse' | 'party' | 'heroIdsJson'>,
) {
  const state = getGuildState(db, userId)!
  const fame = effectiveFame(state.fame, totalComfort(guildRoomStates(db, userId)))
  return {
    kindDef: QUEST_KIND_BY_ID.get(row.kind as QuestKind) ?? QUEST_KINDS[0]!,
    difficulty: difficultyOf(row.difficulty),
    ...chanceParty(db, userId, row),
    purse: row.purse,
    fame,
  }
}

export function chanceFor(
  db: Db,
  userId: UserId,
  row: Pick<QuestRow, 'kind' | 'difficulty' | 'purse' | 'party' | 'heroIdsJson' | 'feast'>,
  _now: number,
): number {
  void _now
  const input = chanceInput(db, userId, row)
  const base = successChance(input)
  const feast = row.feast ? 0.08 : 0
  return Math.min(input.party === 'heroes' ? 0.98 : 0.95, base + feast)
}
