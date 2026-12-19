import { classOf } from './classes.data'
import {
  addLog,
  aliveHeroes,
  ctbCost,
  heroPower,
  mpCostFor,
  nextActor,
  rollDamage,
  weakBonusFor,
  type CombatHooks,
} from './combatCore'
import { advanceBossTurns, applyPhases, checkOutcome } from './combatBossTurns'
import type {
  BossFightState,
  HeroActionChoice,
  HeroCombatant,
  HeroSkillDef,
  SkillEffect,
} from './types'

function readySkills(state: BossFightState, hero: HeroCombatant): HeroSkillDef[] {
  const classDef = classOf(hero.classId)
  return hero.talents.actives
    .map((id) => classDef.actives.find((s) => s.id === id))
    .filter((s): s is HeroSkillDef => Boolean(s))
    .filter((s) => (hero.cooldowns[s.id] ?? 0) <= 0 && hero.mp >= mpCostFor(hero, s.mpCost))
}

function lowestAlly(state: BossFightState): { hero: HeroCombatant; ratio: number } | undefined {
  const alive = aliveHeroes(state)
  if (!alive.length) return undefined
  const hero = alive.reduce((worst, h) => (h.hp / h.maxHp < worst.hp / worst.maxHp ? h : worst))
  return { hero, ratio: hero.hp / hero.maxHp }
}

function findEffect(skills: HeroSkillDef[], kind: string): HeroSkillDef | undefined {
  return skills.find((s) => s.effect?.kind === kind && s.power >= 0)
}

function pickReadySkill(hero: HeroCombatant, skills: HeroSkillDef[]): HeroSkillDef | undefined {
  return (
    findEffect(skills, 'partyShield') ??
    findEffect(skills, 'stun') ??
    findEffect(skills, 'snare') ??
    findEffect(skills, 'delay') ??
    findEffect(skills, 'highCrit') ??
    findEffect(skills, 'weakness') ??
    skills.find((s) => s.power > 0 && s.effect?.kind !== 'taunt') ??
    skills[0]
  )
}

function lowAllySkill(skills: HeroSkillDef[], state: BossFightState) {
  const low = lowestAlly(state)
  if (!low) return { low: undefined, skill: undefined }
  const shield = skills.find(
    (s) => s.effect?.kind === 'partyShield' || s.effect?.kind === 'barrier',
  )
  return { low, skill: low.ratio < 0.5 && shield ? shield : undefined }
}

function controlSkill(skills: HeroSkillDef[], state: BossFightState): HeroSkillDef | undefined {
  const stun = findEffect(skills, 'stun')
  if (stun && state.boss.status.stun <= 0) return stun
  const slow = skills.find((s) => s.effect?.kind === 'snare' || s.effect?.kind === 'delay')
  if (slow && state.boss.status.slow <= 0 && state.boss.status.stun <= 0) return slow
  return undefined
}

function chooseSkill(state: BossFightState, hero: HeroCombatant): HeroSkillDef | undefined {
  const skills = readySkills(state, hero)
  if (!skills.length) return undefined
  const first = lowAllySkill(skills, state)
  if (first.skill) return first.skill
  const evade = skills.find((s) => s.effect?.kind === 'evade')
  if (evade && hero.hp / hero.maxHp < 0.55 && hero.status.evade === 0) return evade
  const drain = skills.find((s) => s.effect?.kind === 'drain')
  if (drain && hero.mp / hero.maxMp < 0.35) return drain
  const taunt = skills.find((s) => s.effect?.kind === 'taunt')
  if (
    taunt &&
    hero.status.taunt === 0 &&
    first.low &&
    first.low.hero.heroId !== hero.heroId &&
    first.low.ratio < 0.7
  )
    return taunt
  return controlSkill(skills, state) ?? pickReadySkill(hero, skills)
}

function actionTarget(
  skill: HeroSkillDef | undefined,
  hero: HeroCombatant,
  bossName: string,
): string {
  if (!skill) return bossName
  const kind = skill.effect?.kind
  if (kind === 'taunt' || kind === 'evade' || kind === 'barrier') return hero.name
  if (kind === 'partyShield') return 'the party'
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

function applyControl(state: BossFightState, hero: HeroCombatant, effect: SkillEffect): void {
  const boss = state.boss
  if (effect.kind === 'stun') boss.status.stun = Math.max(boss.status.stun, effect.value)
  if (effect.kind === 'armourShred')
    boss.status.armourShred = Math.min(0.75, boss.status.armourShred + effect.value)
  if (effect.kind === 'taunt') hero.status.taunt = Math.max(hero.status.taunt, effect.value)
  if (effect.kind === 'evade') hero.status.evade = Math.max(hero.status.evade, effect.value)
}

function applySupport(
  state: BossFightState,
  hero: HeroCombatant,
  skill: HeroSkillDef,
  effect: SkillEffect,
): void {
  if (effect.kind === 'barrier')
    hero.status.shield += effect.value + Math.round(hero.spell * skill.power)
  if (effect.kind === 'partyShield') {
    const shield = effect.value + Math.round(heroPower(hero) * skill.power)
    for (const ally of aliveHeroes(state)) ally.status.shield += shield
  }
  if (effect.kind === 'snare' || effect.kind === 'delay') {
    state.boss.at += ctbCost(state.boss) * effect.value
    state.boss.status.slow = Math.max(state.boss.status.slow, 2)
  }
  if (effect.kind === 'drain') hero.mp = Math.min(hero.maxMp, hero.mp + effect.value)
}

function applySkillEffect(state: BossFightState, hero: HeroCombatant, skill: HeroSkillDef): void {
  const effect = skill.effect
  if (!effect) return
  applyControl(state, hero, effect)
  applySupport(state, hero, skill, effect)
}

interface HitResult {
  damage: number
  crit: boolean
  weak: boolean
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
    skillPower: skill?.power ?? 1,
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
    text: `${hero.name} uses ${choice.name} for ${hit.damage} damage.`,
    damage: hit.damage,
    crit: hit.crit,
    weak: hit.weak,
    correct: true,
    turnName: choice.name,
  })
}

function paySkill(
  state: BossFightState,
  hero: HeroCombatant,
  skill: HeroSkillDef,
  cost: number,
): void {
  hero.mp = Math.max(0, hero.mp - cost)
  applySkillEffect(state, hero, skill)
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
  if (skill) paySkill(state, hero, skill, choice.mpCost)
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
  if (state.outcome === 'ongoing') advanceBossTurns(state, hooks)
  return state
}
