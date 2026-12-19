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
  roomAtCell,
  roomPerimeter,
  type GuildMapState,
  type MapEdgeKind,
  type MapEdgeRef,
  type MapFurniturePlacement,
  type MapRoom,
  type RoomTypeDef,
} from '../game/guild'
import { consumeItems } from './items'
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
  info: { id: string; type: RoomTypeDef; typeId: string },
): void {
  const { id, type, typeId } = info
  addGuildLog(db, userId, {
    kind: 'map',
    text: `${type.name} outline added — build its floors, walls and a door to make it active.`,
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
    type: ROOM_TYPE_BY_ID.get(input.typeId)!,
    typeId: input.typeId,
  })
  return { ok: true as const, roomId: id }
}

export const addMapRoom = atomic(addMapRoomTx)

function buildFloorTx(db: Db, bus: EventBus, userId: UserId, x: number, y: number) {
  ensureGuild(db, userId)
  const map = guildMapState(db, userId)
  const room = roomAtCell(map, x, y)
  if (!room) return { ok: false as const, error: 'floor must be inside a room outline' }
  const key = floorKey(x, y)
  if (map.floors[key]) return { ok: true as const }
  if (getItemCount(db, userId, 'plank') < 1)
    return { ok: false as const, error: 'need 1 plank for the floor' }
  consumeItems(db, bus, userId, [{ item: 'plank', count: 1 }])
  map.floors[key] = ROOM_TYPE_BY_ID.get(room.typeId)?.color ?? '#c98a5e'
  writeMap(db, userId, map)
  return { ok: true as const }
}

export const buildMapFloor = atomic(buildFloorTx)

function edgeBelongs(map: GuildMapState, edge: MapEdgeRef): boolean {
  return map.rooms.some((room) => edgeOnRoom(room, edge))
}

function removeEdge(db: Db, userId: UserId, map: GuildMapState, key: string, edge: MapEdgeRef) {
  if (!edgeBelongs(map, edge))
    return { ok: false as const, error: 'that edge is not part of a room' }
  delete map.edges[key]
  writeMap(db, userId, map)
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
  const key = edgeKey(input.orientation, input.x, input.y)
  if (input.kind === 'erase') return removeEdge(db, userId, map, key, edge)
  if (!edgeBelongs(map, edge))
    return { ok: false as const, error: 'that edge is not part of a room' }
  if (map.edges[key] === input.kind) return { ok: true as const }
  if (getItemCount(db, userId, 'plank') < 1) return { ok: false as const, error: 'need 1 plank' }
  consumeItems(db, bus, userId, [{ item: 'plank', count: 1 }])
  map.edges[key] = input.kind
  writeMap(db, userId, map)
  return { ok: true as const }
}

export const buildMapEdge = atomic(buildEdgeTx)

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

function removeRoomEdges(map: GuildMapState, room: MapRoom): void {
  const remaining = new Set<string>()
  for (const other of map.rooms) {
    for (const edge of roomPerimeter(other))
      remaining.add(edgeKey(edge.orientation, edge.x, edge.y))
  }
  for (const edge of roomPerimeter(room)) {
    const key = edgeKey(edge.orientation, edge.x, edge.y)
    if (!remaining.has(key)) delete map.edges[key]
  }
}

function stripRoomCells(map: GuildMapState, room: MapRoom): void {
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) delete map.floors[floorKey(x, y)]
  }
  map.furniture = map.furniture.filter((p) => p.roomId !== room.id)
}

function deleteRoomTx(db: Db, userId: UserId, roomId: string) {
  ensureGuild(db, userId)
  const map = guildMapState(db, userId)
  const room = map.rooms.find((r) => r.id === roomId)
  if (!room) return { ok: false as const, error: 'room not found' }
  if (room.typeId === 'great_hall')
    return { ok: false as const, error: 'the main hall cannot be removed' }
  removeRoomEdges(map, room)
  stripRoomCells(map, room)
  map.rooms = map.rooms.filter((r) => r.id !== roomId)
  writeMap(db, userId, map)
  addGuildLog(db, userId, { kind: 'map', text: 'A room was removed from the map.' })
  return { ok: true as const }
}

export const deleteMapRoom = atomic(deleteRoomTx)
