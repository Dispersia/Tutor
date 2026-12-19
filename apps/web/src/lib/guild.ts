import { api } from './api'
import type { Grade } from './exercises'
import type {
  BossBoardDTO,
  BossEncounterDTO,
  BossFightStateDTO,
  BossRewardDTO,
  GuildHallDTO,
  GuildView,
  HeroGearInventoryDTO,
  QuestsDTO,
  TavernDTO,
} from './guildTypes'

export type * from './guildTypes'

export const getGuild = () => api<GuildView>('/api/guild')

export const addGuildMapRoom = (body: {
  typeId: string
  x: number
  y: number
  w: number
  h: number
}) =>
  api<{ ok: boolean; hall: GuildHallDTO }>('/api/guild/map/room', {
    method: 'POST',
    body: JSON.stringify(body),
  })

export const relabelGuildRoom = (roomId: string, typeId: string) =>
  api<{ ok: boolean; hall: GuildHallDTO }>('/api/guild/map/room/label', {
    method: 'POST',
    body: JSON.stringify({ roomId, typeId }),
  })

export const removeGuildRoom = (roomId: string) =>
  api<{ ok: boolean; hall: GuildHallDTO }>('/api/guild/map/room/remove', {
    method: 'POST',
    body: JSON.stringify({ roomId }),
  })

export const buildGuildMapFloor = (x: number, y: number) =>
  api<{ ok: boolean; hall: GuildHallDTO }>('/api/guild/map/floor', {
    method: 'POST',
    body: JSON.stringify({ x, y }),
  })

export const buildGuildMapEdge = (
  orientation: 'h' | 'v',
  x: number,
  y: number,
  kind: 'wall' | 'door' | 'erase',
) =>
  api<{ ok: boolean; hall: GuildHallDTO }>('/api/guild/map/edge', {
    method: 'POST',
    body: JSON.stringify({ orientation, x, y, kind }),
  })

export const placeGuildFurniture = (body: {
  itemId: string
  x: number
  y: number
  rotation: number
  flipped: boolean
  swatch: string
}) =>
  api<{ ok: boolean; hall: GuildHallDTO }>('/api/guild/map/furniture/place', {
    method: 'POST',
    body: JSON.stringify(body),
  })

export const updateGuildFurniture = (body: {
  id: string
  rotation?: number
  flipped?: boolean
  swatch?: string
  x?: number
  y?: number
}) =>
  api<{ ok: boolean; hall: GuildHallDTO }>('/api/guild/map/furniture/update', {
    method: 'POST',
    body: JSON.stringify(body),
  })

export const removeGuildFurniture = (id: string) =>
  api<{ ok: boolean; hall: GuildHallDTO }>('/api/guild/map/furniture/remove', {
    method: 'POST',
    body: JSON.stringify({ id }),
  })

export const markGuildDigestSeen = () =>
  api<{ ok: boolean }>('/api/guild/digest/seen', { method: 'POST' })

export const recruitHero = (offerId: string) =>
  api<{ ok: boolean; heroId: string; tavern: TavernDTO }>('/api/guild/tavern/recruit', {
    method: 'POST',
    body: JSON.stringify({ offerId }),
  })

export const setGuildHeroActive = (heroId: string, active: boolean) =>
  api<{ ok: boolean; tavern: TavernDTO }>('/api/guild/heroes/active', {
    method: 'POST',
    body: JSON.stringify({ heroId, active }),
  })

export const setGuildHeroTalents = (heroId: string, active: string[], passive: string) =>
  api<{ ok: boolean; tavern: TavernDTO }>('/api/guild/heroes/talents', {
    method: 'POST',
    body: JSON.stringify({ heroId, active, passive }),
  })

export const equipGuildHero = (heroId: string, slot: string, instanceId: string) =>
  api<{ ok: boolean; tavern: TavernDTO; gear: HeroGearInventoryDTO[] }>('/api/guild/heroes/equip', {
    method: 'POST',
    body: JSON.stringify({ heroId, slot, instanceId }),
  })

export const unequipGuildHero = (heroId: string, slot: string) =>
  api<{ ok: boolean; tavern: TavernDTO; gear: HeroGearInventoryDTO[] }>(
    '/api/guild/heroes/unequip',
    {
      method: 'POST',
      body: JSON.stringify({ heroId, slot }),
    },
  )

export const restGuildHeroes = () =>
  api<{ ok: boolean; rested: number; tavern: TavernDTO }>('/api/guild/heroes/rest', {
    method: 'POST',
  })

export const postGuildQuest = (body: {
  feast?: boolean
  kind: string
  region: string
  target: string
  difficulty: number
  duration: string
  party: string
  heroIds: string[]
  purse: number
}) =>
  api<{ ok: boolean; questId: string }>('/api/guild/quests/post', {
    method: 'POST',
    body: JSON.stringify(body),
  })

export const settleGuildQuests = () =>
  api<{ ok: boolean; quests: QuestsDTO }>('/api/guild/quests/settle', { method: 'POST' })

export const startGuildBoss = (bossId: string, contract: string, heroIds: string[]) =>
  api<{ ok: boolean; state: BossFightStateDTO } & BossBoardDTO>('/api/guild/boss/start', {
    method: 'POST',
    body: JSON.stringify({ bossId, contract, heroIds }),
  })

export const hitGuildBoss = (body: {
  exerciseId: string
  cardId: string
  answer: unknown
  timedOut?: boolean
}) =>
  api<
    {
      ok: boolean
      result: Grade
      state: BossFightStateDTO
      outcome: 'ongoing' | 'won' | 'lost'
      reward: BossRewardDTO | null
      history: BossEncounterDTO['history']
      stats: unknown
    } & BossBoardDTO
  >('/api/guild/boss/hit', { method: 'POST', body: JSON.stringify(body) })

export const leaveGuildBoss = () =>
  api<{ ok: boolean; board: Omit<BossBoardDTO, 'instance' | 'reviewCount'> }>(
    '/api/guild/boss/leave',
    {
      method: 'POST',
    },
  )
