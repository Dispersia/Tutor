import type { UserId, CardId, DeckId } from '../ids'
import type { Db } from '../db/client'
import { deckAttempts, listCards, type DeckAttempt } from '../db/repo'
import { INTRODUCE_ID, exerciseCatalog } from '../exercises'
import { isLearned, type FsrsState } from '../game/srs'
import { displayReading } from '../text/readings'
import { srsStateMap } from './srs'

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

type ServerCard = ReturnType<typeof listCards>[number]

let titles: Map<string, string> | null = null

function titleOf(exerciseId: string): string {
  titles ??= new Map(exerciseCatalog().map((e) => [e.id, e.title]))
  return titles.get(exerciseId) ?? exerciseId
}

function version(row: DeckAttempt): HistoryVersion {
  return {
    at: row.createdAt,
    exerciseId: row.exerciseId,
    exercise: titleOf(row.exerciseId),
    score: row.score,
  }
}

function groupAttempts(rows: DeckAttempt[]): Map<CardId, DeckAttempt[]> {
  const byCard = new Map<CardId, DeckAttempt[]>()
  for (const row of rows) {
    if (!row.cardId) continue
    const list = byCard.get(row.cardId)
    if (list) list.push(row)
    else byCard.set(row.cardId, [row])
  }
  return byCard
}

function isGraded(rows: DeckAttempt[]): boolean {
  return rows.some((r) => r.exerciseId !== INTRODUCE_ID)
}

function historyFor(
  card: ServerCard | undefined,
  rows: DeckAttempt[],
  state: FsrsState | undefined,
): HistoryCard[] {
  if (!card || !isGraded(rows)) return []
  return [
    {
      cardId: card.id,
      back: card.back,
      front: card.front,
      reading: displayReading(card),
      type: card.type,
      learned: isLearned(state),
      attempts: rows.filter((r) => r.exerciseId !== INTRODUCE_ID).length,
      versions: rows.map(version),
    },
  ]
}

const latestAt = (card: HistoryCard): number => card.versions[0]?.at ?? 0

export function deckHistory(db: Db, userId: UserId, deckId: DeckId): HistoryCard[] {
  const cards = new Map(listCards(db, userId, deckId).map((c) => [c.id, c]))
  const srs = srsStateMap(db, userId)
  return [...groupAttempts(deckAttempts(db, userId, deckId))]
    .flatMap(([cardId, rows]) => historyFor(cards.get(cardId), rows, srs.get(cardId)))
    .sort((a, b) => latestAt(b) - latestAt(a))
}
