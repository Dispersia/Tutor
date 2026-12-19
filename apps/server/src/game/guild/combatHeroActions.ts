import { classOf } from './classes.data'
import {
  addLog,
  ctbCost,
  heroPower,
  lowestAlly,
  mpCostFor,
  nextActor,
  passiveValue,
  rollDamage,
  weakBonusFor,
  type CombatHooks,
} from './combatCore'
import { advanceBossTurns, applyPhases, checkOutcome } from './combatBossTurns'
import { applyEncore, applySkillEffect, isDebuffed, tickSanctuaryAndRegen } from './combatEffects'
import type { BossFightState, HeroActionChoice, HeroCombatant, HeroSkillDef } from './types'

function readySkills(state: BossFightState, hero: HeroCombatant): HeroSkillDef[] {
  const classDef = classOf(hero.classId)
  return hero.talents.actives
    .map((id) => classDef.actives.find((s) => s.id === id))
    .filter((s): s is HeroSkillDef => Boolean(s))
    .filter((s) => (hero.cooldowns[s.id] ?? 0) <= 0 && hero.mp >= mpCostFor(hero, s.mpCost))
}

function findEffect(skills: HeroSkillDef[], kind: string): HeroSkillDef | undefined {
  return skills.find((s) => s.effect?.kind === kind && s.power >= 0)
}

function pickReadySkill(skills: HeroSkillDef[]): HeroSkillDef | undefined {
  return (
    findEffect(skills, 'partyShield') ??
    findEffect(skills, 'buff') ??
    findEffect(skills, 'partyEvade') ??
    findEffect(skills, 'poison') ??
    findEffect(skills, 'steal') ??
    findEffect(skills, 'highCrit') ??
    findEffect(skills, 'weakness') ??
    findEffect(skills, 'execute') ??
    findEffect(skills, 'regen') ??
    skills.find((s) => s.power > 0 && s.effect?.kind !== 'taunt') ??
    skills[0]
  )
}

function lowPrioritySkill(
  state: BossFightState,
  hero: HeroCombatant,
  skills: HeroSkillDef[],
): HeroSkillDef | undefined {
  const revive = findEffect(skills, 'revive')
  if (revive && !hero.reviveUsed && state.heroes.some((h) => h.hp <= 0)) return revive
  const low = lowestAlly(state)
  if (!low || low.ratio >= 0.6) return undefined
  return (
    findEffect(skills, 'heal') ??
    skills.find((s) => s.effect?.kind === 'partyShield' || s.effect?.kind === 'barrier')
  )
}

function controlSkill(skills: HeroSkillDef[], state: BossFightState): HeroSkillDef | undefined {
  const stun = skills.find((s) => s.effect?.kind === 'stun' || s.effect?.kind === 'sleep')
  if (stun && state.boss.status.stun <= 0) return stun
  const slow = skills.find((s) => s.effect?.kind === 'snare' || s.effect?.kind === 'delay')
  if (slow && state.boss.status.slow <= 0 && state.boss.status.stun <= 0) return slow
  return undefined
}

function evasiveSkill(hero: HeroCombatant, skills: HeroSkillDef[]): HeroSkillDef | undefined {
  const evade = findEffect(skills, 'evade')
  if (evade && hero.hp / hero.maxHp < 0.55 && hero.status.evade === 0) return evade
  const drain = findEffect(skills, 'drain')
  if (drain && hero.mp / hero.maxMp < 0.35) return drain
  return undefined
}

function tauntSkill(state: BossFightState, hero: HeroCombatant, skills: HeroSkillDef[]) {
  const taunt = findEffect(skills, 'taunt')
  const low = lowestAlly(state)
  if (!taunt || hero.status.taunt > 0 || !low || low.hero.heroId === hero.heroId) return undefined
  return low.ratio < 0.7 ? taunt : undefined
}

function chooseSkill(state: BossFightState, hero: HeroCombatant): HeroSkillDef | undefined {
  const skills = readySkills(state, hero)
  if (!skills.length) return undefined
  return (
    lowPrioritySkill(state, hero, skills) ??
    evasiveSkill(hero, skills) ??
    tauntSkill(state, hero, skills) ??
    controlSkill(skills, state) ??
    pickReadySkill(skills)
  )
}

function actionTarget(
  skill: HeroSkillDef | undefined,
  hero: HeroCombatant,
  bossName: string,
): string {
  if (!skill) return bossName
  const kind = skill.effect?.kind
  if (kind === 'taunt' || kind === 'evade' || kind === 'barrier') return hero.name
  if (kind === 'partyShield' || kind === 'buff' || kind === 'partyEvade' || kind === 'regen') {
    return 'the party'
  }
  if (kind === 'heal' || kind === 'revive') return 'an ally'
  return bossName
}

export function chooseHeroAction(state: BossFightState, hero: HeroCombatant): HeroActionChoice {
  const skill = chooseSkill(state, hero)
  if (!skill) {
    return {
      skillId: null,
      name: 'Basic Attack',
      mpCost: 0,
      description: 'A steady strike that builds Combo.',
      targetName: state.boss.name,
    }
  }
  return {
    skillId: skill.id,
    name: skill.name,
    mpCost: mpCostFor(hero, skill.mpCost),
    description: skill.description,
    targetName: actionTarget(skill, hero, state.boss.name),
  }
}

interface HitResult {
  damage: number
  crit: boolean
  weak: boolean
}

function debuffMultiplier(
  state: BossFightState,
  hero: HeroCombatant,
  skill: HeroSkillDef | undefined,
): number {
  if (!isDebuffed(state.boss)) return 1
  const execute = skill?.effect?.kind === 'execute' ? 1 + skill.effect.value : 1
  return execute * (1 + passiveValue(hero, 'opportunist'))
}

function hitParams(
  state: BossFightState,
  hero: HeroCombatant,
  skill: HeroSkillDef | undefined,
  hooks: CombatHooks,
) {
  const critBonus = skill?.effect?.kind === 'highCrit' ? skill.effect.value : 0
  const extraWeak = skill?.effect?.kind === 'weakness' ? skill.effect.value : 0
  return {
    power: heroPower(hero),
    skillPower: (skill?.power ?? 1) * debuffMultiplier(state, hero, skill),
    boss: state.boss,
    crit: hero.crit,
    critBonus,
    weakBonus: weakBonusFor(state, hero, extraWeak),
    rand: hooks.rand,
  }
}

function rollHits(
  state: BossFightState,
  hero: HeroCombatant,
  skill: HeroSkillDef | undefined,
  hooks: CombatHooks,
) {
  const hits = skill?.hits ?? 1
  const params = hitParams(state, hero, skill, hooks)
  let damage = 0
  let crit = false
  let weak = false
  for (let i = 0; i < hits; i++) {
    const roll = rollDamage(params)
    damage += roll.amount
    crit = crit || roll.crit
    weak = weak || roll.weak
  }
  return { damage, crit, weak }
}

function strikeBoss(
  state: BossFightState,
  hero: HeroCombatant,
  skill: HeroSkillDef | undefined,
  hooks: CombatHooks,
): HitResult {
  if (skill && skill.power <= 0) return { damage: 0, crit: false, weak: false }
  const hit = rollHits(state, hero, skill, hooks)
  state.boss.hp = Math.max(0, state.boss.hp - hit.damage)
  if (hero.lifesteal > 0)
    hero.hp = Math.min(hero.maxHp, hero.hp + Math.round(hit.damage * hero.lifesteal))
  return hit
}

function logCombo(
  state: BossFightState,
  hero: HeroCombatant,
  name: string,
  roll: ReturnType<typeof rollDamage>,
): void {
  addLog(state, {
    actor: hero.heroId,
    actorKind: 'hero',
    name: hero.name,
    text: `${name}! The triad combo lands for ${roll.amount}.`,
    damage: roll.amount,
    crit: roll.crit,
    weak: roll.weak,
    combo: true,
    turnName: name,
  })
}

function fireCombo(state: BossFightState, hero: HeroCombatant, hooks: CombatHooks): void {
  const triad = state.synergy.triad
  if (!triad || state.combo < 3) return
  const roll = rollDamage({
    power: heroPower(hero),
    skillPower: triad.comboPower,
    boss: state.boss,
    crit: hero.crit,
    weakBonus: weakBonusFor(state, hero),
    rand: hooks.rand,
  })
  state.boss.hp = Math.max(0, state.boss.hp - roll.amount)
  state.combo = 0
  logCombo(state, hero, triad.comboName, roll)
}

function hitText(hero: HeroCombatant, choice: HeroActionChoice, hit: HitResult): string {
  return hit.damage > 0
    ? `${hero.name} uses ${choice.name} for ${hit.damage} damage.`
    : `${hero.name} uses ${choice.name}.`
}

function logHeroHit(
  state: BossFightState,
  hero: HeroCombatant,
  choice: HeroActionChoice,
  hit: HitResult,
): void {
  addLog(state, {
    actor: hero.heroId,
    actorKind: 'hero',
    name: hero.name,
    text: hitText(hero, choice, hit),
    damage: hit.damage,
    crit: hit.crit,
    weak: hit.weak,
    correct: true,
    turnName: choice.name,
  })
}

function tickCooldowns(hero: HeroCombatant): void {
  for (const key of Object.keys(hero.cooldowns)) {
    const next = (hero.cooldowns[key] ?? 0) - 1
    hero.cooldowns[key] = next > 0 ? next : 0
  }
}

function finishHeroAction(hero: HeroCombatant, skill: HeroSkillDef | undefined): void {
  tickCooldowns(hero)
  if (skill) hero.cooldowns[skill.id] = skill.cooldown
  hero.at += ctbCost(hero)
}

function executeHeroAction(state: BossFightState, hero: HeroCombatant, hooks: CombatHooks): void {
  const choice = chooseHeroAction(state, hero)
  const classDef = classOf(hero.classId)
  const skill = choice.skillId ? classDef.actives.find((s) => s.id === choice.skillId) : undefined
  if (skill) {
    hero.mp = Math.max(0, hero.mp - choice.mpCost)
    applySkillEffect(state, hero, skill)
  }
  const hit = strikeBoss(state, hero, skill, hooks)
  logHeroHit(state, hero, choice, hit)
  if (!skill) state.combo = Math.min(3, state.combo + 1)
  fireCombo(state, hero, hooks)
  finishHeroAction(hero, skill)
}

function fumbleTurn(state: BossFightState, hero: HeroCombatant): void {
  state.boss.enrage = Math.min(3, state.boss.enrage + 1)
  finishHeroAction(hero, undefined)
  addLog(state, {
    actor: hero.heroId,
    actorKind: 'hero',
    name: hero.name,
    text: `${hero.name} fumbles the turn — the boss gains an enrage stack.`,
    correct: false,
  })
}

function afterHeroTurn(
  state: BossFightState,
  hero: HeroCombatant,
  correct: boolean,
  hooks: CombatHooks,
): void {
  if (state.outcome !== 'ongoing') return
  tickSanctuaryAndRegen(state)
  if (correct) applyEncore(state, hero, hooks)
  advanceBossTurns(state, hooks)
}

export function resolveHeroTurn(
  state: BossFightState,
  correct: boolean,
  hooks: CombatHooks,
): BossFightState {
  const actor = nextActor(state)
  if (!actor?.isHero || state.outcome !== 'ongoing') return state
  const hero = actor.actor as HeroCombatant
  if (correct) {
    state.boss.enrage = Math.max(0, state.boss.enrage - 1)
    executeHeroAction(state, hero, hooks)
  } else fumbleTurn(state, hero)
  state.turnCount += 1
  applyPhases(state)
  checkOutcome(state)
  afterHeroTurn(state, hero, correct, hooks)
  return state
}
