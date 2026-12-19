import type { UserId } from '../../ids'
import { eq } from 'drizzle-orm'
import type { Db } from '../client'
import { bossEncounters } from '../schema'
import { now } from './helpers'

export function getBossEncounter(db: Db, userId: UserId) {
  return db.select().from(bossEncounters).where(eq(bossEncounters.userId, userId)).get()
}

function bossRow(
  userId: UserId,
  row: { bossId: string; contract: string; stateJson: string; historyJson?: string },
) {
  const at = now()
  return {
    userId,
    bossId: row.bossId,
    contract: row.contract,
    stateJson: row.stateJson,
    historyJson: row.historyJson ?? '[]',
    updatedAt: at,
  }
}

export function upsertBossEncounter(
  db: Db,
  userId: UserId,
  row: { bossId: string; contract: string; stateJson: string; historyJson?: string },
): void {
  const values = bossRow(userId, row)
  const update = {
    bossId: values.bossId,
    contract: values.contract,
    stateJson: values.stateJson,
    ...(row.historyJson !== undefined ? { historyJson: values.historyJson } : {}),
    updatedAt: values.updatedAt,
  }
  db.insert(bossEncounters)
    .values({ ...values, startedAt: values.updatedAt })
    .onConflictDoUpdate({ target: bossEncounters.userId, set: update })
    .run()
}

export function clearBossEncounter(db: Db, userId: UserId): void {
  db.delete(bossEncounters).where(eq(bossEncounters.userId, userId)).run()
}
