import type { Context } from 'hono'
import type { App, AppEnv } from '../../context'
import { guildPayload } from './payload'
import { registerGuildHall } from './hall'
import { registerGuildHeroes } from './heroes'
import { registerGuildQuests } from './quests'
import { registerGuildBoss } from './boss'

export function registerGuild(app: App) {
  app.get('/api/guild', (c) => guildRoute(c))
  registerGuildHall(app)
  registerGuildHeroes(app)
  registerGuildQuests(app)
  registerGuildBoss(app)
}

async function guildRoute(c: Context<AppEnv>) {
  return c.json(await guildPayload(c))
}
