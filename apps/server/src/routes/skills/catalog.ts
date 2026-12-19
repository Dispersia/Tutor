import type { Context } from 'hono'
import { SKILL_BY_ID, type SkillId } from '../../game/skills'
import { itemDetail } from '../../game/iteminfo'
import { loadPlayerCtx } from '../../services'
import type { App, AppEnv } from '../../context'
import { bonusSummary, boardSkills, gearPayload, itemSources } from './board'
import { fail } from '../errors'

export function registerSkillCatalog(app: App) {
  app.get('/api/skills', (c) => boardHandler(c))
  app.get('/api/skills/items/:itemId', (c) => itemHandler(c))
  app.get('/api/skills/:id', (c) => skillPage(c))
}

function itemHandler(c: Context<AppEnv>) {
  const id = c.req.param('itemId')
  if (!id) return fail(c, 404, 'unknown item')
  const detail = itemDetail(id)
  if (!detail) return fail(c, 404, 'unknown item')
  return c.json(detail)
}

function boardHandler(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const ctx = loadPlayerCtx(deps.db, deps.events, user.id)
  const board = boardSkills(deps, user.id, ctx)
  return c.json({
    skills: board.skills,
    rigs: board.rigs,
    ...gearPayload(deps, user.id, ctx),
    bonuses: bonusSummary(ctx.bonuses),
  })
}

function skillPage(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const id = c.req.param('id') as SkillId
  if (!SKILL_BY_ID.has(id)) return fail(c, 404, 'unknown profession')
  const ctx = loadPlayerCtx(deps.db, deps.events, user.id)
  const board = boardSkills(deps, user.id, ctx)
  return c.json({
    skill: board.skills.find((s) => s.id === id)!,
    rigs: board.rigs,
    sources: itemSources(),
    ...gearPayload(deps, user.id, ctx),
    bonuses: bonusSummary(ctx.bonuses),
  })
}
