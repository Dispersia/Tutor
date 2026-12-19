import { toDeckId } from '../../ids'
import type { App } from '../../context'
import { getDeck } from '../../db/repo'
import { deckHistory } from '../../services'
import { fail } from '../errors'

export function registerDeckHistory(app: App) {
  app.get('/api/decks/:id/history', (c) => {
    const deps = c.get('deps')
    const user = c.get('user')!
    const deckId = toDeckId(String(c.req.param('id')))
    if (!getDeck(deps.db, deckId, user.id)) return fail(c, 404, 'not found')
    return c.json({ cards: deckHistory(deps.db, user.id, deckId) })
  })
}
