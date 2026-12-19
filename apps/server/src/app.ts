import { Hono } from 'hono'
import { logger } from 'hono/logger'
import type { Context } from 'hono'
import type { App, AppEnv, Deps } from './context'
import { publicUser } from './db/repo'
import { registerAuth, currentUser } from './routes/auth'
import { registerAudio } from './routes/audio'
import { registerChat } from './routes/chat'
import { registerCombat } from './routes/combat'
import { registerCurriculum } from './routes/curriculum'
import { registerDecks } from './routes/decks'
import { registerEngagement } from './routes/engagement'
import { registerGuild } from './routes/guild'
import { wireEngagement } from './services/engagement'
import { registerHealth } from './routes/health'
import { registerIme } from './routes/ime'
import { registerModels } from './routes/models'
import { registerPractice } from './routes/practice'
import { registerPush } from './routes/push'
import { registerSessions } from './routes/sessions'
import { registerSettings } from './routes/settings'
import { registerSkills } from './routes/skills'
import { registerSpeech } from './routes/speech'
import { registerStats } from './routes/stats'
import { registerStatic } from './static'

const PUBLIC_PREFIXES = ['/api/health', '/api/auth', '/api/models']

function isPublic(path: string): boolean {
  return PUBLIC_PREFIXES.some((p) => path === p || path.startsWith(p + '/'))
}

export function createApp(deps: Deps, opts: { staticDir: string; log?: boolean }): App {
  const app = new Hono<AppEnv>()
  if (opts.log !== false) app.use('*', logger())
  app.use('*', contextMiddleware(deps))
  app.use('/api/*', authMiddleware)
  wireEngagement(deps.db, deps.events)
  registerRoutes(app, opts.staticDir)
  app.onError(errorHandler)
  return app
}

function contextMiddleware(deps: Deps) {
  return async (c: Context<AppEnv>, next: () => Promise<void>) => {
    c.set('deps', deps)
    c.set('user', null)
    await next()
  }
}

async function authMiddleware(c: Context<AppEnv>, next: () => Promise<void>) {
  if (isPublic(c.req.path)) return next()
  const user = currentUser(c)
  if (!user) return c.json({ error: 'unauthorized' }, 401)
  c.set('user', publicUser(user))
  await next()
}

function errorHandler(err: Error, c: Context<AppEnv>) {
  console.error('[error]', err)
  return c.json({ error: 'internal error' }, 500)
}

function registerRoutes(app: App, staticDir: string): void {
  registerApi(app)
  registerStatic(app, staticDir)
}

function registerApi(app: App): void {
  registerHealth(app)
  registerAuth(app)
  registerModels(app)
  registerIme(app)
  registerSettings(app)
  registerDecks(app)
  registerPractice(app)
  registerAudio(app)
  registerCurriculum(app)
  registerSkills(app)
  registerCombat(app)
  registerStats(app)
  registerChat(app)
  registerSessions(app)
  registerSpeech(app)
  registerPush(app)
  registerEngagement(app)
  registerGuild(app)
}
