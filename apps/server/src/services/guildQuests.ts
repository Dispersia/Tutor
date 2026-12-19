import type { HeroId, UserId } from '../ids'
import { activeGuildQuests, addGuildQuest, getGuildState, getHero, getItemCount } from '../db/repo'
import type { Db } from '../db/client'
import { inTransaction } from '../db/repo/helpers'
import type { EventBus } from '../events'
import {
  QUEST_DURATION_BY_ID,
  QUEST_KIND_BY_ID,
  REGION_BY_ID,
  difficultyOf,
  questDuration,
  regionLockReason,
  targetOptions,
  type QuestDifficulty,
  type QuestKind,
} from '../game/guild'
import {
  effectiveFame,
  ensureGuild,
  guildRoomStates,
  parseFlags,
  roomBuilt,
  roomTier,
  totalComfort,
} from './guild'
import { heroOnQuestIds } from './guildHeroes'
import { mergedQuestEffects, type HeroRow } from './guildQuestShared'
import { consumeItems } from './items'

export { questBoardView } from './guildQuestView'
export { settleGuildQuests } from './guildQuestSettle'

export interface PostQuestInput {
  kind: QuestKind
  region: string
  target: string
  difficulty: QuestDifficulty
  duration: string
  party: 'locals' | 'heroes'
  heroIds: HeroId[]
  purse: number
  feast?: boolean
  now: number
}

function validateDraft(db: Db, userId: UserId, input: PostQuestInput) {
  const region = REGION_BY_ID.get(input.region)
  if (!region) return { ok: false as const, error: 'unknown region' }
  if (!QUEST_KIND_BY_ID.has(input.kind)) return { ok: false as const, error: 'unknown quest kind' }
  if (!targetOptions(input.kind, region).includes(input.target)) {
    return { ok: false as const, error: 'that target is not in this region' }
  }
  if (!QUEST_DURATION_BY_ID.has(input.duration)) {
    return { ok: false as const, error: 'unknown duration' }
  }
  const state = getGuildState(db, userId)!
  const comfort = totalComfort(guildRoomStates(db, userId))
  const fame = effectiveFame(state.fame, comfort)
  const reason = regionLockReason(region, fame, parseFlags(state.flagsJson))
  if (reason) return { ok: false as const, error: reason }
  return { ok: true as const, region, difficulty: difficultyOf(input.difficulty) }
}

function validateLocals(db: Db, userId: UserId, input: PostQuestInput) {
  const cost = Math.max(0, Math.round(input.purse))
  if (cost < difficultyOf(input.difficulty).minPurse) {
    return { ok: false as const, error: 'purse is too low for locals' }
  }
  if (getItemCount(db, userId, 'coins') < cost) {
    return { ok: false as const, error: 'not enough coins for the purse' }
  }
  return { ok: true as const, rows: [] as HeroRow[] }
}

function heroProblem(
  db: Db,
  userId: UserId,
  id: HeroId,
  onQuest: Set<HeroId>,
  now: number,
): string | undefined {
  const row = getHero(db, userId, id)
  if (!row) return 'hero not found'
  if (row.active !== 1) return `${row.name} is on the bench`
  if (onQuest.has(row.id)) return `${row.name} is already on a quest`
  if (row.recoveryEndsAt > now) return `${row.name} is still recovering`
  return undefined
}

function validateHeroes(db: Db, userId: UserId, input: PostQuestInput) {
  const ids = [...new Set(input.heroIds)]
  if (ids.length < 1 || ids.length > 3) return { ok: false as const, error: 'pick 1 to 3 heroes' }
  const onQuest = heroOnQuestIds(db, userId, input.now)
  for (const id of ids) {
    const problem = heroProblem(db, userId, id, onQuest, input.now)
    if (problem) return { ok: false as const, error: problem }
  }
  const rows = ids.map((id) => getHero(db, userId, id)!).filter(Boolean)
  return { ok: true as const, rows }
}

function validateParty(db: Db, userId: UserId, input: PostQuestInput) {
  if (input.party === 'locals') return validateLocals(db, userId, input)
  return validateHeroes(db, userId, input)
}

function postDuration(input: PostQuestInput, rows: HeroRow[], mapTravel: number): number {
  const baseMs =
    QUEST_DURATION_BY_ID.get(input.duration)!.ms * difficultyOf(input.difficulty).durationMult
  const effects = input.party === 'heroes' ? mergedQuestEffects(rows) : undefined
  const travel = mapTravel
    ? { ...effects, travelPct: (effects?.travelPct ?? 0) + mapTravel }
    : effects
  return questDuration(baseMs, input.party, travel)
}

function questRowCore(input: PostQuestInput, rows: HeroRow[]) {
  return {
    templateId: `${input.kind}:${input.target}`,
    kind: input.kind,
    target: input.target,
    region: input.region,
    difficulty: input.difficulty,
    purse: input.party === 'locals' ? Math.max(0, Math.round(input.purse)) : 0,
    feast: Boolean(input.feast),
    party: input.party,
    heroIds: rows.map((h) => h.id),
  }
}

function questRowClock(
  input: PostQuestInput,
  active: ReturnType<typeof activeGuildQuests>,
  durationMs: number,
  baseMs: number,
) {
  const slots = new Set(active.map((q) => q.slot))
  return {
    slot: slots.has(0) ? 1 : 0,
    durationMs: baseMs,
    startedAt: input.now,
    endsAt: input.now + durationMs,
  }
}

function questRowInput(
  userId: UserId,
  input: PostQuestInput,
  rows: HeroRow[],
  active: ReturnType<typeof activeGuildQuests>,
  durationMs: number,
) {
  const baseMs =
    QUEST_DURATION_BY_ID.get(input.duration)!.ms * difficultyOf(input.difficulty).durationMult
  return {
    userId,
    ...questRowCore(input, rows),
    ...questRowClock(input, active, durationMs, baseMs),
  }
}

function postRow(
  db: Db,
  userId: UserId,
  input: PostQuestInput,
  rows: HeroRow[],
  active: ReturnType<typeof activeGuildQuests>,
) {
  const mapTravel = roomBuilt(db, userId, 'map_room') ? 0.1 : 0
  const duration = postDuration(input, rows, mapTravel)
  return addGuildQuest(db, questRowInput(userId, input, rows, active, duration))
}

function boardSlots(db: Db, userId: UserId): number {
  return roomTier(db, userId, 'quest_board') >= 2 ? 5 : 2
}

function feastProblem(db: Db, userId: UserId, input: PostQuestInput): string | undefined {
  if (!input.feast) return undefined
  if (!roomBuilt(db, userId, 'kitchen')) return 'build the Kitchen before cooking a feast'
  if (getItemCount(db, userId, 'cooked_trout') < 2) return 'a feast needs 2 cooked trout'
  return undefined
}

function postCheck(db: Db, userId: UserId, input: PostQuestInput) {
  const check = validateDraft(db, userId, input)
  if (!check.ok) return { error: check.error }
  const active = activeGuildQuests(db, userId, input.now)
  if (active.length >= boardSlots(db, userId)) return { error: 'quest board is full' }
  const party = validateParty(db, userId, input)
  if (!party.ok) return { error: party.error }
  const feast = feastProblem(db, userId, input)
  if (feast) return { error: feast }
  return { active, party }
}

function postQuestTx(db: Db, bus: EventBus, userId: UserId, input: PostQuestInput) {
  ensureGuild(db, userId)
  const check = postCheck(db, userId, input)
  if ('error' in check) return { ok: false as const, error: check.error! }
  if (input.feast) consumeItems(db, bus, userId, [{ item: 'cooked_trout', count: 2 }])
  if (input.party === 'locals') {
    consumeItems(db, bus, userId, [{ item: 'coins', count: Math.max(0, Math.round(input.purse)) }])
  }
  const questId = postRow(db, userId, input, check.party.rows, check.active)
  bus.emit('quest.posted', {
    userId,
    questId,
    kind: input.kind,
    region: input.region,
    party: input.party,
  })
  return { ok: true as const, questId }
}

export function postQuest(db: Db, bus: EventBus, userId: UserId, input: PostQuestInput) {
  return inTransaction(db, (tx) => postQuestTx(tx, bus, userId, input))
}
