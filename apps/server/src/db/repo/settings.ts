import type { UserId } from '../../ids'
import { and, eq } from 'drizzle-orm'
import type { Db } from '../client'
import { settings, userSettings } from '../schema'
import type { Role } from '../../env'

export function getSetting(db: Db, key: string): string | undefined {
  return db.select().from(settings).where(eq(settings.key, key)).get()?.value
}

export function setSetting(db: Db, key: string, value: string): void {
  db.insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } })
    .run()
}

export function getUserSetting(db: Db, userId: UserId, key: string): string | undefined {
  return db
    .select()
    .from(userSettings)
    .where(and(eq(userSettings.userId, userId), eq(userSettings.key, key)))
    .get()?.value
}

export function setUserSetting(db: Db, userId: UserId, key: string, value: string): void {
  db.insert(userSettings)
    .values({ userId, key, value })
    .onConflictDoUpdate({ target: [userSettings.userId, userSettings.key], set: { value } })
    .run()
}

export function allUserSettings(db: Db, userId: UserId): Record<string, string> {
  return Object.fromEntries(
    db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .all()
      .map((r) => [r.key, r.value]),
  )
}

export function getModel(db: Db, userId: UserId, defaultModel: string): string {
  const raw = getUserSetting(db, userId, 'model')
  if (raw && raw.trim()) return raw
  return legacyModel(db, userId) ?? defaultModel
}

export function getRoleModel(db: Db, userId: UserId, role: Role, roleDefault: string): string {
  const raw = getUserSetting(db, userId, `model.${role}`)
  if (raw && raw.trim()) return raw
  return getModel(db, userId, roleDefault)
}

function legacyModel(db: Db, userId: UserId): string | undefined {
  const raw = getUserSetting(db, userId, 'roles')
  if (!raw) return undefined
  try {
    const roles = JSON.parse(raw) as Record<string, string>
    return roles.conversation || roles.judge || roles.generator || roles.translator
  } catch {
    return undefined
  }
}
