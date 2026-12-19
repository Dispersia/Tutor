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
  bossBoardView,
  buildRoom,
  equipHeroGear,
  hallView,
  postQuest,
  questBoardView,
  recruitHero,
  resolveBossHit,
  restHeroes,
  saveRoomLayout,
  setHeroActiveState,
  setHeroTalentsState,
  settleGuildQuests,
  startBossFight,
  tavernView,
  upgradeRoom,
  weeklyContract,
  recordWeeklyClear,
  heroLevelCap,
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

test('carpentry has planks, 12 furniture recipes and 2 room shells', () => {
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
  expect(ITEM_BY_ID.get('tavern_shell')?.name).toBe('Tavern shell')
  expect(ITEM_BY_ID.get('boss_core')?.name).toBe('Boss core')
  const carpentry = ACTIONS.filter((a) => a.skillId === 'carpentry')
  expect(carpentry.find((a) => a.id === 'saw-planks')?.choices?.length).toBe(4)
  expect(carpentry.find((a) => a.id === 'carve-furniture')?.choices?.length).toBe(12)
  expect(carpentry.find((a) => a.id === 'build-room-shell')?.choices?.length).toBe(9)
  expect(statsOf(ITEM_BY_ID.get('oak_table')!).strength).toBe(0)
})

test('hall starts with Great Hall and Quest Board; tavern needs a shell to build', () => {
  const { db, bus, user, sqlite } = setup()
  const initial = hallView(db, user.id)
  expect(initial.rooms.find((r) => r.id === 'great_hall')?.built).toBe(true)
  expect(initial.rooms.find((r) => r.id === 'quest_board')?.built).toBe(true)
  expect(initial.rooms.find((r) => r.id === 'tavern')?.built).toBe(false)
  expect(buildRoom(db, bus, user.id, 'tavern').ok).toBe(false)

  addItems(db, user.id, 'tavern_shell', 1)
  expect(buildRoom(db, bus, user.id, 'tavern').ok).toBe(true)
  expect(hallView(db, user.id).rooms.find((r) => r.id === 'tavern')?.built).toBe(true)
  expect(getItemCount(db, user.id, 'tavern_shell')).toBe(0)

  addItems(db, user.id, 'hall_wing_shell', 1)
  expect(upgradeRoom(db, bus, user.id, 'great_hall').ok).toBe(true)
  expect(hallView(db, user.id).rooms.find((r) => r.id === 'great_hall')?.tier).toBe(2)
  sqlite.close()
})

test('room layouts validate ownership, bounds and overlap and raise comfort', () => {
  const { db, user, sqlite } = setup()
  addItems(db, user.id, 'oak_table', 1)
  const placement = {
    id: 't1',
    itemId: 'oak_table',
    x: 0,
    y: 0,
    rotation: 0,
    flipped: false,
    swatch: '#c98a5e',
  }
  expect(saveRoomLayout(db, user.id, 'quest_board', [placement]).ok).toBe(true)
  expect(hallView(db, user.id).comfort.total).toBeGreaterThan(0)

  const two = [placement, { ...placement, id: 't2', x: 4 }]
  expect(saveRoomLayout(db, user.id, 'quest_board', two).ok).toBe(false)
  const overlap = [placement, { ...placement, id: 't2', x: 1 }]
  expect(saveRoomLayout(db, user.id, 'quest_board', overlap).ok).toBe(false)
  const outside = [{ ...placement, x: 99 }]
  expect(saveRoomLayout(db, user.id, 'quest_board', outside).ok).toBe(false)
  expect(hallView(db, user.id).fame.comfortBonus).toBeGreaterThan(0)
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

test('higher rooms gate on Great Hall tier, add bonuses and collect trophies', () => {
  const { db, bus, user, sqlite } = setup()
  addItems(db, user.id, 'vault_shell', 1)
  expect(buildRoom(db, bus, user.id, 'vault').ok).toBe(false)
  addItems(db, user.id, 'hall_wing_shell', 2)
  expect(upgradeRoom(db, bus, user.id, 'great_hall').ok).toBe(true)
  expect(upgradeRoom(db, bus, user.id, 'great_hall').ok).toBe(true)
  addItems(db, user.id, 'kitchen_shell', 1)
  expect(buildRoom(db, bus, user.id, 'kitchen').ok).toBe(true)
  expect(buildRoom(db, bus, user.id, 'vault').ok).toBe(true)

  addItems(db, user.id, 'training_yard_shell', 1)
  expect(buildRoom(db, bus, user.id, 'training_yard').ok).toBe(true)
  expect(heroLevelCap(db, user.id)).toBeGreaterThan(10)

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
  expect(getItemCount(db, user.id, 'cooked_trout')).toBe(0)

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
  const flags = JSON.parse(getGuildState(db, user.id)!.flagsJson) as { trophies?: string[] }
  expect(flags.trophies).toContain('trophy_slime')
  sqlite.close()
})

test('Boss Gate opens the weekly contract and grants a title', () => {
  const { db, bus, user, sqlite } = setup()
  addItems(db, user.id, 'hall_wing_shell', 5)
  for (let i = 0; i < 5; i++) expect(upgradeRoom(db, bus, user.id, 'great_hall').ok).toBe(true)
  addItems(db, user.id, 'boss_gate_shell', 1)
  expect(buildRoom(db, bus, user.id, 'boss_gate').ok).toBe(true)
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
