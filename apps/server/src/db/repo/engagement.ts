import type { CardId, UserId } from '../../ids'
import { and, eq, gt, sql } from 'drizzle-orm'
import type { Db } from '../client'
import {
  awayHaul,
  collectionEntries,
  combatMisses,
  commissions,
  dailyCounters,
  workshopUpgrades,
} from '../schema'
import { now as clockNow } from './helpers'

export interface HaulEvent {
  actionId: string
  kind: 'lucky'
  item: string
  count: number
}

export interface HaulData {
  awayMs: number
  gained: Record<string, number>
  xp: Record<string, number>
  levelUps: { actionId: string; level: number }[]
  events: HaulEvent[]
  createdAt: number
}

export interface HaulPatch {
  awayMs: number
  gained: Record<string, number>
  xp: Record<string, number>
  levelUps: { actionId: string; level: number }[]
  events: HaulEvent[]
}

export function getHaul(db: Db, userId: UserId): HaulData | undefined {
  const row = db.select().from(awayHaul).where(eq(awayHaul.userId, userId)).get()
  return row ? parseHaul(row) : undefined
}

function parseHaul(row: typeof awayHaul.$inferSelect): HaulData {
  return {
    awayMs: row.awayMs,
    gained: parseObject(row.gainedJson),
    xp: parseObject(row.xpJson),
    levelUps: parseArray(row.levelupsJson),
    events: parseArray(row.eventsJson),
    createdAt: row.createdAt,
  }
}

function parseObject(json: string): Record<string, number> {
  try {
    const v = JSON.parse(json) as unknown
    return v && typeof v === 'object' ? (v as Record<string, number>) : {}
  } catch {
    return {}
  }
}

function parseArray<T>(json: string): T[] {
  try {
    const v = JSON.parse(json) as unknown
    return Array.isArray(v) ? (v as T[]) : []
  } catch {
    return []
  }
}

function mergeNumbers(into: Record<string, number>, from: Record<string, number>): void {
  for (const [k, n] of Object.entries(from)) into[k] = (into[k] ?? 0) + n
}

export function recordHaul(db: Db, userId: UserId, patch: HaulPatch, at = clockNow()): void {
  if (patch.awayMs <= 0 && patch.events.length === 0) return
  const prev = getHaul(db, userId)
  const merged = mergeHaul(prev, patch, at)
  const values = {
    awayMs: merged.awayMs,
    gainedJson: JSON.stringify(merged.gained),
    xpJson: JSON.stringify(merged.xp),
    levelupsJson: JSON.stringify(merged.levelUps),
    eventsJson: JSON.stringify(merged.events),
    createdAt: merged.createdAt,
  }
  db.insert(awayHaul)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: awayHaul.userId, set: values })
    .run()
}

function mergeHaul(prev: HaulData | undefined, patch: HaulPatch, at: number): HaulData {
  const gained: Record<string, number> = {}
  const xp: Record<string, number> = {}
  mergeNumbers(gained, prev?.gained ?? {})
  mergeNumbers(gained, patch.gained)
  mergeNumbers(xp, prev?.xp ?? {})
  mergeNumbers(xp, patch.xp)
  const levelUps = [...(prev?.levelUps ?? []), ...patch.levelUps]
  const events = [...(prev?.events ?? []), ...patch.events].slice(-12)
  return {
    awayMs: Math.max(prev?.awayMs ?? 0, patch.awayMs),
    gained,
    xp,
    levelUps,
    events,
    createdAt: prev?.createdAt ?? at,
  }
}

export function claimHaul(db: Db, userId: UserId): HaulData | undefined {
  const haul = getHaul(db, userId)
  if (!haul) return undefined
  db.delete(awayHaul).where(eq(awayHaul.userId, userId)).run()
  return haul
}

export function bumpDailyCounter(
  db: Db,
  userId: UserId,
  day: string,
  key: string,
  amount = 1,
): void {
  if (amount <= 0) return
  db.insert(dailyCounters)
    .values({ userId, day, key, value: amount })
    .onConflictDoUpdate({
      target: [dailyCounters.userId, dailyCounters.day, dailyCounters.key],
      set: { value: sql`${dailyCounters.value} + ${amount}` },
    })
    .run()
}

export function getDailyCounters(db: Db, userId: UserId, day: string): Record<string, number> {
  const rows = db
    .select()
    .from(dailyCounters)
    .where(and(eq(dailyCounters.userId, userId), eq(dailyCounters.day, day)))
    .all()
  return Object.fromEntries(rows.map((r) => [r.key, r.value]))
}

export function commissionClaimed(db: Db, userId: UserId, day: string): boolean {
  const row = db
    .select()
    .from(commissions)
    .where(and(eq(commissions.userId, userId), eq(commissions.day, day)))
    .get()
  return Boolean(row && row.claimedAt > 0)
}

export function markCommissionClaimed(
  db: Db,
  userId: UserId,
  day: string,
  templateId: string,
): void {
  const at = clockNow()
  db.insert(commissions)
    .values({ userId, day, templateId, claimedAt: at })
    .onConflictDoUpdate({
      target: [commissions.userId, commissions.day],
      set: { templateId, claimedAt: at },
    })
    .run()
}

export function recordCollection(
  db: Db,
  userId: UserId,
  kind: 'item' | 'monster',
  key: string,
  count = 1,
): void {
  if (count <= 0) return
  db.insert(collectionEntries)
    .values({ userId, kind, key, count, firstAt: clockNow() })
    .onConflictDoUpdate({
      target: [collectionEntries.userId, collectionEntries.kind, collectionEntries.key],
      set: { count: sql`${collectionEntries.count} + ${count}` },
    })
    .run()
}

export function listCollection(db: Db, userId: UserId) {
  return db.select().from(collectionEntries).where(eq(collectionEntries.userId, userId)).all()
}

export function listWorkshopOwned(db: Db, userId: UserId): Set<string> {
  const rows = db.select().from(workshopUpgrades).where(eq(workshopUpgrades.userId, userId)).all()
  return new Set(rows.map((r) => r.upgradeId))
}

export function addWorkshopUpgrade(db: Db, userId: UserId, upgradeId: string): void {
  db.insert(workshopUpgrades)
    .values({ userId, upgradeId, boughtAt: clockNow() })
    .onConflictDoNothing()
    .run()
}

export function recordCombatMiss(db: Db, userId: UserId, cardId: CardId): void {
  const at = clockNow()
  db.insert(combatMisses)
    .values({ userId, cardId, missedAt: at, count: 1 })
    .onConflictDoUpdate({
      target: [combatMisses.userId, combatMisses.cardId],
      set: { missedAt: at, count: sql`${combatMisses.count} + 1` },
    })
    .run()
}

export function clearCombatMiss(db: Db, userId: UserId, cardId: CardId): void {
  db.delete(combatMisses)
    .where(and(eq(combatMisses.userId, userId), eq(combatMisses.cardId, cardId)))
    .run()
}

export function listRecentCombatMisses(db: Db, userId: UserId, since: number): CardId[] {
  return db
    .select({ cardId: combatMisses.cardId })
    .from(combatMisses)
    .where(and(eq(combatMisses.userId, userId), gt(combatMisses.missedAt, since)))
    .all()
    .map((r) => r.cardId)
}
