import type { UserId } from '../../ids'
import { eq } from 'drizzle-orm'
import type { Db } from '../client'
import { encounters, playerState } from '../schema'
import type { CombatDrillLog } from '../../game/combat'
import { now } from './helpers'

export function getEncounter(db: Db, userId: UserId) {
  return db.select().from(encounters).where(eq(encounters.userId, userId)).get()
}

export function encounterHistory(db: Db, userId: UserId): CombatDrillLog[] {
  const raw = getEncounter(db, userId)?.historyJson
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter(isDrillLog) : []
  } catch {
    return []
  }
}

function isDrillLog(value: unknown): value is CombatDrillLog {
  const e = value as Partial<CombatDrillLog> | null
  return typeof e?.cardId === 'string' && typeof e?.exerciseId === 'string'
}

export function appendEncounterHistory(
  db: Db,
  userId: UserId,
  entry: CombatDrillLog,
): CombatDrillLog[] {
  if (!getEncounter(db, userId)) return []
  const history = [...encounterHistory(db, userId), entry]
  db.update(encounters)
    .set({ historyJson: JSON.stringify(history), updatedAt: now() })
    .where(eq(encounters.userId, userId))
    .run()
  return history
}

export interface EncounterPatch {
  monsterId: string
  monsterHp: number
  playerHp: number
  playerMaxHp?: number
  monsterMaxHp?: number
  monsterDamage?: number
  monsterLevel?: number
  xpReward?: number
  powerBonus?: number
  potionId?: string | null
  foodEaten?: number
  totalDamage?: number
  xpEarned?: number
  enrage?: number
  contract?: string
}

export function upsertEncounter(db: Db, userId: UserId, patch: EncounterPatch): void {
  const extras = encounterExtras(patch)
  db.insert(encounters)
    .values(encounterValues(userId, patch))
    .onConflictDoUpdate({
      target: encounters.userId,
      set: {
        monsterId: patch.monsterId,
        monsterHp: patch.monsterHp,
        playerHp: patch.playerHp,
        ...extras,
        updatedAt: now(),
      },
    })
    .run()
}

function encounterValues(userId: UserId, patch: EncounterPatch) {
  return {
    userId,
    monsterId: patch.monsterId,
    monsterHp: patch.monsterHp,
    playerHp: patch.playerHp,
    playerMaxHp: patch.playerMaxHp ?? 0,
    powerBonus: patch.powerBonus ?? 0,
    potionId: patch.potionId ?? null,
    foodEaten: patch.foodEaten ?? 0,
    totalDamage: patch.totalDamage ?? 0,
    xpEarned: patch.xpEarned ?? 0,
    enrage: patch.enrage ?? 0,
    contract: patch.contract ?? 'standard',
    createdAt: now(),
    updatedAt: now(),
  }
}

function encounterExtras(patch: EncounterPatch) {
  return {
    ...(patch.playerMaxHp !== undefined ? { playerMaxHp: patch.playerMaxHp } : {}),
    ...(patch.monsterMaxHp !== undefined ? { monsterMaxHp: patch.monsterMaxHp } : {}),
    ...(patch.monsterDamage !== undefined ? { monsterDamage: patch.monsterDamage } : {}),
    ...(patch.monsterLevel !== undefined ? { monsterLevel: patch.monsterLevel } : {}),
    ...(patch.xpReward !== undefined ? { xpReward: patch.xpReward } : {}),
    ...(patch.powerBonus !== undefined ? { powerBonus: patch.powerBonus } : {}),
    ...(patch.potionId !== undefined ? { potionId: patch.potionId } : {}),
    ...(patch.foodEaten !== undefined ? { foodEaten: patch.foodEaten } : {}),
    ...(patch.totalDamage !== undefined ? { totalDamage: patch.totalDamage } : {}),
    ...(patch.xpEarned !== undefined ? { xpEarned: patch.xpEarned } : {}),
    ...(patch.enrage !== undefined ? { enrage: patch.enrage } : {}),
    ...(patch.contract !== undefined ? { contract: patch.contract } : {}),
  }
}

export function clearEncounter(db: Db, userId: UserId): void {
  db.delete(encounters).where(eq(encounters.userId, userId)).run()
}

export function getPlayerHp(db: Db, userId: UserId): number | null {
  return db.select().from(playerState).where(eq(playerState.userId, userId)).get()?.hp ?? null
}

export function setPlayerHp(db: Db, userId: UserId, hp: number): void {
  db.insert(playerState)
    .values({ userId, hp, updatedAt: now() })
    .onConflictDoUpdate({ target: playerState.userId, set: { hp, updatedAt: now() } })
    .run()
}
