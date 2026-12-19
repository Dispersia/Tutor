import type { UserId } from '../ids'
import type { Db } from '../db/client'
import type { EventBus } from '../events'
import {
  claimHaul,
  bumpDailyCounter,
  commissionClaimed,
  getDailyCounters,
  getHaul,
  getItemCount,
  listCollection,
  listEquipment,
  listInventory,
  markCommissionClaimed,
  recordCollection,
  type HaulData,
} from '../db/repo'
import { atomic } from '../db/repo/helpers'
import { commissionFor, type CommissionTemplate } from '../game/engagement'
import { ACHIEVEMENTS } from '../game/collection'
import { MONSTERS } from '../game/combat'
import { ITEMS, type SkillId } from '../game/skills'
import { accountLevel } from './board'
import { userDay } from './clock'
import { grantFixedItems } from './items'
import { loadProgress, skillLevelOf } from './progress'

const wired = new WeakSet<EventBus>()

export function wireEngagement(db: Db, events: EventBus): void {
  if (wired.has(events)) return
  wired.add(events)
  events.on('item.gained', (e) => {
    recordCollection(db, e.userId, 'item', e.itemId, e.count)
  })
  events.on('combat.ended', (e) => {
    if (e.outcome === 'won') recordCollection(db, e.userId, 'monster', e.monsterId, 1)
  })
}

export function bumpTodayCounter(
  db: Db,
  userId: UserId,
  key: string,
  amount = 1,
  now = Date.now(),
): void {
  bumpDailyCounter(db, userId, userDay(db, userId, now), key, amount)
}

export interface CommissionView {
  day: string
  id: string
  title: string
  description: string
  kind: CommissionTemplate['kind']
  target: number
  progress: number
  done: boolean
  claimed: boolean
  reward: { item: string; count: number }
}

export function commissionView(db: Db, userId: UserId, now = Date.now()): CommissionView {
  const day = userDay(db, userId, now)
  const template = commissionFor(userId, day)
  const counters = getDailyCounters(db, userId, day)
  const progress = Math.min(template.target, counters[template.kind] ?? 0)
  return {
    day,
    id: template.id,
    title: template.title,
    description: template.description,
    kind: template.kind,
    target: template.target,
    progress,
    done: progress >= template.target,
    claimed: commissionClaimed(db, userId, day),
    reward: { item: 'coins', count: template.reward },
  }
}

export interface ClaimResult {
  ok: boolean
  error?: string
  commission?: CommissionView
}

function claimCommissionTx(db: Db, bus: EventBus, userId: UserId, now: number): ClaimResult {
  const view = commissionView(db, userId, now)
  if (view.claimed) return { ok: false, error: 'already claimed' }
  if (!view.done) return { ok: false, error: 'commission not complete yet' }
  const template = commissionFor(userId, view.day)
  grantFixedItems(db, bus, userId, [{ item: 'coins', count: template.reward }])
  markCommissionClaimed(db, userId, view.day, template.id)
  return { ok: true, commission: commissionView(db, userId, now) }
}

export const claimCommission = atomic(claimCommissionTx)

export function haulView(db: Db, userId: UserId): HaulData | null {
  return getHaul(db, userId) ?? null
}

export function claimHaulView(db: Db, userId: UserId): { ok: boolean; haul: HaulData | null } {
  const haul = claimHaul(db, userId)
  return { ok: true, haul: haul ?? null }
}

interface CollectionItemView {
  itemId: string
  name: string
  icon: string
  tier: string
  count: number
  firstAt: number | null
}

interface CollectionMonsterView {
  id: string
  name: string
  icon: string
  level: number
  count: number
}

export interface CollectionView {
  achievements: {
    id: string
    name: string
    description: string
    icon: string
    unlocked: boolean
  }[]
  items: CollectionItemView[]
  monsters: CollectionMonsterView[]
  totalItems: number
  totalMonsters: number
}

function collectionMaps(db: Db, userId: UserId) {
  const entries = listCollection(db, userId)
  const items = new Map<string, { count: number; firstAt: number }>()
  const monsters = new Map<string, number>()
  for (const e of entries) {
    if (e.kind === 'item') {
      const prev = items.get(e.key)
      items.set(e.key, {
        count: (prev?.count ?? 0) + e.count,
        firstAt: prev ? Math.min(prev.firstAt, e.firstAt) : e.firstAt,
      })
    } else if (e.kind === 'monster') {
      monsters.set(e.key, (monsters.get(e.key) ?? 0) + e.count)
    }
  }
  return { items, monsters }
}

function mergeOwnedItems(
  db: Db,
  userId: UserId,
  items: Map<string, { count: number; firstAt: number }>,
) {
  const owned = new Map<string, number>()
  for (const r of listInventory(db, userId))
    owned.set(r.itemId, (owned.get(r.itemId) ?? 0) + r.count)
  for (const r of listEquipment(db, userId)) {
    owned.set(r.itemId, (owned.get(r.itemId) ?? 0) + 1)
  }
  for (const [id, count] of owned) {
    if (count <= 0 || items.has(id)) continue
    items.set(id, { count, firstAt: 0 })
  }
}

function collectionItems(items: Map<string, { count: number; firstAt: number }>) {
  return ITEMS.filter((i) => items.has(i.id)).map((i) => {
    const e = items.get(i.id)!
    return {
      itemId: i.id,
      name: i.name,
      icon: i.icon,
      tier: i.tier,
      count: e.count,
      firstAt: e.firstAt > 0 ? e.firstAt : null,
    }
  })
}

function achievementCtx(
  db: Db,
  userId: UserId,
  items: Map<string, { count: number; firstAt: number }>,
  monsters: Map<string, number>,
) {
  const progress = loadProgress(db, userId)
  const levels = new Map<string, number>()
  for (const skill of ['blacksmithing', 'mining', 'enchanting'] as SkillId[]) {
    levels.set(skill, skillLevelOf(db, userId, skill, progress.levels))
  }
  return {
    items: new Map([...items].map(([id, e]) => [id, e.count])),
    monsters,
    levels,
    accountLevel: accountLevel(db, userId).level,
    equipped: listEquipment(db, userId).length,
    coins: getItemCount(db, userId, 'coins'),
  }
}

function achievementViews(ctx: ReturnType<typeof achievementCtx>) {
  return ACHIEVEMENTS.map((a) => ({
    id: a.id,
    name: a.name,
    description: a.description,
    icon: a.icon,
    unlocked: a.unlocked(ctx),
  }))
}

function monsterViews(defeated: Map<string, number>): CollectionMonsterView[] {
  return MONSTERS.map((m) => ({
    id: m.id,
    name: m.name,
    icon: m.icon,
    level: m.level,
    count: defeated.get(m.id) ?? 0,
  }))
}

export function collectionView(db: Db, userId: UserId): CollectionView {
  const maps = collectionMaps(db, userId)
  mergeOwnedItems(db, userId, maps.items)
  const ctx = achievementCtx(db, userId, maps.items, maps.monsters)
  const monsters = monsterViews(maps.monsters)
  return {
    achievements: achievementViews(ctx),
    items: collectionItems(maps.items),
    monsters,
    totalItems: maps.items.size,
    totalMonsters: monsters.filter((m) => m.count > 0).length,
  }
}
