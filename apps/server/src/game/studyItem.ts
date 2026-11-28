import type { FsrsState } from './srs'

export interface StudyFace {
  id: string
  deckId?: string | null
  payload?: Record<string, unknown>
}

export interface StudyItem<F extends StudyFace> {
  key: string
  head: F
  faces: F[]
}

const templateOf = (card: StudyFace): string =>
  typeof card.payload?.template === 'string' ? card.payload.template : 'vocab'

const isSentence = (card: StudyFace): boolean => templateOf(card) === 'sentence'

function stepKey(card: StudyFace): string | undefined {
  const step = card.payload?.step
  if (typeof step !== 'number' || !card.deckId) return undefined
  return `${card.deckId}:${step}`
}

interface GroupCtx<F extends StudyFace> {
  items: Map<string, StudyItem<F>>
  keyOfCard: Map<string, string>
  order: StudyItem<F>[]
}

export function studyItems<F extends StudyFace>(cards: F[]): StudyItem<F>[] {
  const ctx: GroupCtx<F> = { items: new Map(), keyOfCard: new Map(), order: [] }
  for (const card of cards) addToItem(ctx, card)
  for (const item of [...ctx.order]) mergeReinforcement(ctx, item)
  return ctx.order
}

function addToItem<F extends StudyFace>(ctx: GroupCtx<F>, card: F): void {
  const key = stepKey(card) ?? card.id
  ctx.keyOfCard.set(card.id, key)
  const existing = ctx.items.get(key)
  if (existing) {
    existing.faces.push(card)
    if (isSentence(existing.head) && !isSentence(card)) existing.head = card
    return
  }
  const item: StudyItem<F> = { key, head: card, faces: [card] }
  ctx.items.set(key, item)
  ctx.order.push(item)
}

function mergeReinforcement<F extends StudyFace>(ctx: GroupCtx<F>, item: StudyItem<F>): void {
  const reinforces = item.faces
    .map((f) => f.payload?.reinforces)
    .find((r): r is string => typeof r === 'string')
  if (reinforces === undefined) return
  const host = ctx.items.get(ctx.keyOfCard.get(reinforces) ?? '')
  if (!host || host === item) return
  host.faces.push(...item.faces)
  ctx.items.delete(item.key)
  ctx.order.splice(ctx.order.indexOf(item), 1)
}

export function itemState<F extends StudyFace>(
  item: StudyItem<F>,
  srs: Map<string, FsrsState>,
): FsrsState | undefined {
  return item.faces.map((f) => srs.get(f.id)).find((s): s is FsrsState => Boolean(s))
}

export function faceForItem<F extends StudyFace>(
  item: StudyItem<F>,
  srs: Map<string, FsrsState>,
): F {
  const state = itemState(item, srs)
  const sentences = item.faces.filter(isSentence)
  if (!state || sentences.length === 0 || item.faces.length === 1) return item.head
  if (state.reps <= 1) return state.reps === 0 ? item.head : sentences[0]!
  return state.reps % 2 === 0 ? item.head : sentences[0]!
}
