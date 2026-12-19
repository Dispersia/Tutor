import type { GuildView } from './guild'

export interface MapEdgeRef {
  orientation: 'h' | 'v'
  x: number
  y: number
}

export type MapSelection =
  | { kind: 'empty'; x: number; y: number }
  | { kind: 'cell'; x: number; y: number; roomId: string }
  | { kind: 'edge'; orientation: 'h' | 'v'; x: number; y: number }
  | { kind: 'room'; roomId: string }
  | { kind: 'furniture'; id: string }

type RoomView = GuildView['map']['rooms'][number]

function roomMissing(room: RoomView): string[] {
  const missing: string[] = []
  if (!room.typeId) missing.push('name')
  if (room.floors.placed < room.floors.total) {
    const n = room.floors.total - room.floors.placed
    missing.push(`${n} floor${n === 1 ? '' : 's'}`)
  }
  if (room.edges.placed < room.edges.total) {
    const n = room.edges.total - room.edges.placed
    missing.push(`${n} wall${n === 1 ? '' : 's'}/door`)
  }
  if (!room.doorLinked) missing.push('door link')
  return missing
}

export function roomMissingText(room: RoomView): string {
  const missing = roomMissing(room)
  return missing.length ? `Missing: ${missing.join(' · ')}` : ''
}

export function edgeKey(edge: MapEdgeRef): string {
  return `${edge.orientation}:${edge.x}:${edge.y}`
}

function edgeTouchesRoom(edge: MapEdgeRef, room: RoomView): boolean {
  if (edge.orientation === 'h') {
    return (
      edge.x >= room.x &&
      edge.x < room.x + room.w &&
      (edge.y === room.y || edge.y === room.y + room.h)
    )
  }
  return (
    edge.y >= room.y &&
    edge.y < room.y + room.h &&
    (edge.x === room.x || edge.x === room.x + room.w)
  )
}

const MIN_CELL = 18
const MAX_CELL = 72

export function clampCell(value: number): number {
  return Math.min(MAX_CELL, Math.max(MIN_CELL, value))
}

export function roomBounds(rooms: RoomView[]) {
  const minX = Math.min(...rooms.map((r) => r.x))
  const minY = Math.min(...rooms.map((r) => r.y))
  const maxX = Math.max(...rooms.map((r) => r.x + r.w))
  const maxY = Math.max(...rooms.map((r) => r.y + r.h))
  return { minX, minY, maxX, maxY }
}

export function roomAtCell(rooms: RoomView[], x: number, y: number): RoomView | undefined {
  return rooms.find((r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h)
}

export function footprintOf(
  furniture: Map<string, { w: number; h: number }>,
  itemId: string,
  rotation: number,
): { w: number; h: number } {
  const f = furniture.get(itemId)
  if (!f) return { w: 1, h: 1 }
  return rotation === 90 || rotation === 270 ? { w: f.h, h: f.w } : { w: f.w, h: f.h }
}

export function cellStyle(room: RoomView, floor: string | undefined, cell: number): string {
  const base = floor
    ? `background: color-mix(in oklab, ${floor} 38%, var(--color-ink-900));`
    : `background: color-mix(in oklab, ${room.color} 7%, transparent);`
  const dim = room.active ? '' : 'filter:grayscale(1);opacity:0.45;'
  return base + dim + `width:${cell}px;height:${cell}px;`
}

export function pieceStyle(
  p: GuildView['map']['furniture'][number],
  cell: number,
  furniture: Map<string, { w: number; h: number }>,
): string {
  const fp = footprintOf(furniture, p.itemId, p.rotation)
  return `left:${p.x * cell}px;top:${p.y * cell}px;width:${fp.w * cell}px;height:${fp.h * cell}px;`
}

export function edgeBoxStyle(edge: MapEdgeRef, cell: number): string {
  if (edge.orientation === 'h') {
    return `left:${edge.x * cell}px;top:${edge.y * cell}px;width:${cell}px;height:16px;transform:translateY(-50%);`
  }
  return `left:${edge.x * cell}px;top:${edge.y * cell}px;width:16px;height:${cell}px;transform:translateX(-50%);`
}

export function edgeLineStyle(edge: MapEdgeRef, kind: 'wall' | 'door' | undefined): string {
  const base =
    edge.orientation === 'h'
      ? 'left:0;right:0;top:50%;height:5px;transform:translateY(-50%);'
      : 'top:0;bottom:0;left:50%;width:5px;transform:translateX(-50%);'
  if (kind === 'wall') return base + 'background:var(--color-ink-500);'
  if (kind === 'door') return base + 'background:var(--color-brass-400);'
  return base + 'border:2px dashed color-mix(in oklab, var(--color-ember-400) 45%, transparent);'
}

export function roomOutlineStyle(room: RoomView, cell: number, selected: boolean): string {
  const border = selected
    ? 'var(--color-seal-400)'
    : room.active
      ? `color-mix(in oklab, ${room.color} 45%, var(--color-ink-700))`
      : 'var(--color-ink-700)'
  return `left:${room.x * cell}px;top:${room.y * cell}px;width:${room.w * cell}px;height:${room.h * cell}px;border-color:${border};`
}

export function edgeIsActive(rooms: RoomView[], edge: MapEdgeRef): boolean {
  return rooms.some((room) => room.active && edgeTouchesRoom(edge, room))
}
