import type { UserId } from '../../ids'
import { and, desc, eq, gt, ne, lte } from 'drizzle-orm'
import type { Db } from '../client'
import { guildQuests } from '../schema'
import { newId, now } from './helpers'

export interface NewGuildQuest {
  userId: UserId
  slot: number
  templateId: string
  kind: string
  target: string
  region: string
  difficulty: number
  durationMs: number
  purse: number
  feast?: boolean
  party: string
  heroIds: string[]
  startedAt: number
  endsAt: number
}

export function listGuildQuests(db: Db, userId: UserId) {
  return db
    .select()
    .from(guildQuests)
    .where(eq(guildQuests.userId, userId))
    .orderBy(desc(guildQuests.startedAt))
    .all()
}

function questCore(id: string, quest: NewGuildQuest) {
  return {
    id,
    userId: quest.userId,
    slot: quest.slot,
    templateId: quest.templateId,
    kind: quest.kind,
    target: quest.target,
    region: quest.region,
    difficulty: quest.difficulty,
    durationMs: quest.durationMs,
    purse: quest.purse,
    feast: quest.feast ? 1 : 0,
    party: quest.party,
  }
}

function questValues(id: string, quest: NewGuildQuest) {
  return {
    ...questCore(id, quest),
    heroIdsJson: JSON.stringify(quest.heroIds),
    startedAt: quest.startedAt,
    endsAt: quest.endsAt,
    resolvedAt: 0,
    createdAt: now(),
  }
}

export function addGuildQuest(db: Db, quest: NewGuildQuest): string {
  const id = newId<string>()
  db.insert(guildQuests).values(questValues(id, quest)).run()
  return id
}

export function resolveGuildQuest(
  db: Db,
  userId: UserId,
  id: string,
  payload: { resultJson: string; storyJson: string; at: number },
): void {
  db.update(guildQuests)
    .set({ resolvedAt: payload.at, resultJson: payload.resultJson, storyJson: payload.storyJson })
    .where(and(eq(guildQuests.userId, userId), eq(guildQuests.id, id)))
    .run()
}

export function markGuildQuestNotified(db: Db, userId: UserId, id: string, endsAt: number): void {
  db.update(guildQuests)
    .set({ notifiedEndsAt: endsAt })
    .where(and(eq(guildQuests.userId, userId), eq(guildQuests.id, id)))
    .run()
}

export interface DueQuestRow {
  id: string
  userId: UserId
  templateId: string
  kind: string
  region: string
  party: string
  endsAt: number
}

const dueColumns = {
  id: guildQuests.id,
  userId: guildQuests.userId,
  templateId: guildQuests.templateId,
  kind: guildQuests.kind,
  region: guildQuests.region,
  party: guildQuests.party,
  endsAt: guildQuests.endsAt,
}

export function dueGuildQuestAlerts(db: Db, at: number): DueQuestRow[] {
  return db
    .select(dueColumns)
    .from(guildQuests)
    .where(
      and(
        eq(guildQuests.resolvedAt, 0),
        lte(guildQuests.endsAt, at),
        ne(guildQuests.notifiedEndsAt, guildQuests.endsAt),
      ),
    )
    .all()
}

export function activeGuildQuests(db: Db, userId: UserId, at: number) {
  return db
    .select()
    .from(guildQuests)
    .where(
      and(
        eq(guildQuests.userId, userId),
        eq(guildQuests.resolvedAt, 0),
        gt(guildQuests.endsAt, at),
      ),
    )
    .all()
}
