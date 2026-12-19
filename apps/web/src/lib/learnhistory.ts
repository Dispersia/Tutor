interface HistoryVersion {
  at: number
  exerciseId: string
  exercise: string
  score: number
}

export interface HistoryCard {
  cardId: string
  back: string
  front: string
  reading: string
  type: string
  learned: boolean
  attempts: number
  versions: HistoryVersion[]
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

export function compactAgo(ts: number, now = Date.now()): string {
  const gap = Math.max(0, now - ts)
  if (gap < MINUTE) return 'now'
  if (gap < HOUR) return `${Math.floor(gap / MINUTE)}m`
  if (gap < DAY) return `${Math.floor(gap / HOUR)}h`
  if (gap < 7 * DAY) return `${Math.floor(gap / DAY)}d`
  if (gap < 30 * DAY) return `${Math.floor(gap / (7 * DAY))}w`
  if (gap < 365 * DAY) return `${Math.floor(gap / (30 * DAY))}mo`
  return `${Math.floor(gap / (365 * DAY))}y`
}
