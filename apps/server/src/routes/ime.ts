import type { Context } from 'hono'
import type { App, AppEnv } from '../context'
import { getUserSetting } from '../db/repo'
import { imeCandidates } from '../ime/candidates'
import { mozcAvailable, mozcCandidates } from '../ime/mozc'
import { jsonBody, str } from './body'
import { fail } from './errors'

const MAX_KEYS = 80

async function candidates(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const userId = c.get('user')!.id
  const body = await jsonBody(c)
  const lang = str(body, 'lang')
  const keys = str(body, 'keys') ?? ''
  if (!lang) return fail(c, 400, 'lang required')
  if (keys.length > MAX_KEYS) return fail(c, 400, 'keys too long')
  if (lang === 'ja' && mozcAvailable()) {
    const mozc = await mozcCandidates(keys).catch(() => [])
    if (mozc.length) return c.json({ candidates: mozc })
  }
  const strictTone = getUserSetting(deps.db, userId, 'strictTone') === '1'
  return c.json({ candidates: imeCandidates(lang, keys, { strictTone }) })
}

export function registerIme(app: App) {
  app.post('/api/ime/candidates', candidates)
}
