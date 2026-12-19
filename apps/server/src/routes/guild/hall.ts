import type { Context } from 'hono'
import {
  addMapRoom,
  buildMapEdge,
  buildMapFloor,
  cycleMapEdge,
  deleteMapRoom,
  hallView,
  markDigestSeen,
  placeMapFurniture,
  relabelMapRoom,
  removeMapFurniture,
  updateMapFurniture,
} from '../../services'
import type { MapEdgeKind } from '../../game/guild'
import type { App, AppEnv } from '../../context'
import { bool, jsonBody, num, oneOf, str } from '../body'
import { fail } from '../errors'

export function registerGuildHall(app: App) {
  app.post('/api/guild/map/room', (c) => addRoomRoute(c))
  app.post('/api/guild/map/room/label', (c) => labelRoomRoute(c))
  app.post('/api/guild/map/room/remove', (c) => removeRoomRoute(c))
  app.post('/api/guild/map/floor', (c) => floorRoute(c))
  app.post('/api/guild/map/edge', (c) => edgeRoute(c))
  app.post('/api/guild/map/edge/cycle', (c) => cycleEdgeRoute(c))
  app.post('/api/guild/map/furniture/place', (c) => placeRoute(c))
  app.post('/api/guild/map/furniture/update', (c) => updateRoute(c))
  app.post('/api/guild/map/furniture/remove', (c) => removeRoute(c))
  app.post('/api/guild/digest/seen', (c) => digestSeen(c))
}

function intField(body: Record<string, unknown>, key: string): number | undefined {
  const value = num(body, key)
  return value !== undefined && Number.isInteger(value) ? value : undefined
}

function hall(c: Context<AppEnv>, res: { ok: boolean; error?: string }) {
  const deps = c.get('deps')
  const user = c.get('user')!
  if (!res.ok) return fail(c, 400, res.error ?? 'could not update the map')
  return c.json({ ok: true, hall: hallView(deps.db, user.id) })
}

function roomOutlineFromBody(body: Record<string, unknown>) {
  const typeId = str(body, 'typeId')
  const x = intField(body, 'x')
  const y = intField(body, 'y')
  const w = intField(body, 'w')
  const h = intField(body, 'h')
  if (
    typeId === undefined ||
    x === undefined ||
    y === undefined ||
    w === undefined ||
    h === undefined
  ) {
    return undefined
  }
  return { typeId, x, y, w, h }
}

async function addRoomRoute(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const outline = roomOutlineFromBody(await jsonBody(c))
  if (!outline) return fail(c, 400, 'typeId, x, y, w and h are required')
  return hall(c, addMapRoom(deps.db, deps.events, user.id, outline))
}

async function labelRoomRoute(c: Context<AppEnv>) {
  const body = await jsonBody(c)
  const roomId = str(body, 'roomId')
  const typeId = str(body, 'typeId')
  if (!roomId || !typeId) return fail(c, 400, 'roomId and typeId required')
  const deps = c.get('deps')
  return hall(c, relabelMapRoom(deps.db, c.get('user')!.id, { roomId, typeId }))
}

async function removeRoomRoute(c: Context<AppEnv>) {
  const roomId = str(await jsonBody(c), 'roomId')
  if (!roomId) return fail(c, 400, 'roomId required')
  const deps = c.get('deps')
  return hall(c, deleteMapRoom(deps.db, deps.events, c.get('user')!.id, roomId))
}

async function floorRoute(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const body = await jsonBody(c)
  const x = intField(body, 'x')
  const y = intField(body, 'y')
  if (x === undefined || y === undefined) return fail(c, 400, 'x and y are required')
  return hall(c, buildMapFloor(deps.db, deps.events, user.id, x, y))
}

async function edgeRoute(c: Context<AppEnv>) {
  const body = await jsonBody(c)
  const orientation = oneOf(body, 'orientation', ['h', 'v'] as const)
  const kind = oneOf(body, 'kind', ['wall', 'door', 'erase'] as const)
  const x = intField(body, 'x')
  const y = intField(body, 'y')
  if (!orientation || !kind) return fail(c, 400, 'orientation and kind are required')
  if (x === undefined || y === undefined) return fail(c, 400, 'x and y are required')
  const deps = c.get('deps')
  const res = buildMapEdge(deps.db, deps.events, c.get('user')!.id, {
    orientation,
    kind: kind as MapEdgeKind | 'erase',
    x,
    y,
  })
  return hall(c, res)
}

async function cycleEdgeRoute(c: Context<AppEnv>) {
  const body = await jsonBody(c)
  const orientation = oneOf(body, 'orientation', ['h', 'v'] as const)
  const x = intField(body, 'x')
  const y = intField(body, 'y')
  if (!orientation || x === undefined || y === undefined) {
    return fail(c, 400, 'orientation, x and y are required')
  }
  const deps = c.get('deps')
  return hall(c, cycleMapEdge(deps.db, deps.events, c.get('user')!.id, { orientation, x, y }))
}

async function placeRoute(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const body = await jsonBody(c)
  const itemId = str(body, 'itemId')
  const x = intField(body, 'x')
  const y = intField(body, 'y')
  if (!itemId || x === undefined || y === undefined)
    return fail(c, 400, 'itemId, x and y are required')
  const swatch = str(body, 'swatch') || '#c98a5e'
  const res = placeMapFurniture(deps.db, user.id, {
    itemId,
    x,
    y,
    rotation: intField(body, 'rotation') ?? 0,
    flipped: bool(body, 'flipped') ?? false,
    swatch,
  })
  return hall(c, res)
}

async function updateRoute(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const body = await jsonBody(c)
  const id = str(body, 'id')
  if (!id) return fail(c, 400, 'id required')
  const res = updateMapFurniture(deps.db, user.id, {
    id,
    rotation: intField(body, 'rotation'),
    flipped: bool(body, 'flipped'),
    swatch: str(body, 'swatch'),
    x: intField(body, 'x'),
    y: intField(body, 'y'),
  })
  return hall(c, res)
}

async function removeRoute(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const id = str(await jsonBody(c), 'id')
  if (!id) return fail(c, 400, 'id required')
  return hall(c, removeMapFurniture(deps.db, user.id, id))
}

function digestSeen(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  markDigestSeen(deps.db, user.id, Date.now())
  return c.json({ ok: true })
}
