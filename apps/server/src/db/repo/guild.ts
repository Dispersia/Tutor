import type { UserId } from '../../ids'
import { and, asc, eq, lte } from 'drizzle-orm'
import type { Db } from '../client'
import { guildLog, guildMap, guildState } from '../schema'
import { newId, now } from './helpers'

export function getGuildState(db: Db, userId: UserId) {
  return db.select().from(guildState).where(eq(guildState.userId, userId)).get()
}

export function addGuildState(db: Db, userId: UserId): void {
  const at = now()
  db.insert(guildState)
    .values({ userId, fame: 0, flagsJson: '{}', lastDigestAt: 0, createdAt: at, updatedAt: at })
    .onConflictDoNothing()
    .run()
}

export function setGuildFame(db: Db, userId: UserId, fame: number): void {
  db.update(guildState)
    .set({ fame: Math.max(0, Math.round(fame)), updatedAt: now() })
    .where(eq(guildState.userId, userId))
    .run()
}

export function setGuildFlags(db: Db, userId: UserId, flagsJson: string): void {
  db.update(guildState)
    .set({ flagsJson, updatedAt: now() })
    .where(eq(guildState.userId, userId))
    .run()
}

export function setGuildDigestSeen(db: Db, userId: UserId, at: number): void {
  db.update(guildState)
    .set({ lastDigestAt: at, updatedAt: now() })
    .where(eq(guildState.userId, userId))
    .run()
}

export function getGuildMap(db: Db, userId: UserId) {
  return db.select().from(guildMap).where(eq(guildMap.userId, userId)).get()
}

export function saveGuildMap(db: Db, userId: UserId, mapJson: string): void {
  const at = now()
  db.insert(guildMap)
    .values({ userId, mapJson, updatedAt: at })
    .onConflictDoUpdate({ target: guildMap.userId, set: { mapJson, updatedAt: at } })
    .run()
}

export interface GuildLogInput {
  kind: string
  text: string
  data?: unknown
}

export function addGuildLog(db: Db, userId: UserId, entry: GuildLogInput, at = now()): void {
  db.insert(guildLog)
    .values({
      id: newId<string>(),
      userId,
      kind: entry.kind,
      text: entry.text,
      dataJson: JSON.stringify(entry.data ?? {}),
      createdAt: at,
      seenAt: 0,
    })
    .run()
}

export function listUnseenGuildLog(db: Db, userId: UserId) {
  return db
    .select()
    .from(guildLog)
    .where(and(eq(guildLog.userId, userId), eq(guildLog.seenAt, 0)))
    .orderBy(asc(guildLog.createdAt))
    .all()
}

export function markGuildLogSeen(db: Db, userId: UserId, through: number): void {
  db.update(guildLog)
    .set({ seenAt: now() })
    .where(
      and(eq(guildLog.userId, userId), lte(guildLog.createdAt, through), eq(guildLog.seenAt, 0)),
    )
    .run()
}
