import type { UserId } from './ids'
import { expect, test } from 'bun:test'
import { createApp } from './app'
import type { App, Deps } from './context'
import { openDb } from './db/client'
import type { Db } from './db/client'
import { addItems, listCards, upsertSrs } from './db/repo'
import { EventBus } from './events'
import { OpenRouter } from './llm/openrouter'
import { SpeechSupervisor } from './speech/supervisor'
import { createFixtureDecks } from './deckFixture'

function makeApp() {
  const { db, sqlite } = openDb(':memory:')
  const deps: Deps = {
    db,
    or: new OpenRouter(undefined, 'http://127.0.0.1:1'),
    supervisor: new SpeechSupervisor({
      url: 'http://127.0.0.1:1',
      port: 1,
      pythonDir: '.',
      modelsDir: '.',
      idleTimeoutMs: 600_000,
      autostart: false,
    }),
    defaultModel: 'qwen/test',
    serverKey: undefined,
    secret: undefined,
    allowRegistration: true,
    sessionTtlMs: 86_400_000,
    events: new EventBus(),
  }
  const app = createApp(deps, { staticDir: '/nope', log: false })
  return { app, db, sqlite }
}

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})
const auth = (cookie: string, extra: RequestInit = {}): RequestInit => ({
  ...extra,
  headers: { ...(extra.headers ?? {}), cookie },
})

async function signup(app: App, db: Db, username = 'alice') {
  const res = await app.request('/api/auth/register', json({ username, password: 'password123' }))
  const cookie = res.headers.getSetCookie()[0]!.split(';')[0]!
  const { user } = (await res.json()) as { user: { id: UserId } }
  createFixtureDecks(db, user.id)
  const now = Date.now()
  for (const c of listCards(db, user.id)) {
    upsertSrs(db, user.id, c.id, {
      state: 'review',
      step: 0,
      stability: 5,
      difficulty: 5,
      reps: 3,
      lapses: 0,
      intervalDays: 3,
      dueAt: now - 1000,
      lastRating: 3,
      lastReviewAt: now - 86_400_000,
    })
  }
  addItems(db, user.id, 'coins', 300)
  return { cookie, userId: user.id }
}

type CardRow = { id: string; front: string; back: string }
async function cardIndex(app: App, cookie: string) {
  const decks = (await (await app.request('/api/decks', auth(cookie))).json()) as {
    decks: { id: string }[]
  }
  const out = new Map<string, CardRow>()
  for (const d of decks.decks) {
    const cards = (await (await app.request(`/api/decks/${d.id}/cards`, auth(cookie))).json()) as {
      cards: CardRow[]
    }
    for (const c of cards.cards) out.set(c.id, c)
  }
  return out
}

type Instance = {
  exerciseId: string
  cardId: string
  prompt: string
  sentence?: boolean
  data?: Record<string, unknown>
}

function correctAnswer(instance: Instance, card: CardRow): string | string[] {
  if (instance.exerciseId === 'translate.back_to_front') return card.front
  if (instance.exerciseId === 'converse') return `我${card.back}`
  if (instance.exerciseId === 'sentence_build') {
    const tokens = instance.data?.tokens
    if (Array.isArray(tokens)) return tokens as string[]
  }
  return card.back
}

test('GET /api/guild returns hall, tavern, quests and boss ladder', async () => {
  const { app, db, sqlite } = makeApp()
  const { cookie } = await signup(app, db)
  const res = await app.request('/api/guild', auth(cookie))
  expect(res.status).toBe(200)
  const body = (await res.json()) as {
    map: { width: number; height: number; rooms: { typeId: string; active: boolean }[] }
    tavern: { offers: { id: string; cost: number }[]; heroes: unknown[] }
    quests: { regions: { id: string; unlocked: boolean }[] }
    boss: { bosses: { id: string; unlocked: boolean }[]; instance: unknown }
    catalog: { furniture: unknown[] }
  }
  expect(body.map.width).toBe(12)
  expect(body.map.rooms.length).toBe(1)
  expect(body.map.rooms[0]?.typeId).toBe('great_hall')
  expect(body.map.rooms[0]?.active).toBe(true)
  expect(body.tavern.offers.length).toBe(3)
  expect(body.tavern.offers[0]?.cost).toBe(0)
  expect(body.quests.regions.find((r) => r.id === 'greenwold')?.unlocked).toBe(true)
  expect(body.quests.regions.find((r) => r.id === 'whisperwood')?.unlocked).toBe(false)
  expect(body.boss.bosses.length).toBe(6)
  expect(body.catalog.furniture.length).toBe(13)
  sqlite.close()
})

async function recruitAll(app: App, cookie: string) {
  const guild = (await (await app.request('/api/guild', auth(cookie))).json()) as {
    tavern: { offers: { id: string }[] }
  }
  const recruited: string[] = []
  for (const offer of guild.tavern.offers) {
    const res = (await (
      await app.request('/api/guild/tavern/recruit', auth(cookie, json({ offerId: offer.id })))
    ).json()) as { ok: boolean; heroId: string }
    expect(res.ok).toBe(true)
    recruited.push(res.heroId)
  }
  return recruited
}

async function postLocalQuest(app: App, cookie: string) {
  return app.request(
    '/api/guild/quests/post',
    auth(
      cookie,
      json({
        kind: 'gather',
        region: 'greenwold',
        target: 'oak_log',
        difficulty: 1,
        duration: 'quick',
        party: 'locals',
        purse: 20,
        heroIds: [],
      }),
    ),
  )
}

type HitBody = {
  ok: boolean
  outcome: string
  instance: Instance | null
  state: { reward?: { firstKill: boolean } }
}

async function playBoss(app: App, cookie: string, instance: Instance | null) {
  const cards = await cardIndex(app, cookie)
  let current = instance
  let outcome = 'ongoing'
  let last: HitBody | null = null
  for (let i = 0; i < 60 && outcome === 'ongoing' && current; i++) {
    const card = cards.get(current.cardId)!
    const answer = correctAnswer(current, card)
    const res = (await (
      await app.request(
        '/api/guild/boss/hit',
        auth(cookie, json({ exerciseId: current.exerciseId, cardId: current.cardId, answer })),
      )
    ).json()) as HitBody
    expect(res.ok).toBe(true)
    last = res
    outcome = res.outcome
    current = res.instance
  }
  return { outcome, last }
}

test('recruit, build a room, post a quest and start a boss fight over HTTP', async () => {
  const { app, db, sqlite } = makeApp()
  const { cookie, userId } = await signup(app, db)
  const heroes = await recruitAll(app, cookie)
  expect(heroes.length).toBe(3)
  addItems(db, userId, 'plank', 100)
  const room = await app.request(
    '/api/guild/map/room',
    auth(cookie, json({ typeId: 'kitchen', x: 7, y: 3, w: 3, h: 3 })),
  )
  expect(room.status).toBe(200)
  const floor = await app.request('/api/guild/map/floor', auth(cookie, json({ x: 7, y: 3 })))
  expect(floor.status).toBe(200)
  const edge = await app.request(
    '/api/guild/map/edge',
    auth(cookie, json({ orientation: 'v', x: 7, y: 4, kind: 'door' })),
  )
  expect(edge.status).toBe(200)
  expect((await postLocalQuest(app, cookie)).status).toBe(200)
  const start = await app.request(
    '/api/guild/boss/start',
    auth(cookie, json({ bossId: 'slime', contract: 'standard', heroIds: heroes })),
  )
  expect(start.status).toBe(200)
  const started = (await start.json()) as {
    state: { boss: { hp: number }; outcome: string }
    instance: Instance | null
  }
  expect(started.state.boss.hp).toBeGreaterThan(0)
  const result = await playBoss(app, cookie, started.instance)
  expect(result.outcome).toBe('won')
  expect(result.last?.state.reward?.firstKill).toBe(true)
  sqlite.close()
})
