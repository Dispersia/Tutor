import { toGearInstanceId, toHeroId } from '../../ids'
import type { Context } from 'hono'
import {
  equipHeroGear,
  gearInventoryForHeroes,
  recruitHero,
  restHeroes,
  setHeroActiveState,
  setHeroTalentsState,
  tavernView,
  unequipHeroGear,
} from '../../services'
import type { GuildSlot } from '../../game/guild'
import type { App, AppEnv } from '../../context'
import { idField, bool, jsonBody, oneOf, str, strArray } from '../body'
import { fail } from '../errors'

const SLOTS: GuildSlot[] = [
  'weapon',
  'offHand',
  'head',
  'chest',
  'hands',
  'feet',
  'trinket1',
  'trinket2',
]

export function registerGuildHeroes(app: App) {
  app.post('/api/guild/tavern/recruit', (c) => recruit(c))
  app.post('/api/guild/heroes/active', (c) => active(c))
  app.post('/api/guild/heroes/talents', (c) => talents(c))
  app.post('/api/guild/heroes/equip', (c) => equip(c))
  app.post('/api/guild/heroes/unequip', (c) => unequip(c))
  app.post('/api/guild/heroes/rest', (c) => rest(c))
}

async function recruit(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const offerId = str(await jsonBody(c), 'offerId')
  if (!offerId) return fail(c, 400, 'offerId required')
  const res = recruitHero(deps.db, deps.events, user.id, offerId, Date.now())
  if (!res.ok) return fail(c, 400, res.error)
  return c.json({ ok: true, heroId: res.heroId, tavern: tavernView(deps.db, user.id) })
}

async function active(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const body = await jsonBody(c)
  const heroId = idField(body, 'heroId', toHeroId)
  const value = bool(body, 'active')
  if (!heroId || value === undefined) return fail(c, 400, 'heroId and active required')
  const res = setHeroActiveState(deps.db, user.id, heroId, value)
  if (!res.ok) return fail(c, 400, res.error)
  return c.json({ ok: true, tavern: tavernView(deps.db, user.id) })
}

async function talents(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const body = await jsonBody(c)
  const heroId = idField(body, 'heroId', toHeroId)
  const actives = strArray(body, 'active')
  const passive = str(body, 'passive')
  if (!heroId || !actives || !passive) return fail(c, 400, 'heroId, active and passive required')
  const res = setHeroTalentsState(deps.db, user.id, heroId, { actives, passive })
  if (!res.ok) return fail(c, 400, res.error)
  return c.json({ ok: true, tavern: tavernView(deps.db, user.id) })
}

async function equip(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const body = await jsonBody(c)
  const heroId = idField(body, 'heroId', toHeroId)
  const slot = oneOf(body, 'slot', SLOTS)
  const instanceId = idField(body, 'instanceId', toGearInstanceId)
  if (!heroId || !slot || !instanceId) {
    return fail(c, 400, 'heroId, slot and instanceId required')
  }
  const res = equipHeroGear(deps.db, deps.events, user.id, { heroId, slot, instanceId })
  if (!res.ok) return fail(c, 400, res.error)
  return c.json({
    ok: true,
    tavern: tavernView(deps.db, user.id),
    gear: gearInventoryForHeroes(deps.db, user.id),
  })
}

async function unequip(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const body = await jsonBody(c)
  const heroId = idField(body, 'heroId', toHeroId)
  const slot = oneOf(body, 'slot', SLOTS)
  if (!heroId || !slot) return fail(c, 400, 'heroId and slot required')
  if (!unequipHeroGear(deps.db, user.id, heroId, slot)) return fail(c, 404, 'hero not found')
  return c.json({
    ok: true,
    tavern: tavernView(deps.db, user.id),
    gear: gearInventoryForHeroes(deps.db, user.id),
  })
}

async function rest(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const res = restHeroes(deps.db, user.id, Date.now())
  return c.json({ ok: res.ok, rested: res.rested, tavern: tavernView(deps.db, user.id) })
}
