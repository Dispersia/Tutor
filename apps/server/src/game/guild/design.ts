import { FURNITURE_BY_ID, furnitureOf, ROOM_BY_ID, SWATCHES } from './rooms.data'
import type { ComfortBreakdown, FurnitureDef, Placement, RoomDef } from './types'

export interface LayoutCheck {
  ok: boolean
  error?: string
  placements: Placement[]
}

function footprint(furniture: FurnitureDef, rotation: number): { w: number; h: number } {
  const swapped = rotation === 90 || rotation === 270
  return swapped ? { w: furniture.h, h: furniture.w } : { w: furniture.w, h: furniture.h }
}

function placementCells(placement: Placement): { x: number; y: number }[] {
  const furniture = furnitureOf(placement.itemId)
  if (!furniture) return []
  const { w, h } = footprint(furniture, placement.rotation)
  const cells: { x: number; y: number }[] = []
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) cells.push({ x: placement.x + dx, y: placement.y + dy })
  }
  return cells
}

function validRotation(value: unknown): number {
  return value === 90 || value === 180 || value === 270 ? value : 0
}

function normalizeOne(raw: unknown): Placement | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.id !== 'string' || typeof r.itemId !== 'string') return null
  if (typeof r.x !== 'number' || typeof r.y !== 'number') return null
  if (!Number.isInteger(r.x) || !Number.isInteger(r.y)) return null
  const swatch =
    typeof r.swatch === 'string' && SWATCHES.includes(r.swatch) ? r.swatch : SWATCHES[0]!
  return {
    id: r.id.slice(0, 80),
    itemId: r.itemId,
    x: r.x,
    y: r.y,
    rotation: validRotation(r.rotation),
    flipped: r.flipped === true,
    swatch,
  }
}

function inBounds(room: RoomDef, furniture: FurnitureDef, placement: Placement): boolean {
  const { w, h } = footprint(furniture, placement.rotation)
  return (
    placement.x >= 0 &&
    placement.y >= 0 &&
    placement.x + w <= room.width &&
    placement.y + h <= room.height
  )
}

function cellsFree(furniture: FurnitureDef, placement: Placement, used: Set<string>): boolean {
  const cells = placementCells(placement)
  if (cells.some((cell) => used.has(`${cell.x},${cell.y}`))) return false
  for (const cell of cells) used.add(`${cell.x},${cell.y}`)
  return true
}

function checkRoomItem(
  room: RoomDef,
  placement: Placement,
  used: Set<string>,
  seenIds: Set<string>,
): string | undefined {
  if (!FURNITURE_BY_ID.has(placement.itemId)) return `unknown furniture ${placement.itemId}`
  if (seenIds.has(placement.id)) return 'duplicate placement id'
  seenIds.add(placement.id)
  const furniture = furnitureOf(placement.itemId)!
  if (!inBounds(room, furniture, placement)) return `${furniture.name} does not fit there`
  if (!cellsFree(furniture, placement, used)) return `${furniture.name} overlaps another piece`
  return undefined
}

export function validateRoomLayout(room: RoomDef, raw: unknown[]): LayoutCheck {
  if (raw.length > 120) return { ok: false, error: 'too many placements', placements: [] }
  const used = new Set<string>()
  const seenIds = new Set<string>()
  const placements: Placement[] = []
  for (const entry of raw) {
    const placement = normalizeOne(entry)
    if (!placement) return { ok: false, error: 'invalid placement', placements: [] }
    const error = checkRoomItem(room, placement, used, seenIds)
    if (error) return { ok: false, error, placements: [] }
    placements.push(placement)
  }
  return { ok: true, placements }
}

export function countPlacements(placements: Placement[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const p of placements) counts.set(p.itemId, (counts.get(p.itemId) ?? 0) + 1)
  return counts
}

function mergeCounts(into: Map<string, number>, from: Map<string, number>): void {
  for (const [id, n] of from) into.set(id, (into.get(id) ?? 0) + n)
}

export function ownedShortage(
  used: Map<string, number>,
  owned: Map<string, number>,
): string | undefined {
  for (const [itemId, count] of used) {
    if (count <= (owned.get(itemId) ?? 0)) continue
    const name = FURNITURE_BY_ID.get(itemId)?.name ?? itemId
    return `you only own ${owned.get(itemId) ?? 0} × ${name}`
  }
  return undefined
}

export interface RoomLayoutInput {
  room: RoomDef
  placements: Placement[]
}

function roomComfort(entry: RoomLayoutInput) {
  let base = 0
  const themes = new Map<string, number>()
  for (const p of entry.placements) {
    const f = furnitureOf(p.itemId)
    if (!f) continue
    base += f.comfort
    themes.set(f.theme, (themes.get(f.theme) ?? 0) + 1)
  }
  const groups: ComfortBreakdown['themes'] = []
  let themeBonus = 0
  for (const [theme, count] of themes) {
    if (count < 2) continue
    const bonus = count * (theme === entry.room.theme ? 3 : 2)
    themeBonus += bonus
    groups.push({ theme, count, bonus })
  }
  return { base, themeBonus, groups, itemCount: entry.placements.length }
}

export function comfortBreakdown(rooms: RoomLayoutInput[]): ComfortBreakdown {
  let base = 0
  let themeBonus = 0
  let itemCount = 0
  const themes: ComfortBreakdown['themes'] = []
  for (const room of rooms) {
    const part = roomComfort(room)
    base += part.base
    themeBonus += part.themeBonus
    itemCount += part.itemCount
    themes.push(...part.groups)
  }
  return { total: base + themeBonus, base, themeBonus, itemCount, themes }
}

export function roomById(id: string): RoomDef | undefined {
  return ROOM_BY_ID.get(id)
}

export function totalPlacedCount(rooms: RoomLayoutInput[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const room of rooms) mergeCounts(counts, countPlacements(room.placements))
  return counts
}
