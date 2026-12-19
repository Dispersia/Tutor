import type { UserId } from '../ids'
import { addGuildLog, getGuildState } from '../db/repo'
import type { Db } from '../db/client'
import { seededUnit } from '../game/engagement'
import { CONTRACTS } from '../game/combat'
import { BOSSES } from '../game/guild'
import { userDay } from './clock'
import { parseFlags, roomBuilt, saveFlags } from './guild'
import { weekStart } from './overview'

interface WeeklyBest {
  bossId: string
  turns: number
}

function pickWeekly(userId: string, week: string) {
  const bossIndex = Math.floor(seededUnit(`${userId}|${week}|boss`) * BOSSES.length) % BOSSES.length
  const boss = BOSSES[bossIndex]!
  const contractIndex =
    Math.floor(seededUnit(`${userId}|${week}|contract`) * CONTRACTS.length) % CONTRACTS.length
  const contract = CONTRACTS[contractIndex]!
  return { boss, contract }
}

function weeklyBests(flags: ReturnType<typeof parseFlags>): Record<string, WeeklyBest> {
  const raw = flags.weeklyBest
  return raw && typeof raw === 'object' ? (raw as Record<string, WeeklyBest>) : {}
}

export function weeklyContract(db: Db, userId: UserId, now = Date.now()) {
  const week = weekStart(userDay(db, userId, now))
  const { boss, contract } = pickWeekly(userId, week)
  const flags = parseFlags(getGuildState(db, userId)!.flagsJson)
  const best = weeklyBests(flags)[week]
  const unlocked = roomBuilt(db, userId, 'boss_gate')
  return {
    week,
    bossId: boss.id,
    bossName: boss.name,
    bossIcon: boss.icon,
    contractId: contract.id,
    contractName: contract.name,
    title: `${boss.name} Bane`,
    bestTurns: best ? best.turns : null,
    unlocked,
    lockReason: unlocked ? null : 'Build the Boss Gate room',
  }
}

function saveBest(
  db: Db,
  userId: UserId,
  flags: ReturnType<typeof parseFlags>,
  info: { week: string; title: string; bossId: string; turns: number },
): void {
  const bests = weeklyBests(flags)
  bests[info.week] = { bossId: info.bossId, turns: info.turns }
  flags.weeklyBest = bests
  const titles = Array.isArray(flags.titles) ? (flags.titles as string[]) : []
  if (!titles.includes(info.title)) flags.titles = [...titles, info.title]
  saveFlags(db, userId, flags)
}

interface WeeklyClearReq {
  db: Db
  userId: UserId
  now: number
  bossId: string
  contractId: string
  turns: number
}

function finishWeeklyClear(
  req: WeeklyClearReq,
  weekly: NonNullable<ReturnType<typeof weeklyContract>>,
  flags: ReturnType<typeof parseFlags>,
): { week: string; title: string; bestTurns: number; newBest: boolean } {
  saveBest(req.db, req.userId, flags, {
    week: weekly.week,
    title: weekly.title,
    bossId: req.bossId,
    turns: req.turns,
  })
  addGuildLog(req.db, req.userId, {
    kind: 'weekly',
    text: `Weekly contract cleared: ${weekly.bossName} in ${req.turns} turns (${weekly.title}).`,
    data: { week: weekly.week, bossId: req.bossId, turns: req.turns },
  })
  return { week: weekly.week, title: weekly.title, bestTurns: req.turns, newBest: true }
}

export function recordWeeklyClear(req: WeeklyClearReq) {
  const weekly = weeklyContract(req.db, req.userId, req.now)
  if (!weekly.unlocked || weekly.bossId !== req.bossId || weekly.contractId !== req.contractId) {
    return undefined
  }
  const flags = parseFlags(getGuildState(req.db, req.userId)!.flagsJson)
  const prev = weeklyBests(flags)[weekly.week]
  if (prev && prev.turns <= req.turns) {
    return { week: weekly.week, title: weekly.title, bestTurns: prev.turns, newBest: false }
  }
  return finishWeeklyClear(req, weekly, flags)
}
