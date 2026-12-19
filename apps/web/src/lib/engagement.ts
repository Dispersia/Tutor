import { api } from './api'

interface HaulEvent {
  actionId: string
  kind: 'lucky'
  item: string
  count: number
}

export interface HaulData {
  awayMs: number
  gained: Record<string, number>
  xp: Record<string, number>
  levelUps: { actionId: string; level: number }[]
  events: HaulEvent[]
  createdAt: number
}

export interface CommissionView {
  day: string
  id: string
  title: string
  description: string
  kind: 'drills' | 'correct' | 'xp' | 'wins'
  target: number
  progress: number
  done: boolean
  claimed: boolean
  reward: { item: string; count: number }
}

interface CollectionItemView {
  itemId: string
  name: string
  icon: string
  tier: string
  count: number
  firstAt: number | null
}

interface CollectionMonsterView {
  id: string
  name: string
  icon: string
  level: number
  count: number
}

export interface CollectionView {
  achievements: {
    id: string
    name: string
    description: string
    icon: string
    unlocked: boolean
  }[]
  items: CollectionItemView[]
  monsters: CollectionMonsterView[]
  totalItems: number
  totalMonsters: number
}

export interface WorkshopUpgradeView {
  id: string
  name: string
  icon: string
  description: string
  cost: number
  skill: string | null
  level: number
  owned: boolean
  levelOk: boolean
  currentLevel: number
  canAfford: boolean
  locked: boolean
}

export interface WorkshopView {
  coins: number
  built: number
  total: number
  upgrades: WorkshopUpgradeView[]
}

export const getHaul = () => api<HaulData | null>('/api/haul')

export const claimHaul = () =>
  api<{ ok: boolean; haul: HaulData | null }>('/api/haul/claim', { method: 'POST' })

export const getCommission = () => api<CommissionView>('/api/commission')

export const claimCommission = () =>
  api<{ ok: boolean; commission: CommissionView }>('/api/commission/claim', { method: 'POST' })

export const getWorkshop = () => api<WorkshopView>('/api/workshop')

export const buyWorkshopUpgrade = (upgradeId: string) =>
  api<{ ok: boolean; workshop: WorkshopView }>('/api/workshop/buy', {
    method: 'POST',
    body: JSON.stringify({ upgradeId }),
  })
