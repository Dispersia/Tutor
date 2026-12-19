import { bossOf } from './bosses.data'
import {
  addLog,
  aliveHeroes,
  applyEat,
  applyHeroDamage,
  bossPower,
  ctbCost,
  heroDefence,
  mitigation,
  nextActor,
  secondWind,
  type CombatHooks,
} from './combatCore'
import type { BossDef, BossFightState, BossMoveDef, HeroCombatant } from './types'

function applyPhase(state: BossFightState, def: BossDef, index: number): void {
  const threshold = def.phases[index]!
  const boss = state.boss
  boss.phase += 1
  boss.attack = Math.max(1, Math.round(boss.attack * (1 + threshold.damagePct)))
  boss.defence = Math.max(0, Math.round(boss.defence * (1 + threshold.defencePct)))
  addLog(state, {
    actor: 'boss',
    actorKind: 'boss',
    name: boss.name,
    text: `${threshold.name}: ${threshold.text}`,
  })
}

function triggerFrenzy(state: BossFightState, def: BossDef): void {
  const boss = state.boss
  if (boss.frenzied || boss.hp <= 0 || boss.hp > boss.maxHp * def.frenzyAt) return
  boss.frenzied = true
  boss.attack = Math.max(1, Math.round(boss.attack * 1.25))
  addLog(state, {
    actor: 'boss',
    actorKind: 'boss',
    name: boss.name,
    text: `${boss.name} is frenzied! Blows land 25% harder.`,
  })
}

export function applyPhases(state: BossFightState): void {
  const def = bossOf(state.boss.bossId)
  if (!def) return
  while (state.boss.hp > 0 && state.boss.phase - 1 < def.phases.length) {
    const threshold = def.phases[state.boss.phase - 1]!
    if (state.boss.hp > state.boss.maxHp * threshold.at) break
    applyPhase(state, def, state.boss.phase - 1)
  }
  triggerFrenzy(state, def)
}

export function checkOutcome(state: BossFightState): void {
  if (state.boss.hp <= 0) {
    state.outcome = 'won'
    addLog(state, {
      actor: 'system',
      actorKind: 'system',
      name: state.boss.name,
      text: `${state.boss.name} falls. Victory!`,
    })
    return
  }
  if (aliveHeroes(state).length > 0) return
  state.outcome = 'lost'
  addLog(state, {
    actor: 'system',
    actorKind: 'system',
    name: state.boss.name,
    text: 'The party falls. Heroes will recover at the tavern.',
  })
}

function pickMove(state: BossFightState, hooks: CombatHooks): BossMoveDef {
  const def = bossOf(state.boss.bossId)!
  const moves = def.moves.filter((m) => m.minPhase <= state.boss.phase)
  const total = moves.reduce((n, m) => n + m.weight, 0)
  let r = hooks.rand() * total
  for (const move of moves) {
    r -= move.weight
    if (r < 0) return move
  }
  return moves[moves.length - 1]!
}

function pickBossTarget(state: BossFightState, hooks: CombatHooks): HeroCombatant | undefined {
  const alive = aliveHeroes(state)
  if (!alive.length) return undefined
  const taunter = alive.find((h) => h.status.taunt > 0)
  if (taunter) {
    taunter.status.taunt = Math.max(0, taunter.status.taunt - 1)
    return taunter
  }
  return alive[Math.floor(hooks.rand() * alive.length) % alive.length]!
}

function evadeHit(state: BossFightState, hero: HeroCombatant): void {
  hero.status.evade -= 1
  addLog(state, {
    actor: hero.heroId,
    actorKind: 'hero',
    name: hero.name,
    text: `${hero.name} evades the blow.`,
  })
}

function logHeal(state: BossFightState, hero: HeroCombatant, healed: number): void {
  addLog(state, {
    actor: hero.heroId,
    actorKind: 'hero',
    name: hero.name,
    text: `Second Wind heals ${hero.name} for ${healed}.`,
    heal: healed,
  })
}

function logEat(state: BossFightState, hero: HeroCombatant, ate: number): void {
  addLog(state, {
    actor: hero.heroId,
    actorKind: 'hero',
    name: hero.name,
    text: `${hero.name} eats and recovers ${ate} HP.`,
    heal: ate,
  })
}

function logFall(state: BossFightState, hero: HeroCombatant): void {
  addLog(state, {
    actor: hero.heroId,
    actorKind: 'hero',
    name: hero.name,
    text: `${hero.name} falls!`,
  })
}

function postHit(state: BossFightState, hero: HeroCombatant, hooks: CombatHooks): void {
  const healed = secondWind(state, hero)
  if (healed > 0) logHeal(state, hero, healed)
  const ate = applyEat(state, hero, hooks)
  if (ate > 0) logEat(state, hero, ate)
  if (hero.hp <= 0) logFall(state, hero)
}

function hitHero(
  state: BossFightState,
  hero: HeroCombatant,
  movePower: number,
  hooks: CombatHooks,
): void {
  if (hero.status.evade > 0) return evadeHit(state, hero)
  const raw = bossPower(state) * movePower * (0.9 + hooks.rand() * 0.2)
  const amount = Math.max(1, Math.round(raw * mitigation(heroDefence(state, hero))))
  const lost = applyHeroDamage(hero, amount)
  addLog(state, {
    actor: 'boss',
    actorKind: 'boss',
    name: state.boss.name,
    text: `${hero.name} takes ${lost} damage.`,
    damage: lost,
  })
  postHit(state, hero, hooks)
}

function resolveBuff(state: BossFightState, boss: BossFightState['boss'], move: BossMoveDef): void {
  boss.status.attackPct = Math.min(1, boss.status.attackPct + 0.15)
  addLog(state, {
    actor: 'boss',
    actorKind: 'boss',
    name: boss.name,
    text: `${boss.name} uses ${move.name} and grows stronger.`,
  })
}

function stunnedTurn(state: BossFightState): boolean {
  const boss = state.boss
  if (boss.status.stun <= 0) return false
  boss.status.stun -= 1
  addLog(state, {
    actor: 'boss',
    actorKind: 'boss',
    name: boss.name,
    text: `${boss.name} is stunned and loses its turn.`,
  })
  return true
}

function applyBossMove(state: BossFightState, move: BossMoveDef, hooks: CombatHooks): void {
  if (move.kind === 'buff') return resolveBuff(state, state.boss, move)
  const targets = move.kind === 'all' ? aliveHeroes(state) : [pickBossTarget(state, hooks)]
  for (const target of targets)
    if (target && target.hp > 0) hitHero(state, target, move.power, hooks)
  addLog(state, {
    actor: 'boss',
    actorKind: 'boss',
    name: state.boss.name,
    text: `${state.boss.name} uses ${move.name}.`,
  })
}

function tickBossPoison(state: BossFightState): boolean {
  const boss = state.boss
  const turns = boss.poisonTurns ?? 0
  if (turns <= 0 || boss.hp <= 0 || !(boss.poison > 0)) return false
  boss.hp = Math.max(0, boss.hp - boss.poison)
  boss.poisonTurns = turns - 1
  addLog(state, {
    actor: 'boss',
    actorKind: 'boss',
    name: boss.name,
    text: `${boss.name} takes ${boss.poison} poison damage.`,
    damage: boss.poison,
  })
  return boss.hp <= 0
}

function resolveBossTurn(state: BossFightState, hooks: CombatHooks): void {
  const boss = state.boss
  const move = pickMove(state, hooks)
  boss.at += ctbCost(boss)
  if (tickBossPoison(state)) return
  if (stunnedTurn(state)) return
  if (boss.status.slow > 0) boss.status.slow -= 1
  applyBossMove(state, move, hooks)
}

export function advanceBossTurns(state: BossFightState, hooks: CombatHooks): BossFightState {
  let guard = 0
  while (state.outcome === 'ongoing' && guard < 12) {
    const actor = nextActor(state)
    if (!actor || actor.isHero) break
    state.turnCount += 1
    resolveBossTurn(state, hooks)
    applyPhases(state)
    checkOutcome(state)
    guard += 1
  }
  return state
}

export function advanceAutomatic(state: BossFightState, hooks: CombatHooks): BossFightState {
  return advanceBossTurns(state, hooks)
}
