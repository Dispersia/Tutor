import { toHeroId, type HeroId } from '../../ids'
import type { Context } from 'hono'
import { postQuest, questBoardView, settleGuildQuests } from '../../services'
import type { PostQuestInput } from '../../services'
import type { QuestDifficulty, QuestKind } from '../../game/guild'
import type { App, AppEnv } from '../../context'
import { bool, jsonBody, num, oneOf, str, strArray } from '../body'
import { fail } from '../errors'

export function registerGuildQuests(app: App) {
  app.get('/api/guild/quests', (c) => questsRoute(c))
  app.post('/api/guild/quests/post', (c) => postRoute(c))
  app.post('/api/guild/quests/settle', (c) => settleRoute(c))
}

function questsRoute(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  return c.json(questBoardView(deps.db, deps.events, user.id))
}

function difficultyOfBody(body: Record<string, unknown>): QuestDifficulty | undefined {
  const value = num(body, 'difficulty')
  if (value === 1 || value === 2 || value === 3) return value
  return undefined
}

function heroIdsOf(body: Record<string, unknown>): HeroId[] {
  return (strArray(body, 'heroIds') ?? []).map((id) => toHeroId(id))
}

function draftFields(body: Record<string, unknown>) {
  return {
    kind: oneOf(body, 'kind', ['gather', 'hunt', 'explore'] as const),
    region: str(body, 'region'),
    target: str(body, 'target'),
    difficulty: difficultyOfBody(body),
    duration: str(body, 'duration'),
    party: oneOf(body, 'party', ['locals', 'heroes'] as const),
  }
}

function fieldsValid(fields: ReturnType<typeof draftFields>): boolean {
  return Boolean(
    fields.kind &&
    fields.region &&
    fields.target &&
    fields.difficulty &&
    fields.duration &&
    fields.party,
  )
}

function draftFromFields(
  fields: ReturnType<typeof draftFields>,
  body: Record<string, unknown>,
  now: number,
): PostQuestInput {
  return {
    kind: fields.kind as QuestKind,
    region: fields.region!,
    target: fields.target!,
    difficulty: fields.difficulty!,
    duration: fields.duration!,
    party: fields.party!,
    heroIds: heroIdsOf(body),
    purse: num(body, 'purse') ?? 0,
    feast: bool(body, 'feast') ?? false,
    now,
  }
}

function draftOf(body: Record<string, unknown>, now: number): PostQuestInput | string {
  const fields = draftFields(body)
  if (!fieldsValid(fields)) {
    return 'kind, region, target, difficulty, duration and party are required'
  }
  return draftFromFields(fields, body, now)
}

async function postRoute(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const draft = draftOf(await jsonBody(c), Date.now())
  if (typeof draft === 'string') return fail(c, 400, draft)
  const res = postQuest(deps.db, deps.events, user.id, draft)
  if (!res.ok) return fail(c, 400, res.error)
  return c.json({ ok: true, questId: res.questId })
}

function settleRoute(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  settleGuildQuests(deps.db, deps.events, user.id, Date.now())
  return c.json({ ok: true, quests: questBoardView(deps.db, deps.events, user.id) })
}
