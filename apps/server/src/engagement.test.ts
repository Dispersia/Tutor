import type { UserId } from './ids'
import { expect, test } from 'bun:test'
import { openDb, type Db } from './db/client'
import {
  addItems,
  bumpDailyCounter,
  createUser,
  getHaul,
  getItemCount,
  listEquipment,
  setUserSetting,
} from './db/repo'
import { EventBus } from './events'
import { GRACE_CHARGES, commissionFor, luckyBonus, needsGrace, seededUnit } from './game/engagement'
import { ITEMS, actionsForSkill, skillXpForLevel } from './game/skills'
import {
  awardActionXp,
  buyUpgrade,
  claimCommission,
  claimHaulView,
  collectionView,
  combatResolve,
  commissionView,
  completeAction,
  equipItem,
  haulView,
  settleRigs,
  startEncounter,
  wireEngagement,
  workshopView,
} from './services'

function setup() {
  const { db, sqlite } = openDb(':memory:')
  const bus = new EventBus()
  const user = createUser(db, { username: 'alice', passwordHash: 'x' })
  return { db, bus, user, sqlite }
}

function levelSkill(db: Db, bus: EventBus, userId: UserId, skill: 'mining', level: number) {
  let total = 0
  for (let i = 1; i < level; i++) total += skillXpForLevel(i)
  for (const a of actionsForSkill(skill)) {
    awardActionXp(db, bus, userId, { actionId: a.id, amount: total })
  }
}

test('engagement helpers are deterministic and gate on missed days', () => {
  expect(seededUnit('same')).toBe(seededUnit('same'))
  expect(seededUnit('same')).not.toBe(seededUnit('other'))
  expect(commissionFor('u1', '2026-01-01').id).toBe(commissionFor('u1', '2026-01-01').id)
  expect(commissionFor('u1', '2026-01-01').target).toBeGreaterThan(0)
  expect(needsGrace(undefined, '2026-01-05')).toBe(false)
  expect(needsGrace('2026-01-04', '2026-01-05')).toBe(false)
  expect(needsGrace('2026-01-03', '2026-01-05')).toBe(true)
  expect(
    luckyBonus({ userId: 'u', actionId: 'a', from: 0, to: 1, crafted: 5, creditedSec: 100 }),
  ).toBe(0)
})

test('a long away settle records a haul with a claim that clears it', () => {
  const { db, bus, user, sqlite } = setup()
  const t0 = 1_000_000_000_000
  completeAction(db, bus, user.id, { actionId: 'mine-copper', now: t0 })
  settleRigs(db, bus, user.id, t0 + 60_000)
  expect(getHaul(db, user.id)).toBeUndefined()

  settleRigs(db, bus, user.id, t0 + 600_000)
  const haul = haulView(db, user.id)
  expect(haul).not.toBeNull()
  expect(haul!.awayMs).toBeGreaterThanOrEqual(300_000)
  expect(haul!.gained.copper_ore ?? 0).toBeGreaterThan(0)
  expect(haul!.xp['mine-copper'] ?? 0).toBeGreaterThan(0)

  expect(claimHaulView(db, user.id).haul).not.toBeNull()
  expect(haulView(db, user.id)).toBeNull()
  sqlite.close()
})

test('returning after missed days grants double run extensions that run out', () => {
  const { db, bus, user, sqlite } = setup()
  setUserSetting(db, user.id, 'lastDrillDay', '2026-01-01')
  setUserSetting(db, user.id, 'graceLeft', '0')
  const now = Date.parse('2026-01-04T12:00:00Z')
  const first = completeAction(db, bus, user.id, { actionId: 'mine-copper', now })
  expect(first.graceUsed).toBe(true)
  expect(first.graceLeft).toBe(GRACE_CHARGES - 1)
  const second = completeAction(db, bus, user.id, { actionId: 'mine-copper', now: now + 1000 })
  expect(second.graceUsed).toBe(true)
  const third = completeAction(db, bus, user.id, { actionId: 'mine-copper', now: now + 2000 })
  expect(third.graceUsed).toBe(true)
  const fourth = completeAction(db, bus, user.id, { actionId: 'mine-copper', now: now + 3000 })
  expect(fourth.graceUsed).toBe(false)
  expect(fourth.graceLeft).toBe(0)
  sqlite.close()
})

test('misses enrage the monster and correct answers calm it', () => {
  const { db, bus, user, sqlite } = setup()
  startEncounter(db, bus, user.id, 'slime')
  const first = combatResolve(db, bus, user.id, false)!
  expect(first.enrage).toBe(1)
  expect(first.playerDamage).toBe(3)
  const second = combatResolve(db, bus, user.id, false)!
  expect(second.enrage).toBe(2)
  expect(second.playerDamage).toBe(3)
  const calm = combatResolve(db, bus, user.id, true)!
  expect(calm.enrage).toBe(1)
  sqlite.close()
})

test('a daily commission tracks progress and pays once', () => {
  const { db, bus, user, sqlite } = setup()
  const before = commissionView(db, user.id)
  expect(before.claimed).toBe(false)
  expect(before.progress).toBeLessThan(before.target)
  const early = claimCommission(db, bus, user.id, Date.now())
  expect(early.ok).toBe(false)

  bumpDailyCounter(db, user.id, before.day, before.kind, before.target)
  expect(commissionView(db, user.id).done).toBe(true)
  const ok = claimCommission(db, bus, user.id, Date.now())
  expect(ok.ok).toBe(true)
  expect(ok.commission?.claimed).toBe(true)
  expect(getItemCount(db, user.id, 'coins')).toBe(before.reward.count)
  expect(claimCommission(db, bus, user.id, Date.now()).ok).toBe(false)
  sqlite.close()
})

test('collection log records gains and wins and unlocks achievements', () => {
  const { db, bus, user, sqlite } = setup()
  wireEngagement(db, bus)
  bus.emit('item.gained', { userId: user.id, itemId: 'copper_ore', count: 2 })
  bus.emit('combat.ended', { userId: user.id, monsterId: 'slime', outcome: 'won' })
  const view = collectionView(db, user.id)
  expect(view.items.some((i) => i.itemId === 'copper_ore' && i.count === 2)).toBe(true)
  expect(view.monsters.find((m) => m.id === 'slime')?.count).toBe(1)
  expect(view.achievements.find((a) => a.id === 'slime-slayer')?.unlocked).toBe(true)
  expect(view.achievements.find((a) => a.id === 'dragon-slayer')?.unlocked).toBe(false)
  sqlite.close()
})

test('collection backfills items already owned and sees equipped gear', () => {
  const { db, bus, user, sqlite } = setup()
  addItems(db, user.id, 'bronze_sword', 1)
  equipItem(db, bus, user.id, 'bronze_sword')
  expect(listEquipment(db, user.id).length).toBe(1)
  const view = collectionView(db, user.id)
  expect(view.items.some((i) => i.itemId === 'bronze_sword')).toBe(true)
  expect(view.items.some((i) => i.itemId === 'copper_ore')).toBe(false)
  expect(ITEMS.length).toBeGreaterThan(20)
  sqlite.close()
})

test('workshop starts with the campfire and gates builds on level and coins', () => {
  const { db, bus, user, sqlite } = setup()
  const initial = workshopView(db, user.id)
  expect(initial.built).toBe(1)
  expect(initial.upgrades.find((u) => u.id === 'campfire')?.owned).toBe(true)
  addItems(db, user.id, 'coins', 100)
  const locked = buyUpgrade(db, bus, user.id, 'mine-headframe')
  expect(locked.ok).toBe(false)
  expect(locked.error).toBe('level requirement not met')

  levelSkill(db, bus, user.id, 'mining', 2)
  const built = buyUpgrade(db, bus, user.id, 'mine-headframe')
  expect(built.ok).toBe(true)
  expect(built.workshop?.built).toBe(2)
  expect(getItemCount(db, user.id, 'coins')).toBe(80)
  expect(buyUpgrade(db, bus, user.id, 'mine-headframe').ok).toBe(false)
  expect(buyUpgrade(db, bus, user.id, 'nope').ok).toBe(false)
  sqlite.close()
})
