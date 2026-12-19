import type { UserId } from '../ids'
import { addGuildLog, getItemCount, saveGuildMap } from '../db/repo'
import type { Db } from '../db/client'
import { atomic } from '../db/repo/helpers'
import type { EventBus } from '../events'
import {
  FURNITURE_BY_ID,
  ROOM_TYPE_BY_ID,
  edgeKey,
  edgeOnRoom,
  floorKey,
  furnitureCounts,
  furniturePlacementProblem,
  outlineProblem,
  placementCells,
  roomAtCell,
  roomPerimeter,
  type GuildMapState,
  type MapEdgeKind,
  type MapEdgeRef,
  type MapFurniturePlacement,
  type MapRoom,
  type RoomTypeDef,
} from '../game/guild'
import { consumeItems, grantFixedItems } from './items'
import { ensureGuild, guildMapState } from './guild'

function writeMap(db: Db, userId: UserId, map: GuildMapState): void {
  saveGuildMap(db, userId, JSON.stringify(map))
}

interface FurnitureInput {
  itemId: string
  x: number
  y: number
  rotation: number
  flipped: boolean
  swatch: string
}

interface FurnitureUpdateInput {
  id: string
  rotation?: number
  flipped?: boolean
  swatch?: string
  x?: number
  y?: number
}

function newRoomId(): string {
  return `room-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
}

function announceRoomAdded(
  db: Db,
  bus: EventBus,
  userId: UserId,
  info: { id: string; type: RoomTypeDef | undefined; typeId: string },
): void {
  const { id, type, typeId } = info
  addGuildLog(db, userId, {
    kind: 'map',
    text: `${type?.name ?? 'Unlabeled room'} outline added — build its floors, walls${type ? '' : ', label'} and a door.`,
    data: { roomId: id, typeId },
  })
  bus.emit('guild.room.built', { userId, roomId: id, tier: 0 })
}

function addMapRoomTx(
  db: Db,
  bus: EventBus,
  userId: UserId,
  input: { typeId: string; x: number; y: number; w: number; h: number },
) {
  ensureGuild(db, userId)
  const map = guildMapState(db, userId)
  const problem = outlineProblem(map, input)
  if (problem) return { ok: false as const, error: problem }
  const id = newRoomId()
  map.rooms.push({ id, typeId: input.typeId, x: input.x, y: input.y, w: input.w, h: input.h })
  writeMap(db, userId, map)
  announceRoomAdded(db, bus, userId, {
    id,
    type: ROOM_TYPE_BY_ID.get(input.typeId),
    typeId: input.typeId,
  })
  return { ok: true as const, roomId: id }
}

export const addMapRoom = atomic(addMapRoomTx)

function furnitureOnCell(map: GuildMapState, x: number, y: number): boolean {
  return map.furniture.some((p) => placementCells(p).some((c) => c.x === x && c.y === y))
}

function buildFloorTx(db: Db, bus: EventBus, userId: UserId, x: number, y: number) {
  ensureGuild(db, userId)
  const map = guildMapState(db, userId)
  const room = roomAtCell(map, x, y)
  if (!room) return { ok: false as const, error: 'floor must be inside a room outline' }
  const key = floorKey(x, y)
  if (map.floors[key]) {
    if (furnitureOnCell(map, x, y)) return { ok: false as const, error: 'move furniture first' }
    delete map.floors[key]
    grantFixedItems(db, bus, userId, [{ item: 'plank', count: 1 }])
    writeMap(db, userId, map)
    return { ok: true as const, built: false }
  }
  if (getItemCount(db, userId, 'plank') < 1)
    return { ok: false as const, error: 'need 1 plank for the floor' }
  consumeItems(db, bus, userId, [{ item: 'plank', count: 1 }])
  map.floors[key] = ROOM_TYPE_BY_ID.get(room.typeId)?.color ?? '#c98a5e'
  writeMap(db, userId, map)
  return { ok: true as const, built: true }
}

export const buildMapFloor = atomic(buildFloorTx)

function edgeBelongs(map: GuildMapState, edge: MapEdgeRef): boolean {
  return map.rooms.some((room) => edgeOnRoom(room, edge))
}

interface EdgeCtx {
  db: Db
  bus: EventBus
  userId: UserId
}

function refundPlank(ctx: EdgeCtx): void {
  grantFixedItems(ctx.db, ctx.bus, ctx.userId, [{ item: 'plank', count: 1 }])
}

function removeEdge(ctx: EdgeCtx, map: GuildMapState, edge: MapEdgeRef) {
  if (!edgeBelongs(map, edge))
    return { ok: false as const, error: 'that edge is not part of a room' }
  const key = edgeKey(edge.orientation, edge.x, edge.y)
  if (!map.edges[key]) return { ok: true as const }
  delete map.edges[key]
  refundPlank(ctx)
  writeMap(ctx.db, ctx.userId, map)
  return { ok: true as const }
}

function addEdgeKind(ctx: EdgeCtx, map: GuildMapState, edge: MapEdgeRef, kind: MapEdgeKind) {
  if (!edgeBelongs(map, edge))
    return { ok: false as const, error: 'that edge is not part of a room' }
  const key = edgeKey(edge.orientation, edge.x, edge.y)
  if (map.edges[key] === kind) return { ok: true as const }
  if (!map.edges[key]) {
    if (getItemCount(ctx.db, ctx.userId, 'plank') < 1) {
      return { ok: false as const, error: 'need 1 plank' }
    }
    consumeItems(ctx.db, ctx.bus, ctx.userId, [{ item: 'plank', count: 1 }])
  }
  map.edges[key] = kind
  writeMap(ctx.db, ctx.userId, map)
  return { ok: true as const }
}

function buildEdgeTx(
  db: Db,
  bus: EventBus,
  userId: UserId,
  input: { orientation: 'h' | 'v'; x: number; y: number; kind: MapEdgeKind | 'erase' },
) {
  ensureGuild(db, userId)
  const map = guildMapState(db, userId)
  const edge: MapEdgeRef = { orientation: input.orientation, x: input.x, y: input.y }
  const ctx: EdgeCtx = { db, bus, userId }
  if (input.kind === 'erase') return removeEdge(ctx, map, edge)
  return addEdgeKind(ctx, map, edge, input.kind)
}

export const buildMapEdge = atomic(buildEdgeTx)

function startEdgeBuild(ctx: EdgeCtx, map: GuildMapState, key: string) {
  if (getItemCount(ctx.db, ctx.userId, 'plank') < 1) {
    return { ok: false as const, error: 'need 1 plank' }
  }
  consumeItems(ctx.db, ctx.bus, ctx.userId, [{ item: 'plank', count: 1 }])
  map.edges[key] = 'wall'
  writeMap(ctx.db, ctx.userId, map)
  return { ok: true as const, kind: 'wall' as const }
}

function nextEdgeKind(ctx: EdgeCtx, map: GuildMapState, edge: MapEdgeRef) {
  const key = edgeKey(edge.orientation, edge.x, edge.y)
  const current = map.edges[key]
  if (!current) return startEdgeBuild(ctx, map, key)
  if (current === 'wall') {
    map.edges[key] = 'door'
    writeMap(ctx.db, ctx.userId, map)
    return { ok: true as const, kind: 'door' as const }
  }
  delete map.edges[key]
  refundPlank(ctx)
  writeMap(ctx.db, ctx.userId, map)
  return { ok: true as const, kind: null }
}

function cycleEdgeTx(
  db: Db,
  bus: EventBus,
  userId: UserId,
  input: { orientation: 'h' | 'v'; x: number; y: number },
) {
  ensureGuild(db, userId)
  const map = guildMapState(db, userId)
  const edge: MapEdgeRef = { orientation: input.orientation, x: input.x, y: input.y }
  if (!edgeBelongs(map, edge))
    return { ok: false as const, error: 'that edge is not part of a room' }
  return nextEdgeKind({ db, bus, userId }, map, edge)
}

export const cycleMapEdge = atomic(cycleEdgeTx)

function newFurnitureId(): string {
  return `f-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
}

function furnitureCandidate(input: FurnitureInput, id: string): MapFurniturePlacement {
  return { id, ...input, roomId: '' }
}

function furnitureProblem(
  db: Db,
  userId: UserId,
  map: GuildMapState,
  itemId: string,
): string | undefined {
  const f = FURNITURE_BY_ID.get(itemId)
  if (!f) return 'unknown furniture'
  if ((furnitureCounts(map).get(itemId) ?? 0) >= getItemCount(db, userId, itemId)) {
    return `no spare ${f.name} — craft one first`
  }
  return undefined
}

function placeFurnitureTx(db: Db, userId: UserId, input: FurnitureInput) {
  ensureGuild(db, userId)
  const map = guildMapState(db, userId)
  const ownedProblem = furnitureProblem(db, userId, map, input.itemId)
  if (ownedProblem) return { ok: false as const, error: ownedProblem }
  const candidate = furnitureCandidate(input, newFurnitureId())
  const problem = furniturePlacementProblem(map, candidate)
  if (problem) return { ok: false as const, error: problem.error }
  map.furniture.push(candidate)
  writeMap(db, userId, map)
  return { ok: true as const, id: candidate.id }
}

export const placeMapFurniture = atomic(placeFurnitureTx)

function furniturePatch(
  current: MapFurniturePlacement,
  input: FurnitureUpdateInput,
): MapFurniturePlacement {
  return {
    ...current,
    rotation: input.rotation ?? current.rotation,
    flipped: input.flipped ?? current.flipped,
    swatch: input.swatch ?? current.swatch,
    x: input.x ?? current.x,
    y: input.y ?? current.y,
  }
}

function writeFurnitureUpdate(
  db: Db,
  userId: UserId,
  map: GuildMapState,
  index: number,
  candidate: MapFurniturePlacement,
) {
  map.furniture[index] = candidate
  writeMap(db, userId, map)
  return { ok: true as const }
}

function updateFurnitureTx(db: Db, userId: UserId, input: FurnitureUpdateInput) {
  ensureGuild(db, userId)
  const map = guildMapState(db, userId)
  const index = map.furniture.findIndex((p) => p.id === input.id)
  if (index < 0) return { ok: false as const, error: 'furniture not found' }
  const candidate = furniturePatch(map.furniture[index]!, input)
  const problem = furniturePlacementProblem(map, candidate)
  if (problem) return { ok: false as const, error: problem.error }
  return writeFurnitureUpdate(db, userId, map, index, candidate)
}

export const updateMapFurniture = atomic(updateFurnitureTx)

function removeFurnitureTx(db: Db, userId: UserId, id: string) {
  ensureGuild(db, userId)
  const map = guildMapState(db, userId)
  const next = map.furniture.filter((p) => p.id !== id)
  if (next.length === map.furniture.length)
    return { ok: false as const, error: 'furniture not found' }
  map.furniture = next
  writeMap(db, userId, map)
  return { ok: true as const }
}

export const removeMapFurniture = atomic(removeFurnitureTx)

function relabelRoomTx(db: Db, userId: UserId, input: { roomId: string; typeId: string }) {
  ensureGuild(db, userId)
  const map = guildMapState(db, userId)
  const room = map.rooms.find((r) => r.id === input.roomId)
  if (!room) return { ok: false as const, error: 'room not found' }
  const type = ROOM_TYPE_BY_ID.get(input.typeId)
  if (!type) return { ok: false as const, error: 'unknown room type' }
  if (map.rooms.some((r) => r.id !== room.id && r.typeId === input.typeId)) {
    return { ok: false as const, error: 'that room type already exists' }
  }
  room.typeId = input.typeId
  writeMap(db, userId, map)
  addGuildLog(db, userId, {
    kind: 'map',
    text: `Room labeled ${type.name}.`,
    data: { roomId: room.id, typeId: input.typeId },
  })
  return { ok: true as const }
}

export const relabelMapRoom = atomic(relabelRoomTx)

function removeRoomEdges(map: GuildMapState, room: MapRoom): number {
  const remaining = new Set<string>()
  for (const other of map.rooms) {
    if (other.id === room.id) continue
    for (const edge of roomPerimeter(other))
      remaining.add(edgeKey(edge.orientation, edge.x, edge.y))
  }
  let removed = 0
  for (const edge of roomPerimeter(room)) {
    const key = edgeKey(edge.orientation, edge.x, edge.y)
    if (remaining.has(key) || !map.edges[key]) continue
    delete map.edges[key]
    removed += 1
  }
  return removed
}

function stripRoomCells(map: GuildMapState, room: MapRoom): number {
  let floorsRemoved = 0
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      if (!map.floors[floorKey(x, y)]) continue
      delete map.floors[floorKey(x, y)]
      floorsRemoved += 1
    }
  }
  map.furniture = map.furniture.filter((p) => p.roomId !== room.id)
  return floorsRemoved
}

function deleteRoomTx(db: Db, bus: EventBus, userId: UserId, roomId: string) {
  ensureGuild(db, userId)
  const map = guildMapState(db, userId)
  const room = map.rooms.find((r) => r.id === roomId)
  if (!room) return { ok: false as const, error: 'room not found' }
  if (room.typeId === 'great_hall')
    return { ok: false as const, error: 'the main hall cannot be removed' }
  const edges = removeRoomEdges(map, room)
  const floors = stripRoomCells(map, room)
  map.rooms = map.rooms.filter((r) => r.id !== roomId)
  writeMap(db, userId, map)
  if (floors + edges > 0)
    grantFixedItems(db, bus, userId, [{ item: 'plank', count: floors + edges }])
  addGuildLog(db, userId, {
    kind: 'map',
    text: 'A room was removed from the map and its materials refunded.',
  })
  return { ok: true as const }
}

export const deleteMapRoom = atomic(deleteRoomTx)
