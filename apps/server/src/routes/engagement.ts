import type { Context } from 'hono'
import type { App, AppEnv } from '../context'
import {
  buyUpgrade,
  claimCommission,
  claimHaulView,
  collectionView,
  commissionView,
  haulView,
  workshopView,
} from '../services'
import { fail } from './errors'
import { jsonBody, str } from './body'

export function registerEngagement(app: App) {
  app.get('/api/haul', (c) => c.json(haulView(c.get('deps').db, c.get('user')!.id)))
  app.post('/api/haul/claim', (c) => haulClaim(c))
  app.get('/api/commission', (c) => commissionViewRoute(c))
  app.post('/api/commission/claim', (c) => commissionClaim(c))
  app.get('/api/collection', (c) => collectionRoute(c))
  app.get('/api/workshop', (c) => workshopRoute(c))
  app.post('/api/workshop/buy', (c) => workshopBuy(c))
}

function haulClaim(c: Context<AppEnv>) {
  const user = c.get('user')!
  return c.json(claimHaulView(c.get('deps').db, user.id))
}

function commissionViewRoute(c: Context<AppEnv>) {
  return c.json(commissionView(c.get('deps').db, c.get('user')!.id))
}

function commissionClaim(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const res = claimCommission(deps.db, deps.events, user.id, Date.now())
  if (!res.ok) return fail(c, 409, res.error ?? 'cannot claim')
  return c.json({ ok: true, commission: res.commission })
}

function collectionRoute(c: Context<AppEnv>) {
  return c.json(collectionView(c.get('deps').db, c.get('user')!.id))
}

function workshopRoute(c: Context<AppEnv>) {
  return c.json(workshopView(c.get('deps').db, c.get('user')!.id))
}

async function workshopBuy(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const upgradeId = str(await jsonBody(c), 'upgradeId')
  if (!upgradeId) return fail(c, 400, 'upgradeId required')
  const res = buyUpgrade(deps.db, deps.events, user.id, upgradeId)
  if (!res.ok) return fail(c, 400, res.error ?? 'cannot build')
  return c.json({ ok: true, workshop: res.workshop })
}
