export const HAUL_MIN_AWAY_MS = 5 * 60_000
export const GRACE_CHARGES = 3
export const GRACE_MULTIPLIER = 2

function hashString(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export function seededUnit(seed: string): number {
  return hashString(seed) / 4294967296
}

const PROC_PER_CRAFT = 0.004
const PROC_CHANCE_CAP = 0.5

function luckyProcChance(crafted: number): number {
  if (crafted <= 0) return 0
  return Math.min(PROC_CHANCE_CAP, 1 - Math.exp(-crafted * PROC_PER_CRAFT))
}

export interface LuckyArgs {
  userId: string
  actionId: string
  from: number
  to: number
  crafted: number
  creditedSec: number
}

export function luckyBonus(args: LuckyArgs): number {
  if (args.creditedSec < 300 || args.crafted < 3) return 0
  const chance = luckyProcChance(args.crafted)
  const seed = `${args.userId}|${args.actionId}|${args.from}|${args.to}|${args.crafted}`
  if (seededUnit(seed) >= chance) return 0
  return Math.max(1, Math.round(args.crafted * 0.05))
}

type CommissionKind = 'drills' | 'correct' | 'xp' | 'wins'

export interface CommissionTemplate {
  id: string
  title: string
  description: string
  kind: CommissionKind
  target: number
  reward: number
}

const COMMISSION_TEMPLATES: CommissionTemplate[] = [
  {
    id: 'warm-up',
    title: 'Warm-up',
    description: 'Complete 10 drills today',
    kind: 'drills',
    target: 10,
    reward: 40,
  },
  {
    id: 'sharp',
    title: 'Sharp practice',
    description: 'Answer 8 drills correctly today',
    kind: 'correct',
    target: 8,
    reward: 50,
  },
  {
    id: 'session',
    title: 'Study session',
    description: 'Earn 80 XP today',
    kind: 'xp',
    target: 80,
    reward: 60,
  },
  {
    id: 'hunt',
    title: 'Monster hunt',
    description: 'Win a fight today',
    kind: 'wins',
    target: 1,
    reward: 70,
  },
]

export function commissionFor(userId: string, day: string): CommissionTemplate {
  const index = hashString(`${userId}|${day}`) % COMMISSION_TEMPLATES.length
  return COMMISSION_TEMPLATES[index]!
}

function dayNumber(day: string): number {
  return Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000)
}

function missedDays(lastDay: string | undefined, today: string): number {
  if (!lastDay) return 0
  return Math.max(0, dayNumber(today) - dayNumber(lastDay))
}

export function needsGrace(lastDay: string | undefined, today: string): boolean {
  return missedDays(lastDay, today) > 1
}
