import type { Card } from '@tutor/core'
import { stripEndPunctuation } from '../text/normalize'

export function payloadTokens(card: Card): string[] {
  const t = card.payload?.tokens
  if (!Array.isArray(t)) return []
  const tokens = t.filter((x): x is string => typeof x === 'string' && x.length > 0)
  return stripEndPunctuation(tokens)
}

export const hasPayloadSentence = (card: Card): boolean => payloadTokens(card).length >= 2

export const isUtterance = (card: Card): boolean => card.type === 'phrase'

export const payloadString = (card: Card, key: string): string | undefined => {
  const v = card.payload?.[key]
  return typeof v === 'string' && v.length > 0 ? v : undefined
}
