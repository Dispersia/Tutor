import type { HeroId, UserId } from '../ids'
import {
  clearBossEncounter,
  getBossEncounter,
  getGuildState,
  getHero,
  listHeroes,
  saveHero,
  upsertBossEncounter,
} from '../db/repo'
import type { Db } from '../db/client'
import { inTransaction } from '../db/repo/helpers'
import type { EventBus } from '../events'
import {
  BOSSES,
  addLog,
  advanceAutomatic,
  bossOf,
  chooseHeroAction,
  createFight,
  nextActor,
  partySynergy,
  previewTurns,
  resolveHeroTurn,
  type BossFightState,
  type HeroCombatant,
  type HeroInput,
} from '../game/guild'
import { CONTRACTS, contractOf, type CombatDrillLog } from '../game/combat'
import {
  effectiveFame,
  ensureGuild,
  guildRoomStates,
  parseFlags,
  roomBuilt,
  totalComfort,
} from './guild'
import { bossHooks, bestPotion, finishBossFight, raisePartyMaxHp } from './guildBossReward'
import { weeklyContract } from './guildWeekly'
import { heroInputOf, heroOnQuestIds } from './guildHeroes'
import { consumeItems } from './items'

function parseState(json: string): BossFightState | null {
  try {
    const parsed = JSON.parse(json) as BossFightState
    return parsed && typeof parsed === 'object' && parsed.boss ? parsed : null
  } catch {
    return null
  }
}

function parseHistory(json: string): CombatDrillLog[] {
  try {
    const parsed = JSON.parse(json) as unknown
    return Array.isArray(parsed) ? (parsed as CombatDrillLog[]) : []
  } catch {
    return []
  }
}

function bossUnlocked(
  def: (typeof BOSSES)[number],
  fame: number,
  flags: ReturnType<typeof parseFlags>,
): string | undefined {
  if (def.requires.fame && fame < def.requires.fame) return `needs ${def.requires.fame} fame`
  if (def.requires.rumour && flags[def.requires.rumour] !== true) return 'needs a rumour'
  if (def.requires.bossId && !(flags.bossKills?.[def.requires.bossId] ?? 0)) {
    return `defeat ${bossOf(def.requires.bossId)?.name ?? def.requires.bossId} first`
  }
  return undefined
}

function regionName(id: string): string {
  const names: Record<string, string> = {
    greenwold: 'Greenwold',
    whisperwood: 'Whisperwood',
    emberfall: 'Emberfall',
  }
  return names[id] ?? id
}

function bossLadder(db: Db, userId: UserId) {
  ensureGuild(db, userId)
  const state = getGuildState(db, userId)!
  const flags = parseFlags(state.flagsJson)
  const fame = effectiveFame(state.fame, totalComfort(guildRoomStates(db, userId)))
  return BOSSES.map((def) => {
    const lock = bossUnlocked(def, fame, flags)
    return {
      ...def,
      regionName: regionName(def.region),
      unlocked: lock === undefined,
      lockReason: lock ?? null,
      kills: flags.bossKills?.[def.id] ?? 0,
    }
  })
}

function partyHeroRow(row: ReturnType<typeof listHeroes>[number], onQuest: boolean, now: number) {
  const status = onQuest ? 'quest' : row.recoveryEndsAt > now ? 'recovering' : 'idle'
  return {
    id: row.id,
    name: row.name,
    classId: row.classId,
    level: row.level,
    active: row.active === 1,
    status,
    hp: row.hp,
    recoveryEndsAt: row.recoveryEndsAt,
  }
}

function partyHeroes(db: Db, userId: UserId, now: number) {
  const onQuest = heroOnQuestIds(db, userId, now)
  return listHeroes(db, userId).map((row) => partyHeroRow(row, onQuest.has(row.id), now))
}

function turnInfo(state: BossFightState) {
  const actor = state.outcome === 'ongoing' ? nextActor(state) : undefined
  const hero = actor?.isHero ? (actor.actor as HeroCombatant) : undefined
  return {
    actor: actor ? { kind: actor.isHero ? 'hero' : 'boss', name: actor.actor.name } : null,
    heroId: hero?.heroId ?? null,
    action: hero ? chooseHeroAction(state, hero) : null,
  }
}

function encounterView(
  enc: NonNullable<ReturnType<typeof getBossEncounter>>,
  state: BossFightState,
) {
  return {
    bossId: state.boss.bossId,
    state,
    preview: previewTurns(state),
    history: parseHistory(enc.historyJson),
    ...turnInfo(state),
  }
}

export function bossBoardView(db: Db, userId: UserId, now = Date.now()) {
  const enc = getBossEncounter(db, userId)
  const state = enc ? parseState(enc.stateJson) : null
  return {
    bosses: bossLadder(db, userId),
    contracts: CONTRACTS,
    encounter: enc && state ? encounterView(enc, state) : null,
    heroes: partyHeroes(db, userId, now),
    scouted: roomBuilt(db, userId, 'map_room'),
    weekly: weeklyContract(db, userId, now),
  }
}

function heroPartyProblem(
  row: ReturnType<typeof listHeroes>[number] | undefined,
  onQuest: Set<HeroId>,
  now: number,
): string | undefined {
  if (!row) return 'hero not found'
  if (row.active !== 1) return `${row.name} is on the bench`
  if (onQuest.has(row.id)) return `${row.name} is on a quest`
  if (row.recoveryEndsAt > now) return `${row.name} is still recovering`
  return undefined
}

function partyInputs(db: Db, userId: UserId, rawIds: HeroId[], now: number) {
  const ids = [...new Set(rawIds)]
  if (ids.length < 1 || ids.length > 3) return { ok: false as const, error: 'pick 1 to 3 heroes' }
  const onQuest = heroOnQuestIds(db, userId, now)
  const inputs: HeroInput[] = []
  for (const id of ids) {
    const row = getHero(db, userId, id)
    const problem = heroPartyProblem(row, onQuest, now)
    if (problem) return { ok: false as const, error: problem }
    inputs.push(heroInputOf(db, userId, row!))
  }
  return { ok: true as const, inputs }
}

export interface StartBossInput {
  bossId: string
  contract: string
  heroIds: HeroId[]
  now: number
  rand?: () => number
}

function startProblem(db: Db, userId: UserId, input: StartBossInput) {
  ensureGuild(db, userId)
  const def = bossOf(input.bossId)
  if (!def) return { error: 'unknown boss' }
  if (!CONTRACTS.some((c) => c.id === input.contract)) return { error: 'unknown contract' }
  if (getBossEncounter(db, userId)) return { error: 'finish or leave the current boss fight first' }
  const state = getGuildState(db, userId)!
  const fame = effectiveFame(state.fame, totalComfort(guildRoomStates(db, userId)))
  const lock = bossUnlocked(def, fame, parseFlags(state.flagsJson))
  if (lock) return { error: lock }
  return { def }
}

function startPotion(db: Db, bus: EventBus, userId: UserId, contractId: string) {
  if (contractOf(contractId).noFood) return undefined
  const potion = bestPotion(db, userId)
  if (potion?.buff) consumeItems(db, bus, userId, [{ item: potion.id, count: 1 }])
  return potion
}

function applyPotion(
  fight: BossFightState,
  party: HeroInput[],
  potion: ReturnType<typeof bestPotion>,
) {
  if (potion?.buff?.kind === 'maxHp') raisePartyMaxHp(fight, potion.buff.value)
  if (!potion) return
  const text = `${potion.name} is drunk at the start of the fight.`
  addLog(fight, { actor: 'system', actorKind: 'system', name: party[0]?.name ?? 'Party', text })
}

function fightFromStart(
  def: NonNullable<ReturnType<typeof bossOf>>,
  party: HeroInput[],
  input: StartBossInput,
  potion: ReturnType<typeof bestPotion>,
) {
  const fight = createFight({
    bossId: def.id,
    contract: input.contract,
    heroes: party,
    synergy: partySynergy(party.map((h) => h.classId)),
    powerBonus: potion?.buff?.kind === 'power' ? potion.buff.value : 0,
    potionId: potion?.id ?? null,
    now: input.now,
  })
  applyPotion(fight, party, potion)
  return fight
}

function startTx(db: Db, bus: EventBus, userId: UserId, input: StartBossInput) {
  const check = startProblem(db, userId, input)
  if ('error' in check) return { ok: false as const, error: check.error! }
  const party = partyInputs(db, userId, input.heroIds, input.now)
  if (!party.ok) return { ok: false as const, error: party.error }
  const potion = startPotion(db, bus, userId, input.contract)
  const fight = fightFromStart(check.def, party.inputs, input, potion)
  advanceAutomatic(fight, bossHooks(db, bus, userId, input.rand ?? Math.random))
  upsertBossEncounter(db, userId, {
    bossId: check.def.id,
    contract: input.contract,
    stateJson: JSON.stringify(fight),
    historyJson: '[]',
  })
  return { ok: true as const, state: fight }
}

export function startBossFight(db: Db, bus: EventBus, userId: UserId, input: StartBossInput) {
  return inTransaction(db, (tx) => startTx(tx, bus, userId, input))
}

function saveHeroHp(db: Db, userId: UserId, state: BossFightState, floorOne = false): void {
  for (const hero of state.heroes) {
    const hp = floorOne ? Math.max(1, hero.hp) : Math.max(0, hero.hp)
    saveHero(db, userId, hero.heroId, { hp })
  }
}

export interface BossHitResult {
  ok: boolean
  error?: string
  state?: BossFightState
  history?: CombatDrillLog[]
}

function persistHit(
  db: Db,
  userId: UserId,
  state: BossFightState,
  history: CombatDrillLog[],
): void {
  if (state.outcome !== 'ongoing') return
  upsertBossEncounter(db, userId, {
    bossId: state.boss.bossId,
    contract: state.contract,
    stateJson: JSON.stringify(state),
    historyJson: JSON.stringify(history),
  })
}

function hitTx(
  db: Db,
  bus: EventBus,
  userId: UserId,
  req: { correct: boolean; drill: CombatDrillLog; now: number; rand?: () => number },
) {
  const enc = getBossEncounter(db, userId)
  const state = enc ? parseState(enc.stateJson) : null
  if (!enc || !state) return { ok: false as const, error: 'no active boss fight' }
  if (state.outcome !== 'ongoing') return { ok: false as const, error: 'the boss fight is over' }
  const hooks = bossHooks(db, bus, userId, req.rand ?? Math.random)
  resolveHeroTurn(state, req.correct, hooks)
  const history = [...parseHistory(enc.historyJson), req.drill]
  saveHeroHp(db, userId, state)
  finishBossFight({ db, bus, userId, now: req.now }, state, req.rand ?? Math.random)
  persistHit(db, userId, state, history)
  return { ok: true as const, state, history }
}

export function resolveBossHit(
  db: Db,
  bus: EventBus,
  userId: UserId,
  req: { correct: boolean; drill: CombatDrillLog; now: number; rand?: () => number },
): BossHitResult {
  try {
    return inTransaction(db, (tx) => hitTx(tx, bus, userId, req))
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
}

function leaveTx(db: Db, userId: UserId) {
  const enc = getBossEncounter(db, userId)
  const state = enc ? parseState(enc.stateJson) : null
  if (state) saveHeroHp(db, userId, state, true)
  clearBossEncounter(db, userId)
  return { ok: true as const }
}

export function leaveBossFight(db: Db, userId: UserId) {
  return inTransaction(db, (tx) => leaveTx(tx, userId))
}
