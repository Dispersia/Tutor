import type { UserId, HeroId, CardId } from './ids'
import { toCardId, toHeroId } from './ids'
import { expect, test } from 'bun:test'
import { openDb, type Db } from './db/client'
import {
  addGearInstance,
  addItems,
  createUser,
  getItemCount,
  getHero,
  getGuildState,
  listHeroes,
} from './db/repo'
import { EventBus } from './events'
import { runGuildAlerts } from './push/notify'
import { upsertPushSubscription } from './db/repo'
import {
  CLASSES,
  advanceAutomatic,
  createFight,
  partySynergy,
  resolveHeroTurn,
  validateBuild,
} from './game/guild'
import { ITEM_BY_ID, ACTIONS } from './game/skills'
import { statsOf } from './game/gear'
import {
  addMapRoom,
  bossBoardView,
  deleteMapRoom,
  buildMapEdge,
  buildMapFloor,
  cycleMapEdge,
  equipHeroGear,
  hallView,
  heroLevelCap,
  placeMapFurniture,
  postQuest,
  questBoardView,
  recordWeeklyClear,
  recruitHero,
  relabelMapRoom,
  removeMapFurniture,
  resolveBossHit,
  restHeroes,
  setHeroActiveState,
  setHeroTalentsState,
  settleGuildQuests,
  startBossFight,
  tavernView,
  updateMapFurniture,
  weeklyContract,
} from './services'

function setup() {
  const { db, sqlite } = openDb(':memory:')
  const bus = new EventBus()
  const user = createUser(db, { username: 'alice', passwordHash: 'x' })
  return { db, bus, user, sqlite }
}

function recruitParty(db: Db, bus: EventBus, userId: UserId): HeroId[] {
  addItems(db, userId, 'coins', 300)
  const view = tavernView(db, userId)
  return view.offers.map((offer) => {
    const res = recruitHero(db, bus, userId, offer.id, view.day.length ? Date.now() : 0)
    expect(res.ok).toBe(true)
    if (!res.ok) throw new Error(res.error)
    return res.heroId
  })
}

function buildActiveRoom(
  db: Db,
  bus: EventBus,
  userId: UserId,
  req: {
    typeId: string
    x: number
    y: number
    door: { orientation: 'h' | 'v'; x: number; y: number }
  },
) {
  const { typeId, x, y, door } = req
  addItems(db, userId, 'plank', 200)
  const room = addMapRoom(db, bus, userId, { typeId, x, y, w: 3, h: 3 })
  expect(room.ok).toBe(true)
  if (!room.ok) throw new Error(room.error)
  for (let cy = y; cy < y + 3; cy++) {
    for (let cx = x; cx < x + 3; cx++) {
      expect(buildMapFloor(db, bus, userId, cx, cy).ok).toBe(true)
    }
  }
  const edges: { orientation: 'h' | 'v'; x: number; y: number }[] = []
  for (let cx = x; cx < x + 3; cx++) {
    edges.push({ orientation: 'h', x: cx, y }, { orientation: 'h', x: cx, y: y + 3 })
  }
  for (let cy = y; cy < y + 3; cy++) {
    edges.push({ orientation: 'v', x, y: cy }, { orientation: 'v', x: x + 3, y: cy })
  }
  for (const edge of edges) {
    const isDoor = edge.orientation === door.orientation && edge.x === door.x && edge.y === door.y
    expect(buildMapEdge(db, bus, userId, { ...edge, kind: isDoor ? 'door' : 'wall' }).ok).toBe(true)
  }
  return room.roomId
}

test('carpentry has planks, 13 furniture recipes and no room shells', () => {
  expect(CLASSES.map((c) => c.id)).toEqual([
    'vanguard',
    'ranger',
    'mage',
    'rogue',
    'cleric',
    'bard',
  ])
  expect(CLASSES.every((c) => c.actives.length === 4 && c.passives.length === 2)).toBe(true)
  expect(CLASSES.every((c) => !validateBuild(c, c.defaultBuild))).toBe(true)
  expect(ITEM_BY_ID.get('plank')?.name).toBe('Plank')
  expect(ITEM_BY_ID.get('reception_desk')?.name).toBe('Reception desk')
  expect(ITEM_BY_ID.get('boss_core')?.name).toBe('Boss core')
  const carpentry = ACTIONS.filter((a) => a.skillId === 'carpentry')
  expect(carpentry.find((a) => a.id === 'saw-planks')?.choices?.length).toBe(4)
  expect(carpentry.find((a) => a.id === 'carve-furniture')?.choices?.length).toBe(13)
  expect(carpentry.find((a) => a.id === 'build-room-shell')).toBeUndefined()
  expect(statsOf(ITEM_BY_ID.get('oak_table')!).strength).toBe(0)
})

test('the guild map starts as a 3x3 reception room with a door and desk', () => {
  const { db, user, sqlite } = setup()
  const initial = hallView(db, user.id)
  expect(initial.map.rooms.length).toBe(1)
  const main = initial.map.rooms[0]!
  expect(main.typeId).toBe('great_hall')
  expect(main.name).toBe('Reception')
  expect(main.active).toBe(true)
  expect(main.w).toBe(3)
  expect(main.h).toBe(3)
  expect(main.floors).toEqual({ total: 9, placed: 9 })
  expect(main.edges).toEqual({ total: 12, placed: 12 })
  expect(Object.values(initial.map.edges)).toContain('door')
  expect(initial.map.furniture.some((p) => p.itemId === 'reception_desk')).toBe(true)
  expect(getItemCount(db, user.id, 'reception_desk')).toBe(1)
  sqlite.close()
})

test('map rooms need floors, walls and a linked door to become active', () => {
  const { db, bus, user, sqlite } = setup()
  addItems(db, user.id, 'plank', 100)
  const added = addMapRoom(db, bus, user.id, { typeId: 'kitchen', x: 7, y: 3, w: 3, h: 3 })
  expect(added.ok).toBe(true)
  for (let y = 3; y < 6; y++) {
    for (let x = 7; x < 10; x++) expect(buildMapFloor(db, bus, user.id, x, y).ok).toBe(true)
  }
  const before = hallView(db, user.id).map.rooms.find((r) => r.typeId === 'kitchen')!
  expect(before.active).toBe(false)
  for (let y = 3; y < 6; y++) {
    expect(
      buildMapEdge(db, bus, user.id, { orientation: 'v', x: 7, y, kind: y === 4 ? 'door' : 'wall' })
        .ok,
    ).toBe(true)
    expect(buildMapEdge(db, bus, user.id, { orientation: 'v', x: 10, y, kind: 'wall' }).ok).toBe(
      true,
    )
  }
  for (let x = 7; x < 10; x++) {
    expect(buildMapEdge(db, bus, user.id, { orientation: 'h', x, y: 3, kind: 'wall' }).ok).toBe(
      true,
    )
    expect(buildMapEdge(db, bus, user.id, { orientation: 'h', x, y: 6, kind: 'wall' }).ok).toBe(
      true,
    )
  }
  const after = hallView(db, user.id)
  expect(after.map.rooms.find((r) => r.typeId === 'kitchen')?.active).toBe(true)
  expect(after.map.rooms.find((r) => r.typeId === 'great_hall')?.active).toBe(true)

  addItems(db, user.id, 'plank', 100)
  addMapRoom(db, bus, user.id, { typeId: 'shop', x: 4, y: 0, w: 3, h: 3 })
  expect(buildMapEdge(db, bus, user.id, { orientation: 'h', x: 5, y: 3, kind: 'door' }).ok).toBe(
    true,
  )
  const unfinished = hallView(db, user.id)
  expect(unfinished.map.rooms.find((r) => r.typeId === 'shop')?.active).toBe(false)
  expect(unfinished.map.rooms.find((r) => r.typeId === 'great_hall')?.active).toBe(true)
  sqlite.close()
})

test('furniture placement validates ownership, floors and overlap and raises comfort', () => {
  const { db, user, sqlite } = setup()
  addItems(db, user.id, 'oak_table', 1)
  const placed = placeMapFurniture(db, user.id, {
    itemId: 'oak_table',
    x: 4,
    y: 3,
    rotation: 0,
    flipped: false,
    swatch: '#c98a5e',
  })
  expect(placed.ok).toBe(true)
  expect(hallView(db, user.id).comfort.total).toBeGreaterThan(7)
  expect(
    placeMapFurniture(db, user.id, {
      itemId: 'oak_table',
      x: 4,
      y: 4,
      rotation: 0,
      flipped: false,
      swatch: '#c98a5e',
    }).ok,
  ).toBe(false)
  if (!placed.ok) return
  expect(updateMapFurniture(db, user.id, { id: placed.id, x: 99 }).ok).toBe(false)
  expect(updateMapFurniture(db, user.id, { id: placed.id, rotation: 90 }).ok).toBe(true)
  const placedOutside = placeMapFurniture(db, user.id, {
    itemId: 'reception_desk',
    x: 0,
    y: 0,
    rotation: 0,
    flipped: false,
    swatch: '#c98a5e',
  })
  expect(placedOutside.ok).toBe(false)
  expect(removeMapFurniture(db, user.id, placed.id).ok).toBe(true)
  sqlite.close()
})

test('tavern offers daily heroes, first is free, roster caps active heroes at 3', () => {
  const { db, bus, user, sqlite } = setup()
  const view = tavernView(db, user.id)
  expect(view.offers.length).toBe(3)
  expect(view.offers[0]?.cost).toBe(0)
  const first = recruitHero(db, bus, user.id, view.offers[0]!.id, Date.now())
  expect(first.ok).toBe(true)
  expect(recruitHero(db, bus, user.id, view.offers[0]!.id, Date.now()).ok).toBe(false)
  addItems(db, user.id, 'coins', 300)
  for (const offer of view.offers.slice(1)) {
    expect(recruitHero(db, bus, user.id, offer.id, Date.now()).ok).toBe(true)
  }
  const tavern = tavernView(db, user.id)
  expect(tavern.heroes.length).toBe(3)
  expect(tavern.activeCount).toBe(3)
  const firstId = tavern.heroes[0]!.id
  const off = setHeroActiveState(db, user.id, firstId, false)
  expect(off.ok).toBe(true)
  expect(tavernView(db, user.id).activeCount).toBe(2)
  expect(setHeroActiveState(db, user.id, firstId, true).ok).toBe(true)

  const hero = tavern.heroes[0]!
  const classDef = CLASSES.find((c) => c.id === hero.classId)!
  const bad = setHeroTalentsState(db, user.id, hero.id, {
    actives: classDef.actives.slice(0, 2).map((s) => s.id),
    passive: classDef.passives[0]!.id,
  })
  expect(bad.ok).toBe(false)
  const good = setHeroTalentsState(db, user.id, hero.id, {
    actives: classDef.actives.slice(0, 3).map((s) => s.id),
    passive: classDef.passives[1]!.id,
  })
  expect(good.ok).toBe(true)
  sqlite.close()
})

test('heroes equip restricted weapons and rest restores HP', () => {
  const { db, bus, user, sqlite } = setup()
  const heroId = recruitParty(db, bus, user.id)[0]!
  const row = getHero(db, user.id, heroId)!
  const sword = ITEM_BY_ID.get('bronze_sword')!
  const swordId = addGearInstance(db, {
    userId: user.id,
    itemId: 'bronze_sword',
    slot: sword.slot!,
    quality: 'uncommon',
    statsJson: JSON.stringify(statsOf(sword)),
    armour: 0,
    power: sword.power ?? 0,
  })
  const equip = equipHeroGear(db, bus, user.id, { heroId, slot: 'weapon', instanceId: swordId })
  if (row.classId === 'vanguard') expect(equip.ok).toBe(true)
  else expect(equip.ok).toBe(false)
  expect(restHeroes(db, user.id, Date.now()).ok).toBe(true)
  sqlite.close()
})

test('local quests validate the purse, settle stories and pay out', () => {
  const { db, bus, user, sqlite } = setup()
  recruitParty(db, bus, user.id)
  addItems(db, user.id, 'coins', 100)
  const now = Date.now()
  const input = {
    kind: 'gather' as const,
    region: 'greenwold',
    target: 'oak_log',
    difficulty: 1 as const,
    duration: 'quick',
    party: 'locals' as const,
    heroIds: [],
    now,
  }
  expect(postQuest(db, bus, user.id, { ...input, purse: 5 }).ok).toBe(false)
  expect(postQuest(db, bus, user.id, { ...input, purse: 20 }).ok).toBe(true)
  expect(getItemCount(db, user.id, 'coins')).toBe(230)
  const board = questBoardView(db, bus, user.id, now)
  expect(board.active.length).toBe(1)
  expect(board.regions.find((r) => r.id === 'greenwold')?.unlocked).toBe(true)
  expect(board.regions.find((r) => r.id === 'whisperwood')?.unlocked).toBe(false)
  settleGuildQuests(db, bus, user.id, now + 70_000)
  const after = questBoardView(db, bus, user.id, now + 70_000)
  expect(after.recent.length).toBe(1)
  expect(after.recent[0]?.story?.lines.length).toBeGreaterThan(2)
  expect(after.recent[0]?.result?.success).toBeDefined()
  sqlite.close()
})

test('hero quests send the party out, then recover them when done', () => {
  const { db, bus, user, sqlite } = setup()
  const heroId = recruitParty(db, bus, user.id)[0]!
  const now = Date.now() + 80_000
  const input = {
    kind: 'hunt' as const,
    region: 'greenwold',
    target: 'slime',
    difficulty: 1 as const,
    duration: 'quick',
    party: 'heroes' as const,
    heroIds: [heroId],
    purse: 0,
    now,
  }
  expect(postQuest(db, bus, user.id, input).ok).toBe(true)
  settleGuildQuests(db, bus, user.id, now + 70_000)
  const heroRow = getHero(db, user.id, heroId)!
  expect(heroRow.recoveryEndsAt).toBeGreaterThan(now + 70_000)
  expect(postQuest(db, bus, user.id, { ...input, now: now + 70_000 }).ok).toBe(false)
  sqlite.close()
})

function drillLog(correct: boolean) {
  return {
    cardId: toCardId('c1') as CardId,
    exerciseId: 'x',
    prompt: 'p',
    answer: 'a',
    expected: null,
    correct,
    score: correct ? 1 : 0,
    at: Date.now(),
  }
}

test('boss fight runs CTB rounds, fumbles on misses and pays out on victory', () => {
  const { db, bus, user, sqlite } = setup()
  const heroes = recruitParty(db, bus, user.id)
  const started = startBossFight(db, bus, user.id, {
    bossId: 'slime',
    contract: 'standard',
    heroIds: heroes,
    now: Date.now(),
    rand: () => 0.5,
  })
  expect(started.ok).toBe(true)
  if (!started.ok) return
  expect(bossBoardView(db, user.id).encounter?.state.boss.hp).toBeGreaterThan(0)

  const missed = resolveBossHit(db, bus, user.id, {
    correct: false,
    drill: drillLog(false),
    now: Date.now(),
    rand: () => 0.5,
  })
  expect(missed.ok).toBe(true)
  expect(missed.state?.boss.enrage ?? 0).toBeGreaterThan(0)

  let state = missed.state!
  for (let i = 0; i < 80 && state.outcome === 'ongoing'; i++) {
    const res = resolveBossHit(db, bus, user.id, {
      correct: true,
      drill: drillLog(true),
      now: Date.now(),
      rand: () => 0.5,
    })
    expect(res.ok).toBe(true)
    state = res.state!
  }
  expect(state.outcome).toBe('won')
  expect(state.reward?.firstKill).toBe(true)
  expect(state.reward?.drops.some((d) => d.item === 'boss_core')).toBe(true)
  expect(bossBoardView(db, user.id).encounter).toBeNull()
  const flags = JSON.parse(getGuildState(db, user.id)!.flagsJson) as {
    bossKills?: Record<string, number>
  }
  expect(flags.bossKills?.slime).toBe(1)
  sqlite.close()
})

test('a wiped boss party returns to recovery and loses the fight', () => {
  const { db, bus, user, sqlite } = setup()
  const heroes = recruitParty(db, bus, user.id)
  const started = startBossFight(db, bus, user.id, {
    bossId: 'slime',
    contract: 'bare-knuckle',
    heroIds: heroes,
    now: Date.now(),
    rand: () => 0.5,
  })
  expect(started.ok).toBe(true)
  let state = started.ok ? started.state : null
  for (let i = 0; i < 120 && state && state.outcome === 'ongoing'; i++) {
    const res = resolveBossHit(db, bus, user.id, {
      correct: false,
      drill: drillLog(false),
      now: Date.now(),
      rand: () => 0.5,
    })
    state = res.state ?? null
  }
  expect(state?.outcome).toBe('lost')
  for (const id of heroes) {
    const hero = getHero(db, user.id, toHeroId(id))
    expect(hero?.hp).toBe(1)
    expect(hero?.recoveryEndsAt ?? 0).toBeGreaterThan(Date.now())
  }
  sqlite.close()
})

test('quest completion queues a push alert and marks it notified once', async () => {
  const { db, bus, user, sqlite } = setup()
  addItems(db, user.id, 'coins', 100)
  const now = Date.now()
  postQuest(db, bus, user.id, {
    kind: 'gather',
    region: 'greenwold',
    target: 'oak_log',
    difficulty: 1,
    duration: 'quick',
    party: 'locals',
    heroIds: [],
    purse: 20,
    now,
  })
  upsertPushSubscription(db, {
    userId: user.id,
    endpoint: 'https://push.example/1',
    p256dh: 'p',
    auth: 'a',
  })
  const sent: { title: string }[] = []
  const send = async (_db: unknown, _sub: unknown, payload: { title: string }) => {
    sent.push(payload)
    return { ok: true, gone: false }
  }
  const first = await runGuildAlerts({ db, send: send as never, now: now + 70_000 })
  expect(first).toEqual({ users: 1, quests: 1 })
  expect(sent[0]?.title).toContain('complete')
  expect(await runGuildAlerts({ db, send: send as never, now: now + 130_000 })).toEqual({
    users: 0,
    quests: 0,
  })
  sqlite.close()
})

test('all six classes build and fight in the party engine', () => {
  const { db, bus, user, sqlite } = setup()
  const heroes = recruitParty(db, bus, user.id)
  const roster = listHeroes(db, user.id)
  expect(roster.length).toBe(3)
  expect(new Set(CLASSES.map((c) => c.id)).size).toBe(6)
  const started = startBossFight(db, bus, user.id, {
    bossId: 'slime',
    contract: 'standard',
    heroIds: heroes,
    now: Date.now(),
    rand: () => 0.5,
  })
  expect(started.ok).toBe(true)
  if (!started.ok) return
  let state = started.state
  for (let i = 0; i < 80 && state.outcome === 'ongoing'; i++) {
    const res = resolveBossHit(db, bus, user.id, {
      correct: true,
      drill: drillLog(true),
      now: Date.now(),
      rand: () => 0.5,
    })
    expect(res.ok).toBe(true)
    state = res.state!
  }
  expect(state.outcome).toBe('won')
  sqlite.close()
})

test('active map rooms grant bonuses, unlocks and trophies', () => {
  const { db, bus, user, sqlite } = setup()
  buildActiveRoom(db, bus, user.id, {
    typeId: 'training_yard',
    x: 4,
    y: 0,
    door: { orientation: 'h', x: 5, y: 3 },
  })
  expect(heroLevelCap(db, user.id)).toBeGreaterThan(10)
  buildActiveRoom(db, bus, user.id, {
    typeId: 'kitchen',
    x: 7,
    y: 3,
    door: { orientation: 'v', x: 7, y: 4 },
  })
  buildActiveRoom(db, bus, user.id, {
    typeId: 'trophy_hall',
    x: 4,
    y: 6,
    door: { orientation: 'h', x: 5, y: 6 },
  })

  addItems(db, user.id, 'cooked_trout', 2)
  addItems(db, user.id, 'coins', 100)
  const now = Date.now()
  const queued = postQuest(db, bus, user.id, {
    kind: 'gather',
    region: 'greenwold',
    target: 'oak_log',
    difficulty: 1,
    duration: 'quick',
    party: 'locals',
    heroIds: [],
    purse: 20,
    feast: true,
    now,
  })
  expect(queued.ok).toBe(true)

  const heroes = recruitParty(db, bus, user.id)
  const started = startBossFight(db, bus, user.id, {
    bossId: 'slime',
    contract: 'standard',
    heroIds: heroes,
    now,
    rand: () => 0.5,
  })
  if (!started.ok) throw new Error(started.error)
  let state = started.state
  for (let i = 0; i < 80 && state.outcome === 'ongoing'; i++) {
    const res = resolveBossHit(db, bus, user.id, {
      correct: true,
      drill: drillLog(true),
      now,
      rand: () => 0.5,
    })
    state = res.state!
  }
  expect(state.outcome).toBe('won')
  expect(hallView(db, user.id).trophies.some((t) => t.item === 'trophy_slime')).toBe(true)
  sqlite.close()
})

test('Boss Gate opens the weekly contract and grants a title', () => {
  const { db, bus, user, sqlite } = setup()
  buildActiveRoom(db, bus, user.id, {
    typeId: 'boss_gate',
    x: 1,
    y: 3,
    door: { orientation: 'v', x: 4, y: 4 },
  })
  const weekly = weeklyContract(db, user.id, Date.now())
  expect(weekly.unlocked).toBe(true)
  expect(weekly.bossId).toBeTruthy()
  expect(weekly.contractId).toBeTruthy()
  const cleared = recordWeeklyClear({
    db,
    userId: user.id,
    now: Date.now(),
    bossId: weekly.bossId,
    contractId: weekly.contractId,
    turns: 5,
  })
  expect(cleared?.newBest).toBe(true)
  expect(cleared?.title).toBe(weekly.title)
  const again = recordWeeklyClear({
    db,
    userId: user.id,
    now: Date.now(),
    bossId: weekly.bossId,
    contractId: weekly.contractId,
    turns: 7,
  })
  expect(again?.newBest).toBe(false)
  sqlite.close()
})

test('all six class kits resolve in the boss combat engine', () => {
  const { sqlite } = openDb(':memory:')
  const inputs = CLASSES.map((c, i) => ({
    id: toHeroId(`h${i}`),
    name: c.name,
    classId: c.id,
    level: 5,
    personality: 'bold',
    palette: 'amber',
    talents: c.defaultBuild,
    hp: null,
    gear: [],
  }))
  const fight = createFight({
    bossId: 'dragon',
    contract: 'standard',
    heroes: inputs,
    synergy: partySynergy(CLASSES.map((c) => c.id)),
    powerBonus: 0,
    potionId: null,
    now: 0,
  })
  const hooks = { rand: () => 0.5 }
  let state = advanceAutomatic(fight, hooks)
  for (let i = 0; i < 80 && state.outcome === 'ongoing'; i++) {
    state = resolveHeroTurn(state, i % 7 !== 3, hooks)
  }
  expect(state.log.length).toBeGreaterThan(0)
  expect(state.heroes.every((h) => h.hp >= 0 && h.hp <= h.maxHp)).toBe(true)
  expect(['won', 'lost', 'ongoing']).toContain(state.outcome)
  sqlite.close()
})

test('the map is unbounded so rooms can be built at any coordinates', () => {
  const { db, bus, user, sqlite } = setup()
  addItems(db, user.id, 'plank', 100)
  const room = addMapRoom(db, bus, user.id, { typeId: 'shop', x: -12, y: -8, w: 2, h: 2 })
  expect(room.ok).toBe(true)
  for (let y = -8; y < -6; y++) {
    for (let x = -12; x < -10; x++) expect(buildMapFloor(db, bus, user.id, x, y).ok).toBe(true)
  }
  const edges = [
    ['h', -12, -8],
    ['h', -11, -8],
    ['h', -12, -6],
    ['h', -11, -6],
    ['v', -12, -8],
    ['v', -12, -7],
    ['v', -10, -8],
    ['v', -10, -7],
  ] as const
  for (const [orientation, x, y] of edges) {
    expect(buildMapEdge(db, bus, user.id, { orientation, x, y, kind: 'wall' }).ok).toBe(true)
  }
  expect(hallView(db, user.id).map.rooms.some((r) => r.typeId === 'shop' && r.x === -12)).toBe(true)
  sqlite.close()
})

test('rooms can be selected by label changes and removed except the main hall', () => {
  const { db, bus, user, sqlite } = setup()
  const room = addMapRoom(db, bus, user.id, { typeId: 'shop', x: 10, y: 0, w: 3, h: 3 })
  if (!room.ok) throw new Error(room.error)
  expect(relabelMapRoom(db, user.id, { roomId: room.roomId, typeId: 'vault' }).ok).toBe(true)
  expect(hallView(db, user.id).map.rooms.find((r) => r.id === room.roomId)?.typeId).toBe('vault')
  expect(relabelMapRoom(db, user.id, { roomId: room.roomId, typeId: 'great_hall' }).ok).toBe(false)
  const main = hallView(db, user.id).map.rooms.find((r) => r.typeId === 'great_hall')!
  expect(deleteMapRoom(db, bus, user.id, main.id).ok).toBe(false)
  expect(deleteMapRoom(db, bus, user.id, room.roomId).ok).toBe(true)
  expect(hallView(db, user.id).map.rooms.length).toBe(1)
  sqlite.close()
})

test('destroying map parts refunds the planks', () => {
  const { db, bus, user, sqlite } = setup()
  addItems(db, user.id, 'plank', 20)
  const room = addMapRoom(db, bus, user.id, { typeId: 'shop', x: 0, y: 0, w: 2, h: 2 })
  if (!room.ok) throw new Error(room.error)
  expect(buildMapFloor(db, bus, user.id, 0, 0).ok).toBe(true)
  expect(getItemCount(db, user.id, 'plank')).toBe(19)
  expect(buildMapFloor(db, bus, user.id, 0, 0).ok).toBe(true)
  expect(getItemCount(db, user.id, 'plank')).toBe(20)
  expect(cycleMapEdge(db, bus, user.id, { orientation: 'h', x: 0, y: 0 }).ok).toBe(true)
  expect(getItemCount(db, user.id, 'plank')).toBe(19)
  expect(cycleMapEdge(db, bus, user.id, { orientation: 'h', x: 0, y: 0 }).ok).toBe(true)
  expect(cycleMapEdge(db, bus, user.id, { orientation: 'h', x: 0, y: 0 }).ok).toBe(true)
  expect(getItemCount(db, user.id, 'plank')).toBe(20)
  expect(deleteMapRoom(db, bus, user.id, room.roomId).ok).toBe(true)
  sqlite.close()
})

test('unlabeled rooms stay inactive and report the missing name', () => {
  const { db, bus, user, sqlite } = setup()
  addItems(db, user.id, 'plank', 100)
  const room = addMapRoom(db, bus, user.id, { typeId: '', x: 7, y: 3, w: 2, h: 2 })
  if (!room.ok) throw new Error(room.error)
  for (let y = 3; y < 5; y++) {
    for (let x = 7; x < 9; x++) expect(buildMapFloor(db, bus, user.id, x, y).ok).toBe(true)
  }
  const edges = [
    ['h', 7, 3],
    ['h', 8, 3],
    ['h', 7, 5],
    ['h', 8, 5],
    ['v', 9, 3],
    ['v', 9, 4],
  ] as const
  for (const [orientation, x, y] of edges) {
    expect(buildMapEdge(db, bus, user.id, { orientation, x, y, kind: 'wall' }).ok).toBe(true)
  }
  expect(buildMapEdge(db, bus, user.id, { orientation: 'v', x: 7, y: 3, kind: 'door' }).ok).toBe(
    true,
  )
  const view = hallView(db, user.id).map.rooms.find((r) => r.id === room.roomId)!
  expect(view.name).toBe('Unlabeled room')
  expect(view.active).toBe(false)
  expect(relabelMapRoom(db, user.id, { roomId: room.roomId, typeId: 'shop' }).ok).toBe(true)
  expect(hallView(db, user.id).map.rooms.find((r) => r.id === room.roomId)?.active).toBe(true)
  sqlite.close()
})

test('removing a room refunds floors and unique edges but keeps shared walls', () => {
  const { db, bus, user, sqlite } = setup()
  addItems(db, user.id, 'plank', 30)
  const room = addMapRoom(db, bus, user.id, { typeId: 'shop', x: 7, y: 3, w: 2, h: 2 })
  if (!room.ok) throw new Error(room.error)
  for (let y = 3; y < 5; y++) {
    for (let x = 7; x < 9; x++) expect(buildMapFloor(db, bus, user.id, x, y).ok).toBe(true)
  }
  const edges = [
    ['h', 7, 3],
    ['h', 8, 3],
    ['h', 7, 5],
    ['h', 8, 5],
    ['v', 9, 3],
    ['v', 9, 4],
  ] as const
  for (const [orientation, x, y] of edges) {
    expect(buildMapEdge(db, bus, user.id, { orientation, x, y, kind: 'wall' }).ok).toBe(true)
  }
  expect(getItemCount(db, user.id, 'plank')).toBe(20)
  expect(deleteMapRoom(db, bus, user.id, room.roomId).ok).toBe(true)
  expect(getItemCount(db, user.id, 'plank')).toBe(30)
  const main = hallView(db, user.id).map
  expect(main.edges['v:7:4']).toBe('wall')
  expect(main.edges['v:7:3']).toBeDefined()
  sqlite.close()
})
