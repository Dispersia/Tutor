import {
  addLog,
  aliveHeroes,
  ctbCost,
  heroPower,
  lowestAlly,
  passiveValue,
  type CombatHooks,
} from './combatCore'
import type {
  BossCombatant,
  BossFightState,
  HeroCombatant,
  HeroSkillDef,
  SkillEffect,
} from './types'

export function isDebuffed(boss: BossCombatant): boolean {
  return (
    boss.status.stun > 0 ||
    boss.status.slow > 0 ||
    boss.status.armourShred > 0 ||
    (boss.poisonTurns ?? 0) > 0
  )
}

function applyControl(state: BossFightState, hero: HeroCombatant, effect: SkillEffect): void {
  const boss = state.boss
  if (effect.kind === 'stun' || effect.kind === 'sleep') {
    boss.status.stun = Math.max(boss.status.stun, effect.value)
  }
  if (effect.kind === 'armourShred') {
    boss.status.armourShred = Math.min(0.75, boss.status.armourShred + effect.value)
  }
  if (effect.kind === 'taunt') hero.status.taunt = Math.max(hero.status.taunt, effect.value)
  if (effect.kind === 'evade') hero.status.evade = Math.max(hero.status.evade, effect.value)
  if (effect.kind === 'partyEvade') {
    for (const ally of aliveHeroes(state)) ally.status.evade += effect.value
  }
  if (effect.kind === 'poison') {
    boss.poison = Math.max(boss.poison ?? 0, Math.round(heroPower(hero) * effect.value))
    boss.poisonTurns = 3
  }
}

function applyHeal(
  state: BossFightState,
  hero: HeroCombatant,
  skill: HeroSkillDef,
  effect: SkillEffect,
): void {
  const target = lowestAlly(state)?.hero
  if (!target) return
  const potency = 1 + (state.synergy.effects.healPct ?? 0) + passiveValue(hero, 'healPotency')
  const amount = Math.max(1, Math.round(heroPower(hero) * skill.power * potency * effect.value))
  const healed = Math.min(target.maxHp - target.hp, amount)
  target.hp += healed
  addLog(state, {
    actor: hero.heroId,
    actorKind: 'hero',
    name: hero.name,
    text: `${hero.name} heals ${target.name} for ${healed}.`,
    heal: healed,
  })
}

function applyRevive(state: BossFightState, hero: HeroCombatant, skill: HeroSkillDef): void {
  if (hero.reviveUsed) return
  const fallen = state.heroes.find((h) => h.hp <= 0)
  if (!fallen) return
  hero.reviveUsed = true
  fallen.hp = Math.max(1, Math.round(fallen.maxHp * skill.power))
  addLog(state, {
    actor: hero.heroId,
    actorKind: 'hero',
    name: hero.name,
    text: `${hero.name} revives ${fallen.name} at ${fallen.hp} HP.`,
    heal: fallen.hp,
  })
}

function applyBuff(
  state: BossFightState,
  hero: HeroCombatant,
  skill: HeroSkillDef,
  effect: SkillEffect,
): void {
  for (const ally of aliveHeroes(state)) {
    ally.status.attackPct = Math.min(1, ally.status.attackPct + effect.value)
    ally.status.defencePct = Math.min(1, ally.status.defencePct + effect.value)
    if (skill.id === 'inspiring-song') ally.status.haste = Math.max(ally.status.haste, 2)
  }
  addLog(state, {
    actor: hero.heroId,
    actorKind: 'hero',
    name: hero.name,
    text: `${hero.name} uses ${skill.name}: the party is inspired.`,
  })
}

function applyRegen(state: BossFightState, hero: HeroCombatant, skill: HeroSkillDef): void {
  for (const ally of aliveHeroes(state)) {
    ally.regenLeft = 3
    ally.regenPower = Math.max(1, Math.round(ally.maxHp * skill.power))
  }
  addLog(state, {
    actor: hero.heroId,
    actorKind: 'hero',
    name: hero.name,
    text: `${hero.name} starts a Healing Chorus.`,
  })
}

function applySteal(state: BossFightState, hero: HeroCombatant, effect: SkillEffect): void {
  const goldPct = 1 + (state.synergy.effects.goldPct ?? 0)
  const stolen = Math.round((effect.value + hero.level * 2) * goldPct)
  state.stolenGold = (state.stolenGold ?? 0) + stolen
  addLog(state, {
    actor: hero.heroId,
    actorKind: 'hero',
    name: hero.name,
    text: `${hero.name} steals ${stolen} coins.`,
  })
}

function applyShieldSupport(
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

export function applySkillEffect(
  state: BossFightState,
  hero: HeroCombatant,
  skill: HeroSkillDef,
): void {
  const effect = skill.effect
  if (!effect) return
  applyControl(state, hero, effect)
  applyShieldSupport(state, hero, skill, effect)
  if (effect.kind === 'heal') applyHeal(state, hero, skill, effect)
  if (effect.kind === 'revive') applyRevive(state, hero, skill)
  if (effect.kind === 'buff') applyBuff(state, hero, skill, effect)
  if (effect.kind === 'regen') applyRegen(state, hero, skill)
  if (effect.kind === 'steal') applySteal(state, hero, effect)
}

export function tickSanctuaryAndRegen(state: BossFightState): void {
  const source = aliveHeroes(state).find((h) => passiveValue(h, 'sanctuary') > 0)
  if (source) {
    const val = passiveValue(source, 'sanctuary')
    for (const hero of aliveHeroes(state)) {
      hero.hp = Math.min(hero.maxHp, hero.hp + Math.round(hero.maxHp * val))
    }
  }
  for (const hero of aliveHeroes(state)) {
    if (hero.regenLeft <= 0) continue
    hero.hp = Math.min(hero.maxHp, hero.hp + hero.regenPower)
    hero.regenLeft -= 1
  }
}

export function applyEncore(state: BossFightState, hero: HeroCombatant, hooks: CombatHooks): void {
  const chance = passiveValue(hero, 'extraTurn')
  if (chance <= 0 || hero.hp <= 0 || hooks.rand() >= chance) return
  hero.at -= ctbCost(hero)
  addLog(state, {
    actor: hero.heroId,
    actorKind: 'hero',
    name: hero.name,
    text: `Encore! ${hero.name} gets an extra turn.`,
  })
}
