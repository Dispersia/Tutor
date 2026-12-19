import { contractOf } from '../combat'
import { classOf } from './classes.data'
import { bossOf } from './bosses.data'
import { heroStats } from './heroes'
import type { PassiveDef } from './types'
import type {
  BossCombatant,
  BossDef,
  BossFightState,
  CombatStatus,
  HeroCombatant,
  HeroInput,
  HeroStats,
  PartySynergy,
  TurnActor,
  TurnLogEntry,
} from './types'

export interface CombatHooks {
  rand: () => number
  autoEat?: (hero: HeroCombatant) => { item: string; heal: number } | null
}

function newStatus(): CombatStatus {
  return {
    shield: 0,
    taunt: 0,
    evade: 0,
    stun: 0,
    slow: 0,
    armourShred: 0,
    poison: 0,
    regen: 0,
    haste: 0,
    attackPct: 0,
    defencePct: 0,
    telegraph: 0,
  }
}

function effectiveSpeed(c: HeroCombatant | BossCombatant): number {
  const haste = c.kind === 'hero' ? c.haste : 0
  let speed = c.speed * (1 + haste)
  if (c.status.slow > 0) speed *= 0.65
  if (c.status.haste > 0) speed *= 1.15
  return Math.max(1, speed)
}

export function ctbCost(c: HeroCombatant | BossCombatant): number {
  return 1000 / effectiveSpeed(c)
}

export function aliveHeroes(state: BossFightState): HeroCombatant[] {
  return state.heroes.filter((h) => h.hp > 0)
}

export function nextActor(state: BossFightState): TurnActor | undefined {
  const alive: (HeroCombatant | BossCombatant)[] =
    state.boss.hp > 0 ? [...aliveHeroes(state), state.boss] : [...aliveHeroes(state)]
  if (!alive.length) return undefined
  const pick = alive.reduce((best, c) =>
    c.at < best.at || (c.at === best.at && c.kind === 'hero' && best.kind === 'boss') ? c : best,
  )
  return { actor: pick, isHero: pick.kind === 'hero' }
}

export interface PreviewTurn {
  actorId: string
  kind: 'hero' | 'boss'
  name: string
  icon: string
  at: number
}

interface SimItem {
  id: string
  kind: 'hero' | 'boss'
  name: string
  icon: string
  at: number
  cost: number
}

function heroSim(h: HeroCombatant): SimItem {
  return {
    id: h.heroId as string,
    kind: 'hero',
    name: h.name,
    icon: classOf(h.classId).icon,
    at: h.at,
    cost: ctbCost(h),
  }
}

function bossSim(boss: BossCombatant): SimItem {
  return {
    id: 'boss',
    kind: 'boss',
    name: boss.name,
    icon: boss.icon,
    at: boss.at,
    cost: ctbCost(boss),
  }
}

function simItems(fightState: BossFightState): SimItem[] {
  const heroes = aliveHeroes(fightState).map(heroSim)
  return fightState.boss.hp > 0 ? [...heroes, bossSim(fightState.boss)] : heroes
}

function nextSim(items: SimItem[]): SimItem {
  return items.reduce((best, c) =>
    c.at < best.at || (c.at === best.at && c.kind === 'hero' && best.kind === 'boss') ? c : best,
  )
}

export function previewTurns(state: BossFightState, count = 6): PreviewTurn[] {
  const items = simItems(state)
  const out: PreviewTurn[] = []
  for (let i = 0; i < count && items.length; i++) {
    const pick = nextSim(items)
    out.push({ actorId: pick.id, kind: pick.kind, name: pick.name, icon: pick.icon, at: pick.at })
    pick.at += pick.cost
  }
  return out
}

export function addLog(state: BossFightState, entry: Omit<TurnLogEntry, 'turn'>): TurnLogEntry {
  const full: TurnLogEntry = { turn: state.turnCount, ...entry }
  state.log.push(full)
  if (state.log.length > 80) state.log.splice(0, state.log.length - 80)
  return full
}

function heroIdentity(hero: HeroInput, stats: HeroStats, hp: number): Partial<HeroCombatant> {
  return {
    kind: 'hero',
    heroId: hero.id,
    name: hero.name,
    classId: hero.classId,
    talents: hero.talents,
    palette: hero.palette,
    level: hero.level,
    hp,
    mp: stats.maxMp,
    maxHp: stats.maxHp,
    maxMp: stats.maxMp,
  }
}

function heroCombatNumbers(stats: HeroStats): Partial<HeroCombatant> {
  return {
    attack: stats.attack,
    spell: stats.spell,
    defence: stats.defence,
    resist: stats.resist,
    speed: stats.speed,
    crit: stats.crit,
    haste: stats.haste,
    mastery: stats.mastery,
    lifesteal: stats.lifesteal,
    at: 1000 / Math.max(1, stats.speed * (1 + stats.haste)),
  }
}

function heroRuntime(): Partial<HeroCombatant> {
  return {
    cooldowns: {},
    status: newStatus(),
    passiveUsed: false,
    reviveUsed: false,
    regenLeft: 0,
    regenPower: 0,
    poisonLeft: 0,
    poisonPower: 0,
  }
}

function createHeroCombatant(hero: HeroInput, hp: number | null): HeroCombatant {
  const stats = heroStats(hero)
  const startHp = hp === null ? stats.maxHp : Math.max(1, Math.min(stats.maxHp, hp))
  return {
    ...heroIdentity(hero, stats, startHp),
    ...heroCombatNumbers(stats),
    ...heroRuntime(),
  } as HeroCombatant
}

function createBossCombatant(def: BossDef): BossCombatant {
  return {
    kind: 'boss',
    bossId: def.id,
    name: def.name,
    icon: def.icon,
    hp: def.hp,
    maxHp: def.hp,
    attack: def.attack,
    defence: def.defence,
    speed: def.speed,
    at: 1000 / Math.max(1, def.speed),
    enrage: 0,
    phase: 1,
    frenzied: false,
    poison: 0,
    poisonTurns: 0,
    status: newStatus(),
  }
}

export interface FightStartInput {
  bossId: string
  contract: string
  heroes: HeroInput[]
  synergy: PartySynergy
  powerBonus: number
  potionId: string | null
  now: number
}

function logFightStart(state: BossFightState, name: string): void {
  const text = `${state.synergy.name}: ${state.synergy.description}`
  addLog(state, { actor: 'system', actorKind: 'system', name, text })
}

export function createFight(input: FightStartInput): BossFightState {
  const def = bossOf(input.bossId)!
  const state: BossFightState = {
    boss: createBossCombatant(def),
    heroes: input.heroes.map((h) => createHeroCombatant(h, h.hp)),
    combo: input.synergy.effects.startingCombo ?? 0,
    turnCount: 0,
    synergy: input.synergy,
    contract: input.contract,
    powerBonus: input.powerBonus,
    potionId: input.potionId,
    foodEaten: 0,
    startedAt: input.now,
    log: [],
    outcome: 'ongoing',
  }
  applySynergyStats(state)
  logFightStart(state, def.name)
  return state
}

function applySynergyStats(state: BossFightState): void {
  const effects = state.synergy.effects
  for (const hero of state.heroes) {
    const dmg = (1 + (effects.damagePct ?? 0)) * (1 + state.powerBonus)
    hero.attack = Math.round(hero.attack * dmg)
    hero.spell = Math.round(hero.spell * dmg)
    hero.defence = Math.round(hero.defence * (1 + (effects.armourPct ?? 0)))
    hero.crit = Math.min(0.9, hero.crit + (effects.critBonus ?? 0))
  }
}

export function heroDefence(state: BossFightState, hero: HeroCombatant): number {
  const classDef = classOf(hero.classId)
  const passive = classDef.passives.find((p) => p.id === hero.talents.passive)
  let def = hero.defence * (1 + hero.status.defencePct)
  if (passive?.effect.kind === 'armourScaling') {
    const missing = 1 - hero.hp / hero.maxHp
    def *= 1 + passive.effect.value * Math.max(0, Math.min(1, missing))
  }
  return Math.max(0, def)
}

export function mitigation(defence: number): number {
  return 100 / (100 + Math.max(0, defence) * 7)
}

export function heroPower(hero: HeroCombatant): number {
  const classDef = classOf(hero.classId)
  const base = classDef.style === 'magic' ? hero.spell : hero.attack
  return Math.max(1, base * (1 + hero.mastery) * (1 + hero.status.attackPct))
}

export function bossPower(state: BossFightState): number {
  const boss = state.boss
  const contract = contractOf(state.contract)
  const enrage = 1 + Math.min(3, boss.enrage) * 0.25
  return boss.attack * (1 + boss.status.attackPct) * enrage * contract.damageMult
}

export function weakBonusFor(state: BossFightState, hero: HeroCombatant, extraWeak = 0): number {
  const def = bossOf(state.boss.bossId)
  const classDef = classOf(hero.classId)
  if (!def || def.weakTo !== classDef.style) return 0
  const passive = classDef.passives.find((p) => p.id === hero.talents.passive)
  const mastery = passive?.effect.kind === 'weaknessDamage' ? passive.effect.value : 0
  const synergy = state.synergy.effects.elementalPct ?? 0
  return 0.25 + extraWeak + mastery + synergy
}

export interface DamageRoll {
  amount: number
  crit: boolean
  weak: boolean
  weakBonus: number
}

export function rollDamage(req: {
  power: number
  skillPower: number
  boss: BossCombatant
  crit: number
  critBonus?: number
  weakBonus: number
  rand: () => number
}): DamageRoll {
  let raw = req.power * req.skillPower
  const weak = req.weakBonus > 0
  if (weak) raw *= 1 + req.weakBonus
  const critChance = Math.min(0.95, req.crit + (req.critBonus ?? 0))
  const crit = req.rand() < critChance
  if (crit) raw *= 1.5
  const shred = Math.min(0.8, req.boss.status.armourShred)
  const defense = req.boss.defence * (1 - shred)
  const amount = Math.max(1, Math.round(raw * mitigation(defense)))
  return { amount, crit, weak, weakBonus: req.weakBonus }
}

export function applyHeroDamage(hero: HeroCombatant, amount: number): number {
  let left = amount
  if (hero.status.shield > 0) {
    const absorbed = Math.min(hero.status.shield, left)
    hero.status.shield -= absorbed
    left -= absorbed
  }
  hero.hp = Math.max(0, hero.hp - left)
  return left
}

export function applyEat(state: BossFightState, hero: HeroCombatant, hooks: CombatHooks): number {
  if (!hooks.autoEat || hero.hp <= 0) return 0
  const ratio = hero.hp / hero.maxHp
  if (ratio >= 0.5) return 0
  const eaten = hooks.autoEat(hero)
  if (!eaten) return 0
  const healed = Math.min(hero.maxHp - hero.hp, eaten.heal)
  hero.hp += healed
  state.foodEaten += 1
  return healed
}

export function secondWind(state: BossFightState, hero: HeroCombatant): number {
  if (hero.passiveUsed || hero.hp <= 0) return 0
  const classDef = classOf(hero.classId)
  const passive = classDef.passives.find((p) => p.id === hero.talents.passive)
  if (passive?.effect.kind !== 'secondWind') return 0
  if (hero.hp / hero.maxHp >= 0.3) return 0
  hero.passiveUsed = true
  const healed = Math.min(hero.maxHp - hero.hp, Math.round(hero.maxHp * passive.effect.value))
  hero.hp += healed
  return healed
}

export function mpCostFor(hero: HeroCombatant, baseCost: number): number {
  const classDef = classOf(hero.classId)
  const passive = classDef.passives.find((p) => p.id === hero.talents.passive)
  const cut = passive?.effect.kind === 'mpCost' ? passive.effect.value : 0
  return Math.max(0, Math.round(baseCost * (1 - cut)))
}

function heroPassive(hero: HeroCombatant): PassiveDef | undefined {
  return classOf(hero.classId).passives.find((p) => p.id === hero.talents.passive)
}

export function passiveValue(hero: HeroCombatant, kind: PassiveDef['effect']['kind']): number {
  const passive = heroPassive(hero)
  return passive?.effect.kind === kind ? passive.effect.value : 0
}

export function lowestAlly(
  state: BossFightState,
): { hero: HeroCombatant; ratio: number } | undefined {
  const alive = aliveHeroes(state)
  if (!alive.length) return undefined
  const hero = alive.reduce((worst, h) => (h.hp / h.maxHp < worst.hp / worst.maxHp ? h : worst))
  return { hero, ratio: hero.hp / hero.maxHp }
}
