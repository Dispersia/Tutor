import type { UserId } from '../ids'
import { getGuildState, listGuildQuests } from '../db/repo'
import type { Db } from '../db/client'
import type { EventBus } from '../events'
import {
  QUEST_DIFFICULTIES,
  QUEST_DURATIONS,
  QUEST_KINDS,
  REGIONS,
  REGION_BY_ID,
  regionLockReason,
  targetOptions,
  type QuestKind,
  type QuestReward,
  type QuestStory,
} from '../game/guild'
import { effectiveFame, ensureGuild, guildRoomStates, parseFlags, totalComfort } from './guild'
import { settleGuildQuests } from './guildQuestSettle'
import {
  chanceFor,
  heroNames,
  parseHeroIds,
  parseJson,
  questHeroRows,
  type QuestRow,
} from './guildQuestShared'

function questCore(row: QuestRow) {
  return {
    id: row.id,
    slot: row.slot,
    templateId: row.templateId,
    kind: row.kind as QuestKind,
    target: row.target,
    region: row.region,
    regionName: REGION_BY_ID.get(row.region)?.name ?? row.region,
    difficulty: row.difficulty,
    durationMs: row.durationMs,
    purse: row.purse,
    party: row.party,
  }
}

function questOutcome(row: QuestRow) {
  const story = row.storyJson !== '{}' ? parseJson<QuestStory | null>(row.storyJson, null) : null
  const result =
    row.resultJson !== '{}' ? parseJson<QuestReward | null>(row.resultJson, null) : null
  return {
    story: row.resolvedAt > 0 || story ? story : null,
    result: row.resolvedAt > 0 || result ? result : null,
  }
}

function questState(db: Db, userId: UserId, now: number, row: QuestRow) {
  const ids = parseHeroIds(row.heroIdsJson)
  const rows = questHeroRows(db, userId, ids)
  const active = row.resolvedAt === 0 && row.endsAt > now
  return {
    heroIds: ids,
    heroNames: heroNames(rows),
    startedAt: row.startedAt,
    endsAt: row.endsAt,
    resolvedAt: row.resolvedAt,
    active,
    remainingMs: Math.max(0, row.endsAt - now),
    chance: row.resolvedAt === 0 ? chanceFor(db, userId, row, now) : null,
  }
}

function questView(db: Db, userId: UserId, now: number, row: QuestRow) {
  return { ...questCore(row), ...questState(db, userId, now, row), ...questOutcome(row) }
}

function regionView(fame: number, flags: ReturnType<typeof parseFlags>) {
  return (region: (typeof REGIONS)[number]) => ({
    ...region,
    unlocked: regionLockReason(region, fame, flags) === undefined,
    lockReason: regionLockReason(region, fame, flags) ?? null,
    targets: {
      gather: targetOptions('gather', region),
      hunt: targetOptions('hunt', region),
      explore: targetOptions('explore', region),
    },
  })
}

function activeRows(rows: ReturnType<typeof listGuildQuests>, now: number) {
  return rows.filter((r) => r.resolvedAt === 0 && r.endsAt > now)
}

function recentRows(rows: ReturnType<typeof listGuildQuests>) {
  return rows
    .filter((r) => r.resolvedAt > 0)
    .sort((a, b) => b.resolvedAt - a.resolvedAt)
    .slice(0, 8)
}

function boardMeta(db: Db, userId: UserId) {
  const state = getGuildState(db, userId)!
  const comfort = totalComfort(guildRoomStates(db, userId))
  return {
    comfort,
    flags: parseFlags(state.flagsJson),
    fame: effectiveFame(state.fame, comfort),
  }
}

export function questBoardView(db: Db, bus: EventBus, userId: UserId, now = Date.now()) {
  ensureGuild(db, userId)
  settleGuildQuests(db, bus, userId, now)
  const meta = boardMeta(db, userId)
  const rows = listGuildQuests(db, userId)
  const active = activeRows(rows, now)
  return {
    slots: 2,
    activeCount: active.length,
    regions: REGIONS.map(regionView(meta.fame, meta.flags)),
    kinds: QUEST_KINDS,
    difficulties: QUEST_DIFFICULTIES,
    durations: QUEST_DURATIONS,
    active: active.map((r) => questView(db, userId, now, r)),
    recent: recentRows(rows).map((r) => questView(db, userId, now, r)),
    comfortBonus: Math.floor(meta.comfort.total / 12),
  }
}
