import type { UserId, DeckId, CardId } from '../../ids'
import type { ServerCard } from '../../db/repo'
import type { Card, ExerciseContext, ExerciseDef, Learner } from '@tutor/core'
import type { Deps } from '../../context'
import { getDeck, lastExerciseUse, listCards, listDecks } from '../../db/repo'
import { loadLexicon } from '../../deck/lexicon'
import { INTRODUCE_ID, registry } from '../../exercises'
import { buildLessons } from '../../game/curriculum'
import { selectCardId, type CardPickMode, type FsrsState } from '../../game/srs'
import { faceForItem, itemState, studyItems, type StudyItem } from '../../game/studyItem'
import { displayReading } from '../../text/readings'
import { lessonCardsOf, parseLessonId } from '../../services/curriculum'
import { readStudyPrefs, type StudyPrefs } from '../../services/study'
import { srsStateMap, type LoadedCards } from '../../services/srs'

export interface SessionUser {
  id: UserId
  nativeLang: string
  level: string | null
}

export function learnerOf(user: SessionUser, targetLang: string): Learner {
  return {
    id: user.id,
    nativeLang: user.nativeLang,
    targetLang,
    level: user.level ?? 'hsk1',
  }
}

export function studyDeckId(deps: Deps, userId: UserId, prefs?: StudyPrefs): DeckId | undefined {
  const activeId = (prefs ?? readStudyPrefs(deps.db, userId)).activeDeckId
  if (!activeId) return undefined
  return getDeck(deps.db, activeId, userId) ? activeId : undefined
}

export interface StudyPick {
  item: StudyItem<ServerCard>
  fresh: boolean
}

export function pickStudyItem(
  cards: ServerCard[],
  srs: Map<CardId, FsrsState>,
): StudyPick | undefined {
  const items = studyItems(cards)
  if (items.length === 0) return undefined
  const item = pickItem(items, srs, Date.now(), 'study')
  return item ? { item, fresh: !itemState(item, srs) } : undefined
}

export function pickStudyCard(
  cards: ServerCard[],
  srs: Map<CardId, FsrsState>,
): ServerCard | undefined {
  const pick = pickStudyItem(cards, srs)
  return pick ? faceForItem(pick.item, srs) : undefined
}

function pickItem(
  items: StudyItem<ServerCard>[],
  srs: Map<CardId, FsrsState>,
  now: number,
  mode: CardPickMode,
): StudyItem<ServerCard> | undefined {
  const id = selectCardId(
    items.map((i) => i.head.id),
    itemStateMap(items, srs),
    now,
    mode,
  )
  return items.find((i) => i.head.id === id)
}

function faceOfItem(
  item: StudyItem<ServerCard> | undefined,
  srs: Map<CardId, FsrsState>,
): ServerCard | undefined {
  return item ? faceForItem(item, srs) : undefined
}

function itemStateMap(
  items: StudyItem<ServerCard>[],
  srs: Map<CardId, FsrsState>,
): Map<CardId, FsrsState> {
  const map = new Map<CardId, FsrsState>()
  for (const item of items) {
    const state = itemState(item, srs)
    if (state) map.set(item.head.id, state)
  }
  return map
}

export function lessonOfCard(deps: Deps, userId: UserId, card: ServerCard): string | undefined {
  if (!card.deckId) return undefined
  const deck = getDeck(deps.db, card.deckId)
  if (!deck) return undefined
  const key = deck.id
  const lessons = buildLessons(key, lessonCardsOf(listCards(deps.db, userId, deck.id)))
  return lessons.find((l) => l.cardIds.includes(card.id))?.id
}

export interface ReviewPick {
  deps: Deps
  userId: UserId
  deckId?: DeckId
  loaded?: LoadedCards
  exclude?: ReadonlySet<CardId>
  priority?: ReadonlySet<CardId>
}

export function pickReviewCard(req: ReviewPick): ServerCard | undefined {
  const { deps, userId, deckId, loaded, exclude, priority } = req
  const srs = loaded?.srs ?? srsStateMap(deps.db, userId)
  const cards = loaded
    ? loaded.cards.filter((c) => !deckId || c.deckId === deckId)
    : listCards(deps.db, userId, deckId)
  const items = studyItems(cards).filter((i) => itemState(i, srs))
  const pool = prioritize(freshPass(items, exclude), priority)
  return faceOfItem(pickItem(pool, srs, Date.now(), 'combat'), srs)
}

function prioritize(
  items: StudyItem<ServerCard>[],
  priority?: ReadonlySet<CardId>,
): StudyItem<ServerCard>[] {
  if (!priority?.size) return items
  const flagged = items.filter((i) => i.faces.some((f) => priority.has(f.id as CardId)))
  return flagged.length ? flagged : items
}

function freshPass(
  items: StudyItem<ServerCard>[],
  exclude?: ReadonlySet<CardId>,
): StudyItem<ServerCard>[] {
  if (!exclude?.size) return items
  const undrilled = items.filter((i) => !i.faces.some((f) => exclude.has(f.id)))
  return undrilled.length ? undrilled : items
}

export function readingMap(
  db: Deps['db'],
  userId: UserId,
  targetLang: string,
  cards?: Card[],
): Record<string, string> {
  const map: Record<string, string> = {}
  for (const c of cards ?? listCards(db, userId)) {
    if (c.targetLang !== targetLang) continue
    map[c.back] = displayReading(c)
  }
  for (const [word, entry] of loadLexicon(targetLang) ?? []) {
    if (entry.reading && !map[word]) map[word] = entry.reading
  }
  return map
}

export function resolveLesson(
  deps: Deps,
  userId: UserId,
  lessonId: string,
): { deckId: DeckId; cardIds: CardId[]; key: string } | undefined {
  const parts = parseLessonId(lessonId)
  if (!parts) return undefined
  const deck = listDecks(deps.db, userId).find((d) => d.id === parts.key)
  if (!deck) return undefined
  const cards = listCards(deps.db, userId, deck.id)
  const lesson = buildLessons(parts.key, lessonCardsOf(cards))[parts.index]
  if (!lesson) return undefined
  return { deckId: deck.id, cardIds: lesson.cardIds, key: parts.key }
}

export interface DrillPickOpts {
  ctx?: ExerciseContext
  quiet?: boolean
  disabled?: ReadonlySet<string>
}

export function pickNextExercise(
  db: Parameters<typeof lastExerciseUse>[0],
  userId: UserId,
  card: Card,
  learner: Learner,
  opts: DrillPickOpts = {},
): ExerciseDef<unknown> | undefined {
  const pool = eligibleDrills(card, learner, opts)
  if (pool.length === 0) return undefined
  if (pool.length === 1) return pool[0]
  return leastRecentlyUsed(db, userId, pool)
}

function eligibleDrills(card: Card, learner: Learner, opts: DrillPickOpts): ExerciseDef<unknown>[] {
  let all = registry
    .forCard(card, learner)
    .filter((d) => d.id !== INTRODUCE_ID && !d.temporarilyDisabled)
  if (opts.disabled?.size) all = all.filter((d) => !opts.disabled!.has(d.id))
  if (opts.quiet) all = all.filter((d) => d.modality !== 'voice')
  const eligible = opts.ctx ? all.filter((d) => !d.available || d.available(opts.ctx!)) : all
  return eligible.length > 0 ? eligible : all
}

function leastRecentlyUsed(
  db: Parameters<typeof lastExerciseUse>[0],
  userId: UserId,
  pool: ExerciseDef<unknown>[],
): ExerciseDef<unknown> {
  const lastUse = lastExerciseUse(db, userId)
  const oldest = Math.min(...pool.map((d) => lastUse.get(d.id) ?? 0))
  const ties = pool.filter((d) => (lastUse.get(d.id) ?? 0) === oldest)
  return ties[Math.floor(Math.random() * ties.length)]!
}

export function noDrillMessage(disabled: ReadonlySet<string>): string {
  return disabled.size
    ? 'Every exercise kind for this card is turned off — re-enable some in Settings › Study.'
    : 'No exercise available for this card.'
}
