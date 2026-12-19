import type { UserId } from '../ids'
import {
  addGuildState,
  addItems,
  getGuildMap,
  getGuildState,
  getItemCount,
  listUnseenGuildLog,
  markGuildLogSeen,
  saveGuildMap,
  setGuildDigestSeen,
  setGuildFlags,
  setGuildFame,
} from '../db/repo'
import type { Db } from '../db/client'
import { atomic } from '../db/repo/helpers'
import type { EventBus } from '../events'
import {
  BOSSES,
  FURNITURE,
  ROOM_TYPES,
  ROOM_TYPE_BY_ID,
  SWATCHES,
  activeRoomIds,
  activeRoomOfType,
  comfortBreakdown,
  defaultGuildMap,
  furnitureCounts,
  mapRoomStatuses,
  type ComfortBreakdown,
  type GuildMapState,
  type MapEdgeKind,
  type RoomTypeDef,
} from '../game/guild'
import { ITEM_BY_ID } from '../game/skills'

export interface GuildFlags {
  bossKills?: Record<string, number>
  [key: string]: unknown
}

export function parseFlags(json: string | null | undefined): GuildFlags {
  if (!json) return {}
  try {
    const parsed = JSON.parse(json) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as GuildFlags) : {}
  } catch {
    return {}
  }
}

export function saveFlags(db: Db, userId: UserId, flags: GuildFlags): void {
  setGuildFlags(db, userId, JSON.stringify(flags))
}

export function ensureGuild(db: Db, userId: UserId): void {
  addGuildState(db, userId)
  if (getGuildMap(db, userId)) return
  saveGuildMap(db, userId, JSON.stringify(defaultGuildMap()))
  addItems(db, userId, 'reception_desk', 1)
}

function parseMap(json: string | undefined): GuildMapState {
  if (!json) return defaultGuildMap()
  try {
    const parsed = JSON.parse(json) as Partial<GuildMapState>
    if (!parsed || !Array.isArray(parsed.rooms) || !parsed.floors || !parsed.edges) {
      return defaultGuildMap()
    }
    return {
      width: parsed.width ?? defaultGuildMap().width,
      height: parsed.height ?? defaultGuildMap().height,
      floors: parsed.floors,
      edges: parsed.edges as Record<string, MapEdgeKind>,
      rooms: parsed.rooms,
      furniture: Array.isArray(parsed.furniture) ? parsed.furniture : [],
    }
  } catch {
    return defaultGuildMap()
  }
}

export function guildMapState(db: Db, userId: UserId): GuildMapState {
  ensureGuild(db, userId)
  return parseMap(getGuildMap(db, userId)?.mapJson)
}

export function effectiveFame(earned: number, comfort: ComfortBreakdown): number {
  return Math.max(0, earned + Math.floor(comfort.total / 5))
}

export function mapComfort(db: Db, userId: UserId): ComfortBreakdown {
  return comfortBreakdown(guildMapState(db, userId))
}

function roomTier(db: Db, userId: UserId, typeId: string): number {
  return activeRoomOfType(guildMapState(db, userId), typeId) ? 1 : 0
}

export function roomBuilt(db: Db, userId: UserId, typeId: string): boolean {
  return roomTier(db, userId, typeId) > 0
}

function roomTypeView(type: RoomTypeDef) {
  return type
}

function roomView(room: ReturnType<typeof mapRoomStatuses>[number], type: RoomTypeDef | undefined) {
  return {
    id: room.id,
    typeId: room.typeId,
    name: type?.name ?? room.typeId,
    icon: type?.icon ?? '🏠',
    job: type?.job ?? '',
    color: type?.color ?? '#d9b95c',
    x: room.x,
    y: room.y,
    w: room.w,
    h: room.h,
    active: room.active,
    complete: room.complete,
    floors: room.floors,
    edges: room.edges,
    doorLinked: room.doorLinked,
  }
}

function mapView(map: GuildMapState) {
  const statuses = mapRoomStatuses(map)
  return {
    width: map.width,
    height: map.height,
    floors: map.floors,
    edges: map.edges,
    furniture: map.furniture,
    furnitureCounts: Object.fromEntries(furnitureCounts(map)),
    rooms: statuses.map((room) => roomView(room, ROOM_TYPE_BY_ID.get(room.typeId))),
  }
}

function hallScore(map: GuildMapState, comfort: ComfortBreakdown): number {
  const activeRooms = activeRoomIds(map).size
  return comfort.total + activeRooms * 5
}

function fameView(state: { fame: number }, comfort: ComfortBreakdown) {
  return {
    earned: state.fame,
    comfortBonus: Math.floor(comfort.total / 5),
    total: effectiveFame(state.fame, comfort),
  }
}

function trophiesView(flags: GuildFlags) {
  const owned = Array.isArray(flags.trophies) ? (flags.trophies as string[]) : []
  return BOSSES.filter((b) => owned.includes(b.trophy)).map((b) => {
    const item = ITEM_BY_ID.get(b.trophy)
    return { item: b.trophy, name: item?.name ?? b.trophy, icon: item?.icon ?? '🏆', bossId: b.id }
  })
}

function furnitureInventory(db: Db, userId: UserId): Record<string, number> {
  return Object.fromEntries(FURNITURE.map((f) => [f.itemId, getItemCount(db, userId, f.itemId)]))
}

function hallResources(
  db: Db,
  userId: UserId,
  state: { fame: number; flagsJson: string },
  map: GuildMapState,
  comfort: ComfortBreakdown,
) {
  return {
    fame: fameView(state, comfort),
    comfort,
    hallScore: hallScore(map, comfort),
    flags: parseFlags(state.flagsJson),
    planks: getItemCount(db, userId, 'plank'),
    inventory: furnitureInventory(db, userId),
    map: mapView(map),
  }
}

function hallExtras(db: Db, userId: UserId, flags: GuildFlags) {
  const trophyHall = roomBuilt(db, userId, 'trophy_hall')
  return {
    catalog: { roomTypes: ROOM_TYPES.map(roomTypeView), furniture: FURNITURE, swatches: SWATCHES },
    digest: digestView(db, userId),
    trophies: trophyHall ? trophiesView(flags) : [],
  }
}

function hallPayload(db: Db, userId: UserId) {
  const state = getGuildState(db, userId)!
  const map = guildMapState(db, userId)
  const comfort = comfortBreakdown(map)
  const flags = parseFlags(state.flagsJson)
  return {
    state,
    map,
    comfort,
    payload: {
      ...hallResources(db, userId, state, map, comfort),
      ...hallExtras(db, userId, flags),
    },
  }
}

export function hallView(db: Db, userId: UserId, now = Date.now()) {
  ensureGuild(db, userId)
  return { now, ...hallPayload(db, userId).payload }
}

function suggestion(db: Db, userId: UserId, map: GuildMapState): string {
  const active = activeRoomIds(map)
  const inactive = map.rooms.find((r) => !active.has(r.id))
  if (inactive) {
    const type = ROOM_TYPE_BY_ID.get(inactive.typeId)
    return `Finish the ${type?.name ?? 'unfinished'} room: floors, walls and a door to an active room.`
  }
  if (map.rooms.length < 2) return 'Add a room outline to start expanding the guild map.'
  return 'Check the Quest Board or challenge a boss.'
}

function parseData(json: string): unknown {
  try {
    return JSON.parse(json)
  } catch {
    return {}
  }
}

function digestView(db: Db, userId: UserId) {
  ensureGuild(db, userId)
  const entries = listUnseenGuildLog(db, userId).map((row) => ({
    id: row.id,
    kind: row.kind,
    text: row.text,
    data: parseData(row.dataJson),
    createdAt: row.createdAt,
  }))
  return { entries, suggestion: suggestion(db, userId, guildMapState(db, userId)) }
}

function markDigestSeenTx(db: Db, userId: UserId, now: number): void {
  markGuildLogSeen(db, userId, now)
  setGuildDigestSeen(db, userId, now)
}

export const markDigestSeen = atomic(markDigestSeenTx)

export function addFame(db: Db, bus: EventBus, userId: UserId, delta: number): void {
  if (delta === 0) return
  ensureGuild(db, userId)
  const state = getGuildState(db, userId)!
  const next = Math.max(0, state.fame + Math.round(delta))
  setGuildFame(db, userId, next)
  bus.emit('fame.changed', { userId, fame: next, delta: next - state.fame })
}
