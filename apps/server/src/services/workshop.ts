import type { UserId } from '../ids'
import type { Db } from '../db/client'
import type { EventBus } from '../events'
import { addWorkshopUpgrade, getItemCount, listWorkshopOwned, spendableCount } from '../db/repo'
import { atomic } from '../db/repo/helpers'
import { WORKSHOP_BY_ID, WORKSHOP_UPGRADES, type WorkshopUpgrade } from '../game/workshop'
import { consumeItems } from './items'
import { skillLevelOf } from './progress'

interface WorkshopUpgradeView extends WorkshopUpgrade {
  owned: boolean
  levelOk: boolean
  currentLevel: number
  canAfford: boolean
  locked: boolean
}

interface WorkshopView {
  coins: number
  built: number
  total: number
  upgrades: WorkshopUpgradeView[]
}

function ownedSet(db: Db, userId: UserId): Set<string> {
  const owned = listWorkshopOwned(db, userId)
  for (const u of WORKSHOP_UPGRADES) if (u.cost <= 0) owned.add(u.id)
  return owned
}

function upgradeView(
  db: Db,
  userId: UserId,
  def: WorkshopUpgrade,
  owned: boolean,
  coins: number,
): WorkshopUpgradeView {
  const currentLevel = def.skill ? skillLevelOf(db, userId, def.skill) : 1
  const levelOk = currentLevel >= def.level
  const canAfford = coins >= def.cost
  return {
    ...def,
    owned,
    levelOk,
    currentLevel,
    canAfford,
    locked: !owned && (!levelOk || !canAfford),
  }
}

export function workshopView(db: Db, userId: UserId): WorkshopView {
  const owned = ownedSet(db, userId)
  const coins = spendableCount(db, userId, 'coins')
  const upgrades = WORKSHOP_UPGRADES.map((def) =>
    upgradeView(db, userId, def, owned.has(def.id), coins),
  )
  return {
    coins: getItemCount(db, userId, 'coins'),
    built: upgrades.filter((u) => u.owned).length,
    total: upgrades.length,
    upgrades,
  }
}

export interface BuyResult {
  ok: boolean
  error?: string
  workshop?: WorkshopView
}

function buyUpgradeTx(db: Db, bus: EventBus, userId: UserId, upgradeId: string): BuyResult {
  const def = WORKSHOP_BY_ID.get(upgradeId)
  if (!def) return { ok: false, error: 'unknown upgrade' }
  const view = workshopView(db, userId)
  const entry = view.upgrades.find((u) => u.id === upgradeId)!
  if (entry.owned) return { ok: false, error: 'already built' }
  if (!entry.levelOk) return { ok: false, error: 'level requirement not met' }
  if (spendableCount(db, userId, 'coins') < def.cost)
    return { ok: false, error: 'not enough coins' }
  if (def.cost > 0) consumeItems(db, bus, userId, [{ item: 'coins', count: def.cost }])
  addWorkshopUpgrade(db, userId, def.id)
  return { ok: true, workshop: workshopView(db, userId) }
}

export const buyUpgrade = atomic(buyUpgradeTx)
