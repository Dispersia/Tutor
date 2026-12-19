import type { UserId, CardId, DeckId } from '../../ids'
import { and, desc, eq, gte, ne, sql } from 'drizzle-orm'
import type { Db } from '../client'
import { cards, reviews } from '../schema'
import { id, now } from './helpers'

export interface ReviewInput {
  cardId: CardId
  userId: UserId
  exerciseId: string
  score: number
  latencyMs?: number
  detail?: Record<string, unknown>
  audioRef?: string
}

export function addReview(db: Db, r: ReviewInput): void {
  db.insert(reviews).values(reviewValues(r)).run()
}

function reviewValues(r: ReviewInput) {
  return {
    id: id(),
    cardId: r.cardId,
    userId: r.userId,
    exerciseId: r.exerciseId,
    score: r.score,
    latencyMs: r.latencyMs ?? 0,
    detailJson: JSON.stringify(r.detail ?? {}),
    audioRef: r.audioRef ?? null,
    createdAt: now(),
  }
}

export function lastExerciseUse(db: Db, userId: UserId): Map<string, number> {
  const rows = db
    .select({ exerciseId: reviews.exerciseId, last: sql<number>`max(${reviews.createdAt})` })
    .from(reviews)
    .where(eq(reviews.userId, userId))
    .groupBy(reviews.exerciseId)
    .all()
  return new Map(
    rows.filter((r) => r.exerciseId).map((r) => [r.exerciseId as string, Number(r.last)]),
  )
}

export function introducedCardIds(db: Db, userId: UserId): Set<CardId> {
  const rows = db
    .select({ cardId: reviews.cardId })
    .from(reviews)
    .where(and(eq(reviews.userId, userId), eq(reviews.exerciseId, 'introduce')))
    .all()
  return new Set(rows.map((r) => r.cardId).filter((c): c is CardId => Boolean(c)))
}

export interface DailyReviewCounts {
  newCards: number
  reviews: number
}

export function dailyReviewCounts(db: Db, userId: UserId, since: number): DailyReviewCounts {
  return { newCards: cardsGradedSince(db, userId, since), reviews: gradedCount(db, userId, since) }
}

export interface DeckAttempt {
  cardId: CardId
  exerciseId: string
  score: number
  latencyMs: number
  createdAt: number
}

function attemptOf(row: {
  cardId: CardId | null
  exerciseId: string | null
  score: number | null
  latencyMs: number | null
  createdAt: number
}): DeckAttempt {
  return {
    cardId: (row.cardId ?? '') as CardId,
    exerciseId: row.exerciseId ?? '',
    score: Number(row.score ?? 0),
    latencyMs: Number(row.latencyMs ?? 0),
    createdAt: Number(row.createdAt),
  }
}

export function deckAttempts(db: Db, userId: UserId, deckId: DeckId): DeckAttempt[] {
  return db
    .select({
      cardId: reviews.cardId,
      exerciseId: reviews.exerciseId,
      score: reviews.score,
      latencyMs: reviews.latencyMs,
      createdAt: reviews.createdAt,
    })
    .from(reviews)
    .innerJoin(cards, eq(cards.id, reviews.cardId))
    .where(and(eq(reviews.userId, userId), eq(cards.deckId, deckId)))
    .orderBy(desc(reviews.createdAt))
    .all()
    .map(attemptOf)
}

function cardsGradedSince(db: Db, userId: UserId, since: number): number {
  return db
    .select({ cardId: reviews.cardId })
    .from(reviews)
    .where(and(eq(reviews.userId, userId), ne(reviews.exerciseId, 'introduce')))
    .groupBy(reviews.cardId)
    .having(sql`min(${reviews.createdAt}) >= ${since}`)
    .all().length
}

function gradedCount(db: Db, userId: UserId, since: number): number {
  const row = db
    .select({ n: sql<number>`count(*)` })
    .from(reviews)
    .where(
      and(
        eq(reviews.userId, userId),
        ne(reviews.exerciseId, 'introduce'),
        gte(reviews.createdAt, since),
      ),
    )
    .get()
  return Number(row?.n ?? 0)
}

const reviewDay = (offsetMin: number) =>
  sql<string>`date(${reviews.createdAt} / 1000 + ${offsetMin * 60}, 'unixepoch')`

export function reviewsByDay(
  db: Db,
  userId: UserId,
  offsetMin = 0,
): { day: string; count: number }[] {
  const day = reviewDay(offsetMin)
  return db
    .select({ day, count: sql<number>`count(*)` })
    .from(reviews)
    .where(eq(reviews.userId, userId))
    .groupBy(day)
    .all()
    .map((r) => ({ day: r.day, count: Number(r.count) }))
}
