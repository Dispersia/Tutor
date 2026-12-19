import type { Context } from 'hono'
import { buildRoom, hallView, markDigestSeen, saveRoomLayout, upgradeRoom } from '../../services'
import type { App, AppEnv } from '../../context'
import { jsonBody, str } from '../body'
import { fail } from '../errors'

export function registerGuildHall(app: App) {
  app.post('/api/guild/rooms/build', (c) => roomAction(c, 'build'))
  app.post('/api/guild/rooms/upgrade', (c) => roomAction(c, 'upgrade'))
  app.post('/api/guild/rooms/layout', (c) => layoutAction(c))
  app.post('/api/guild/digest/seen', (c) => digestSeen(c))
}

async function roomAction(c: Context<AppEnv>, kind: 'build' | 'upgrade') {
  const deps = c.get('deps')
  const user = c.get('user')!
  const roomId = str(await jsonBody(c), 'roomId')
  if (!roomId) return fail(c, 400, 'roomId required')
  const res =
    kind === 'build'
      ? buildRoom(deps.db, deps.events, user.id, roomId)
      : upgradeRoom(deps.db, deps.events, user.id, roomId)
  if (!res.ok) return fail(c, 400, res.error ?? 'cannot update room')
  return c.json({ ok: true, hall: hallView(deps.db, user.id) })
}

async function layoutAction(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const body = await jsonBody(c)
  const roomId = str(body, 'roomId')
  if (!roomId) return fail(c, 400, 'roomId required')
  const placements: unknown[] = Array.isArray(body.placements) ? (body.placements as unknown[]) : []
  const res = saveRoomLayout(deps.db, user.id, roomId, placements)
  if (!res.ok) return fail(c, 400, res.error ?? 'cannot save layout')
  return c.json({ ok: true, hall: hallView(deps.db, user.id) })
}

function digestSeen(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  markDigestSeen(deps.db, user.id, Date.now())
  return c.json({ ok: true })
}
