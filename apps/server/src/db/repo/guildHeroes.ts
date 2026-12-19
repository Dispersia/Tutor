import type { GearInstanceId, HeroId, UserId } from '../../ids'
import { and, eq } from 'drizzle-orm'
import type { Db } from '../client'
import { heroEquipment, heroes } from '../schema'
import { newId, now } from './helpers'

export interface NewHero {
  userId: UserId
  name: string
  classId: string
  personality: string
  palette: string
  offerId: string
  active: boolean
  talentsJson: string
}

export function listHeroes(db: Db, userId: UserId) {
  return db.select().from(heroes).where(eq(heroes.userId, userId)).all()
}

export function getHero(db: Db, userId: UserId, heroId: HeroId) {
  return db
    .select()
    .from(heroes)
    .where(and(eq(heroes.userId, userId), eq(heroes.id, heroId)))
    .get()
}

export function heroOfferExists(db: Db, userId: UserId, offerId: string): boolean {
  if (!offerId) return false
  const row = db
    .select({ id: heroes.id })
    .from(heroes)
    .where(and(eq(heroes.userId, userId), eq(heroes.offerId, offerId)))
    .get()
  return Boolean(row)
}

function heroValues(id: HeroId, hero: NewHero, at: number) {
  return {
    id,
    userId: hero.userId,
    name: hero.name,
    classId: hero.classId,
    personality: hero.personality,
    palette: hero.palette,
    level: 1,
    xp: 0,
    recoveryEndsAt: 0,
    talentsJson: hero.talentsJson,
    offerId: hero.offerId,
    active: hero.active ? 1 : 0,
    recruitedAt: at,
    updatedAt: at,
  }
}

export function addHero(db: Db, hero: NewHero): HeroId {
  const id = newId<HeroId>()
  db.insert(heroes)
    .values(heroValues(id, hero, now()))
    .run()
  return id
}

export function setHeroActive(db: Db, userId: UserId, heroId: HeroId, active: boolean): void {
  db.update(heroes)
    .set({ active: active ? 1 : 0, updatedAt: now() })
    .where(and(eq(heroes.userId, userId), eq(heroes.id, heroId)))
    .run()
}

export function setHeroTalents(db: Db, userId: UserId, heroId: HeroId, talentsJson: string): void {
  db.update(heroes)
    .set({ talentsJson, updatedAt: now() })
    .where(and(eq(heroes.userId, userId), eq(heroes.id, heroId)))
    .run()
}

export function saveHero(
  db: Db,
  userId: UserId,
  heroId: HeroId,
  patch: { level?: number; xp?: number; hp?: number | null; recoveryEndsAt?: number },
): void {
  const set: Record<string, number | null> = { updatedAt: now() }
  if (patch.level !== undefined) set.level = patch.level
  if (patch.xp !== undefined) set.xp = patch.xp
  if (patch.hp !== undefined) set.hp = patch.hp
  if (patch.recoveryEndsAt !== undefined) set.recoveryEndsAt = patch.recoveryEndsAt
  db.update(heroes)
    .set(set)
    .where(and(eq(heroes.userId, userId), eq(heroes.id, heroId)))
    .run()
}

export function listHeroEquipment(db: Db, userId: UserId) {
  return db.select().from(heroEquipment).where(eq(heroEquipment.userId, userId)).all()
}

export function setHeroEquipment(
  db: Db,
  userId: UserId,
  heroId: HeroId,
  slot: string,
  instanceId: GearInstanceId,
): void {
  const at = now()
  db.insert(heroEquipment)
    .values({ heroId, slot, userId, instanceId, updatedAt: at })
    .onConflictDoUpdate({
      target: [heroEquipment.heroId, heroEquipment.slot],
      set: { instanceId, updatedAt: at },
    })
    .run()
}

export function clearHeroEquipment(db: Db, userId: UserId, heroId: HeroId, slot: string): void {
  db.delete(heroEquipment)
    .where(
      and(
        eq(heroEquipment.userId, userId),
        eq(heroEquipment.heroId, heroId),
        eq(heroEquipment.slot, slot),
      ),
    )
    .run()
}
