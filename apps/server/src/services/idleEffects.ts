import type { UserId } from '../ids'
import { getUserSetting, recordHaul, setUserSetting, type HaulEvent } from '../db/repo'
import type { Db } from '../db/client'
import {
  GRACE_CHARGES,
  GRACE_MULTIPLIER,
  HAUL_MIN_AWAY_MS,
  luckyBonus,
  needsGrace,
} from '../game/engagement'
import type { RigSettle } from '../game/idle'
import { userDay } from './clock'
import type { AllXpAwards } from './progress'

interface AwayTotals {
  produced: Record<string, number>
  xp: Map<string, number>
  awayMs: number
  events: HaulEvent[]
}

interface AwayHaulReq {
  totals: AwayTotals
  awards: AllXpAwards
  now: number
}

export function recordAwayHaul(db: Db, userId: UserId, req: AwayHaulReq): void {
  const { totals, awards, now } = req
  if (totals.awayMs < HAUL_MIN_AWAY_MS && totals.events.length === 0) return
  recordHaul(
    db,
    userId,
    {
      awayMs: totals.awayMs,
      gained: totals.produced,
      xp: Object.fromEntries(totals.xp),
      levelUps: awards.levelUps,
      events: totals.events,
    },
    now,
  )
}

interface LuckyArgs {
  userId: UserId
  actionId: string
  from: number
  to: number
  settle: RigSettle
  bank: Map<string, number>
  events: HaulEvent[]
  emit: (item: string, count: number) => void
}

export function applyLuckyProc(args: LuckyArgs): void {
  const { settle } = args
  const count = luckyBonus({
    userId: args.userId,
    actionId: args.actionId,
    from: args.from,
    to: args.to,
    crafted: settle.crafted,
    creditedSec: settle.creditedSec,
  })
  const item = Object.keys(settle.produced)[0]
  if (count <= 0 || !item) return
  args.bank.set(item, (args.bank.get(item) ?? 0) + count)
  settle.produced[item] = (settle.produced[item] ?? 0) + count
  args.events.push({ actionId: args.actionId, kind: 'lucky', item, count })
  args.emit(item, count)
}

export interface GraceState {
  multiplier: number
  used: boolean
  left: number
}

export function graceForDrill(db: Db, userId: UserId, now: number): GraceState {
  const day = userDay(db, userId, now)
  const last = getUserSetting(db, userId, 'lastDrillDay')
  let left = Number(getUserSetting(db, userId, 'graceLeft') ?? 0) || 0
  if (left === 0 && needsGrace(last, day)) left = GRACE_CHARGES
  const used = left > 0
  if (used) left -= 1
  setUserSetting(db, userId, 'lastDrillDay', day)
  setUserSetting(db, userId, 'graceLeft', String(left))
  return { multiplier: used ? GRACE_MULTIPLIER : 1, used, left }
}
