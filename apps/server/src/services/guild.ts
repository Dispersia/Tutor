import type { UserId } from '../ids'
import {
  addGuildLog,
  addGuildRoom,
  addGuildState,
  getGuildState,
  getItemCount,
  listGuildRooms,
  listUnseenGuildLog,
  markGuildLogSeen,
  setGuildDigestSeen,
  setGuildFlags,
  setGuildFame,
  setGuildRoomBuilt,
  setGuildRoomLayout,
  setGuildRoomTier,
} from '../db/repo'
import type { Db } from '../db/client'
import { atomic } from '../db/repo/helpers'
import type { EventBus } from '../events'
import {
  BOSSES,
  ROOMS,
  ROOM_BY_ID,
  SWATCHES,
  FURNITURE,
  comfortBreakdown,
  countPlacements,
  ownedShortage,
  roomById,
  totalPlacedCount,
  validateRoomLayout,
  type Placement,
  type RoomLayoutInput,
} from '../game/guild'
import type { ComfortBreakdown, RoomDef as RoomDefType } from '../game/guild'
import { ITEM_BY_ID } from '../game/skills'
import { consumeItems } from './items'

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
  for (const room of ROOMS) addGuildRoom(db, userId, room.id, { built: room.startBuilt })
}

function parseLayout(json: string): Placement[] {
  try {
    const parsed = JSON.parse(json) as unknown
    return Array.isArray(parsed) ? (parsed as Placement[]) : []
  } catch {
    return []
  }
}

export interface RoomState {
  def: RoomDefType
  built: boolean
  tier: number
  placements: Placement[]
  comfort: ComfortBreakdown
}

function roomState(
  row: ReturnType<typeof listGuildRooms>[number] | undefined,
  def: RoomDefType,
): RoomState {
  const built = row ? row.built === 1 : def.startBuilt
  const placements = built ? parseLayout(row?.layoutJson ?? '[]') : []
  return {
    def,
    built,
    tier: row?.tier ?? 1,
    placements,
    comfort: comfortBreakdown([{ room: def, placements }]),
  }
}

export function guildRoomStates(db: Db, userId: UserId): RoomState[] {
  const rows = new Map(listGuildRooms(db, userId).map((r) => [r.roomId, r]))
  return ROOMS.map((def) => roomState(rows.get(def.id), def))
}

export function effectiveFame(earned: number, comfort: ComfortBreakdown): number {
  return Math.max(0, earned + Math.floor(comfort.total / 5))
}

export function roomTier(db: Db, userId: UserId, roomId: string): number {
  const room = guildRoomStates(db, userId).find((r) => r.def.id === roomId)
  return room?.built ? room.tier : 0
}

export function roomBuilt(db: Db, userId: UserId, roomId: string): boolean {
  return roomTier(db, userId, roomId) > 0
}

export function totalComfort(rooms: RoomState[]): ComfortBreakdown {
  return comfortBreakdown(
    rooms.filter((r) => r.built).map((r) => ({ room: r.def, placements: r.placements })),
  )
}

function roomView(r: RoomState) {
  return {
    id: r.def.id,
    name: r.def.name,
    icon: r.def.icon,
    description: r.def.description,
    width: r.def.width,
    height: r.def.height,
    theme: r.def.theme,
    built: r.built,
    tier: r.tier,
    maxTier: r.def.maxTier,
    requiresHallTier: r.def.requiresHallTier ?? 1,
    shellItem: r.def.shellItem,
    tierUpShell: r.def.tierUpShell,
    placements: r.placements,
    comfort: r.comfort,
  }
}

function shellStock(db: Db, userId: UserId): Record<string, number> {
  const ids = ROOMS.flatMap((r) => [r.shellItem, r.tierUpShell]).filter((x): x is string =>
    Boolean(x),
  )
  return Object.fromEntries(ids.map((id) => [id, getItemCount(db, userId, id)]))
}

function furnitureStock(db: Db, userId: UserId): Record<string, number> {
  return Object.fromEntries(FURNITURE.map((f) => [f.itemId, getItemCount(db, userId, f.itemId)]))
}

function hallScore(rooms: RoomState[], comfort: ComfortBreakdown): number {
  const built = rooms.filter((r) => r.built)
  return comfort.total + built.length * 5 + built.reduce((n, r) => n + r.tier * 5, 0)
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

export function hallView(db: Db, userId: UserId, now = Date.now()) {
  ensureGuild(db, userId)
  const state = getGuildState(db, userId)!
  const rooms = guildRoomStates(db, userId)
  const comfort = totalComfort(rooms)
  return {
    now,
    fame: fameView(state, comfort),
    comfort,
    hallScore: hallScore(rooms, comfort),
    flags: parseFlags(state.flagsJson),
    shellStock: shellStock(db, userId),
    inventory: furnitureStock(db, userId),
    rooms: rooms.map(roomView),
    catalog: { rooms: ROOMS, furniture: FURNITURE, swatches: SWATCHES },
    digest: digestView(db, userId),
    trophies: trophiesView(parseFlags(state.flagsJson)),
  }
}

function buildProblem(db: Db, userId: UserId, roomId: string) {
  const def = ROOM_BY_ID.get(roomId)
  if (!def) return { error: 'unknown room' }
  if (!def.shellItem) return { error: 'no shell required' }
  const states = guildRoomStates(db, userId)
  const hallTier = states.find((r) => r.def.id === 'great_hall')?.tier ?? 1
  if (def.requiresHallTier && hallTier < def.requiresHallTier) {
    return { error: `needs Great Hall tier ${def.requiresHallTier}` }
  }
  if (states.find((r) => r.def.id === roomId)?.built) return { error: 'already built' }
  if (getItemCount(db, userId, def.shellItem) < 1) {
    return { error: `needs ${def.shellItem.replaceAll('_', ' ')}` }
  }
  return { def }
}

function buildRoomTx(db: Db, bus: EventBus, userId: UserId, roomId: string) {
  ensureGuild(db, userId)
  const check = buildProblem(db, userId, roomId)
  if ('error' in check) return { ok: false as const, error: check.error! }
  const { def } = check
  consumeItems(db, bus, userId, [{ item: def.shellItem!, count: 1 }])
  setGuildRoomBuilt(db, userId, roomId, true)
  addGuildLog(db, userId, { kind: 'room', text: `${def.name} is ready.` })
  bus.emit('guild.room.built', { userId, roomId, tier: 1 })
  return { ok: true as const }
}

export const buildRoom = atomic(buildRoomTx)

function upgradeRoomTx(db: Db, bus: EventBus, userId: UserId, roomId: string) {
  ensureGuild(db, userId)
  const states = guildRoomStates(db, userId)
  const current = states.find((r) => r.def.id === roomId)
  const def = current?.def
  if (!current || !def) return { ok: false as const, error: 'unknown room' }
  if (!current.built) return { ok: false as const, error: 'build the room first' }
  if (!def.tierUpShell || current.tier >= def.maxTier) {
    return { ok: false as const, error: 'room is already at its highest tier' }
  }
  if (getItemCount(db, userId, def.tierUpShell) < 1) {
    return { ok: false as const, error: `needs ${def.tierUpShell.replaceAll('_', ' ')}` }
  }
  consumeItems(db, bus, userId, [{ item: def.tierUpShell, count: 1 }])
  const tier = current.tier + 1
  setGuildRoomTier(db, userId, roomId, tier)
  addGuildLog(db, userId, { kind: 'room', text: `${def.name} expanded to tier ${tier}.` })
  bus.emit('guild.room.built', { userId, roomId, tier })
  return { ok: true as const }
}

export const upgradeRoom = atomic(upgradeRoomTx)

function ownedFurniture(db: Db, userId: UserId): Map<string, number> {
  return new Map(FURNITURE.map((f) => [f.itemId, getItemCount(db, userId, f.itemId)]))
}

function allLayouts(states: RoomState[]): RoomLayoutInput[] {
  return states.filter((r) => r.built).map((r) => ({ room: r.def, placements: r.placements }))
}

function saveLayoutTx(db: Db, userId: UserId, roomId: string, raw: unknown[]) {
  ensureGuild(db, userId)
  const def = roomById(roomId)
  if (!def) return { ok: false as const, error: 'unknown room' }
  const states = guildRoomStates(db, userId)
  const target = states.find((r) => r.def.id === roomId)
  if (!target?.built) return { ok: false as const, error: 'build the room first' }
  const check = validateRoomLayout(def, raw)
  if (!check.ok) return { ok: false as const, error: check.error }
  const layouts = allLayouts(states).map((l) =>
    l.room.id === roomId ? { room: l.room, placements: check.placements } : l,
  )
  const shortage = ownedShortage(totalPlacedCount(layouts), ownedFurniture(db, userId))
  if (shortage) return { ok: false as const, error: shortage }
  setGuildRoomLayout(db, userId, roomId, JSON.stringify(check.placements))
  return { ok: true as const, placements: check.placements }
}

export const saveRoomLayout = atomic(saveLayoutTx)

function suggestion(db: Db, userId: UserId, states: RoomState[]): string {
  const tavern = states.find((r) => r.def.id === 'tavern')
  if (tavern && !tavern.built) return 'Craft a tavern shell in Carpentry, then build the Tavern.'
  if (countPlacements(states.flatMap((r) => r.placements)).size === 0) {
    return 'Place some crafted furniture in a room to raise Comfort.'
  }
  return 'Check the Quest Board for a fresh quest or challenge a boss.'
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
  const states = guildRoomStates(db, userId)
  return {
    entries,
    suggestion: suggestion(db, userId, states),
  }
}

function parseData(json: string): unknown {
  try {
    return JSON.parse(json)
  } catch {
    return {}
  }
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
