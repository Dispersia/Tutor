import { FURNITURE_BY_ID, ROOM_TYPE_BY_ID, furnitureOf } from './rooms.data'
import type {
  ComfortBreakdown,
  FurnitureDef,
  GuildMapState,
  MapEdgeKind,
  MapEdgeRef,
  MapFurniturePlacement,
  MapRoom,
  MapRoomStatus,
} from './types'

const MAP_WIDTH = 12
const MAP_HEIGHT = 10
const START_ROOM_X = 4
const START_ROOM_Y = 3
const START_ROOM_SIZE = 3
const START_ROOM_ID = 'room-main'

export function floorKey(x: number, y: number): string {
  return `${x},${y}`
}

export function edgeKey(o: 'h' | 'v', x: number, y: number): string {
  return `${o}:${x}:${y}`
}

function cellInRoom(room: MapRoom, x: number, y: number): boolean {
  return x >= room.x && y >= room.y && x < room.x + room.w && y < room.y + room.h
}

export function roomAtCell(map: GuildMapState, x: number, y: number): MapRoom | undefined {
  return map.rooms.find((room) => cellInRoom(room, x, y))
}

function roomPerimeter(room: MapRoom): MapEdgeRef[] {
  const edges: MapEdgeRef[] = []
  for (let x = room.x; x < room.x + room.w; x++) {
    edges.push({ orientation: 'h', x, y: room.y })
    edges.push({ orientation: 'h', x, y: room.y + room.h })
  }
  for (let y = room.y; y < room.y + room.h; y++) {
    edges.push({ orientation: 'v', x: room.x, y })
    edges.push({ orientation: 'v', x: room.x + room.w, y })
  }
  return edges
}

function edgeCells(edge: MapEdgeRef): { x: number; y: number }[] {
  if (edge.orientation === 'h') {
    return [
      { x: edge.x, y: edge.y - 1 },
      { x: edge.x, y: edge.y },
    ]
  }
  return [
    { x: edge.x - 1, y: edge.y },
    { x: edge.x, y: edge.y },
  ]
}

export function edgeOnRoom(room: MapRoom, edge: MapEdgeRef): boolean {
  return roomPerimeter(room).some(
    (e) => e.orientation === edge.orientation && e.x === edge.x && e.y === edge.y,
  )
}

function defaultFloors(room: MapRoom): Record<string, string> {
  const floors: Record<string, string> = {}
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) floors[floorKey(x, y)] = '#d9b95c'
  }
  return floors
}

function defaultEdges(room: MapRoom): Record<string, MapEdgeKind> {
  const edges: Record<string, MapEdgeKind> = {}
  for (const edge of roomPerimeter(room)) edges[edgeKey(edge.orientation, edge.x, edge.y)] = 'wall'
  edges[edgeKey('h', START_ROOM_X + 1, START_ROOM_Y + START_ROOM_SIZE)] = 'door'
  return edges
}

function defaultDesk(room: MapRoom): MapFurniturePlacement {
  return {
    id: 'furn-reception-desk',
    itemId: 'reception_desk',
    roomId: room.id,
    x: START_ROOM_X + 1,
    y: START_ROOM_Y + 1,
    rotation: 0,
    flipped: false,
    swatch: '#c98a5e',
  }
}

export function defaultGuildMap(): GuildMapState {
  const room: MapRoom = {
    id: START_ROOM_ID,
    typeId: 'great_hall',
    x: START_ROOM_X,
    y: START_ROOM_Y,
    w: START_ROOM_SIZE,
    h: START_ROOM_SIZE,
  }
  return {
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    floors: defaultFloors(room),
    edges: defaultEdges(room),
    rooms: [room],
    furniture: [defaultDesk(room)],
  }
}

function roomFloorStats(map: GuildMapState, room: MapRoom): { total: number; placed: number } {
  const total = room.w * room.h
  let placed = 0
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      if (map.floors[floorKey(x, y)]) placed += 1
    }
  }
  return { total, placed }
}

function roomEdgeStats(map: GuildMapState, room: MapRoom): { total: number; placed: number } {
  const edges = roomPerimeter(room)
  let placed = 0
  for (const edge of edges) if (map.edges[edgeKey(edge.orientation, edge.x, edge.y)]) placed += 1
  return { total: edges.length, placed }
}

function roomComplete(map: GuildMapState, room: MapRoom): boolean {
  const floors = roomFloorStats(map, room)
  const edges = roomEdgeStats(map, room)
  return floors.placed === floors.total && edges.placed === edges.total
}

function roomHasDoorToActive(map: GuildMapState, room: MapRoom, active: Set<string>): boolean {
  for (const edge of roomPerimeter(room)) {
    if (map.edges[edgeKey(edge.orientation, edge.x, edge.y)] !== 'door') continue
    for (const cell of edgeCells(edge)) {
      if (!cellInRoom(room, cell.x, cell.y) && activeRoomAtCell(map, cell, active)) return true
    }
  }
  return false
}

function activeRoomAtCell(map: GuildMapState, cell: { x: number; y: number }, active: Set<string>) {
  return map.rooms.some((r) => active.has(r.id) && cellInRoom(r, cell.x, cell.y))
}

export function activeRoomIds(map: GuildMapState): Set<string> {
  const active = new Set<string>()
  for (const room of map.rooms) if (room.typeId === 'great_hall') active.add(room.id)
  let changed = true
  while (changed) {
    changed = false
    for (const room of map.rooms) {
      if (active.has(room.id) || !roomComplete(map, room)) continue
      if (!roomHasDoorToActive(map, room, active)) continue
      active.add(room.id)
      changed = true
    }
  }
  return active
}

export function mapRoomStatuses(map: GuildMapState): MapRoomStatus[] {
  const active = activeRoomIds(map)
  return map.rooms.map((room) => {
    const floors = roomFloorStats(map, room)
    const edges = roomEdgeStats(map, room)
    const complete = floors.placed === floors.total && edges.placed === edges.total
    return {
      ...room,
      active: active.has(room.id),
      complete,
      floors,
      edges,
      doorLinked: roomHasDoorToActive(map, room, active),
    }
  })
}

export function activeRoomOfType(map: GuildMapState, typeId: string): MapRoom | undefined {
  const active = activeRoomIds(map)
  return map.rooms.find((r) => r.typeId === typeId && active.has(r.id))
}

export interface OutlineInput {
  typeId: string
  x: number
  y: number
  w: number
  h: number
}

function outlineSizeProblem(input: OutlineInput): string | undefined {
  if (input.w < 2 || input.h < 2 || input.w > 6 || input.h > 6) return 'room size must be 2–6'
  return undefined
}

function outlineBoundsProblem(map: GuildMapState, input: OutlineInput): string | undefined {
  if (input.x < 0 || input.y < 0) return 'room does not fit on the map'
  if (input.x + input.w > map.width || input.y + input.h > map.height) {
    return 'room does not fit on the map'
  }
  return undefined
}

function outlineOverlapProblem(map: GuildMapState, input: OutlineInput): string | undefined {
  for (const room of map.rooms) {
    for (let y = input.y; y < input.y + input.h; y++) {
      for (let x = input.x; x < input.x + input.w; x++) {
        if (cellInRoom(room, x, y)) return 'rooms cannot overlap'
      }
    }
  }
  return undefined
}

export function outlineProblem(map: GuildMapState, input: OutlineInput): string | undefined {
  if (!ROOM_TYPE_BY_ID.has(input.typeId)) return 'unknown room type'
  if (map.rooms.some((r) => r.typeId === input.typeId)) return 'that room type already exists'
  return (
    outlineSizeProblem(input) ??
    outlineBoundsProblem(map, input) ??
    outlineOverlapProblem(map, input)
  )
}

function footprint(furniture: FurnitureDef, rotation: number): { w: number; h: number } {
  const swapped = rotation === 90 || rotation === 270
  return swapped ? { w: furniture.h, h: furniture.w } : { w: furniture.w, h: furniture.h }
}

function placementCells(placement: MapFurniturePlacement): { x: number; y: number }[] {
  const furniture = furnitureOf(placement.itemId)
  if (!furniture) return []
  const { w, h } = footprint(furniture, placement.rotation)
  const cells: { x: number; y: number }[] = []
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) cells.push({ x: placement.x + dx, y: placement.y + dy })
  }
  return cells
}

function overlapsOtherFurniture(map: GuildMapState, candidate: MapFurniturePlacement): boolean {
  const used = new Set<string>()
  for (const p of map.furniture) {
    if (p.id === candidate.id) continue
    for (const c of placementCells(p)) used.add(floorKey(c.x, c.y))
  }
  return placementCells(candidate).some((c) => used.has(floorKey(c.x, c.y)))
}

export interface PlacementProblem {
  error: string
}

function placementCellsProblem(map: GuildMapState, candidate: MapFurniturePlacement) {
  const cells = placementCells(candidate)
  if (!cells.length) return { error: 'unknown furniture' }
  const rooms = new Set<string>()
  for (const cell of cells) {
    if (cell.x < 0 || cell.y < 0 || cell.x >= map.width || cell.y >= map.height) {
      return { error: 'furniture does not fit on the map' }
    }
    if (!map.floors[floorKey(cell.x, cell.y)]) return { error: 'build flooring there first' }
    const room = roomAtCell(map, cell.x, cell.y)
    if (!room) return { error: 'furniture must be in a room' }
    rooms.add(room.id)
  }
  if (rooms.size > 1) return { error: 'furniture cannot span two rooms' }
  return { roomId: [...rooms][0]! }
}

export function furniturePlacementProblem(
  map: GuildMapState,
  candidate: MapFurniturePlacement,
): PlacementProblem | undefined {
  if (!FURNITURE_BY_ID.has(candidate.itemId)) return { error: 'unknown furniture' }
  const placed = placementCellsProblem(map, candidate)
  if ('error' in placed) return { error: placed.error! }
  if (overlapsOtherFurniture(map, candidate)) return { error: 'furniture overlaps another piece' }
  candidate.roomId = placed.roomId
  return undefined
}

export function furnitureCounts(map: GuildMapState): Map<string, number> {
  const counts = new Map<string, number>()
  for (const p of map.furniture) counts.set(p.itemId, (counts.get(p.itemId) ?? 0) + 1)
  return counts
}

function comfortThemeBonus(
  map: GuildMapState,
  byRoom: Map<string, Map<string, number>>,
): { bonus: number; themes: ComfortBreakdown['themes'] } {
  const themes: ComfortBreakdown['themes'] = []
  let bonus = 0
  for (const [roomId, groups] of byRoom) {
    const room = map.rooms.find((r) => r.id === roomId)
    const roomTheme = room ? ROOM_TYPE_BY_ID.get(room.typeId)?.theme : undefined
    for (const [theme, count] of groups) {
      if (count < 2) continue
      const amount = count * (theme === roomTheme ? 3 : 2)
      bonus += amount
      themes.push({ theme, count, bonus: amount })
    }
  }
  return { bonus, themes }
}

export function comfortBreakdown(map: GuildMapState): ComfortBreakdown {
  let base = 0
  const byRoom = new Map<string, Map<string, number>>()
  for (const p of map.furniture) {
    const f = furnitureOf(p.itemId)
    if (!f) continue
    base += f.comfort
    const themes = byRoom.get(p.roomId) ?? new Map<string, number>()
    themes.set(f.theme, (themes.get(f.theme) ?? 0) + 1)
    byRoom.set(p.roomId, themes)
  }
  const themed = comfortThemeBonus(map, byRoom)
  return {
    total: base + themed.bonus,
    base,
    themeBonus: themed.bonus,
    itemCount: map.furniture.length,
    themes: themed.themes,
  }
}
