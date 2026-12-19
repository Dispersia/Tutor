import { expect, test } from 'bun:test'
import { openDb } from './db/client'
import {
  addItems,
  clearEncounter,
  createUser,
  getActionXp,
  getItemCount,
  listGearInstances,
} from './db/repo'
import { EventBus } from './events'
import { actionIntervalSec, actionSpeed, IDLE, rigIntervalSec, rigXpPerCraft } from './game/idle'
import { ACTIONS, ACTION_BY_ID, ITEM_BY_ID, actionXp, skillXpForLevel } from './game/skills'
import {
  applyEnchant,
  awardActionXp,
  combatResolve,
  distillItem,
  equipItem,
  loadPlayerCombat,
  loadProgress,
  rigRecipe,
  startEncounter,
  unequipItem,
} from './services'

function setup() {
  const { db, sqlite } = openDb(':memory:')
  const bus = new EventBus()
  const user = createUser(db, { username: 'alice', passwordHash: 'x' })
  return { db, bus, user, sqlite }
}

test('action XP varies per action and choice while staying near its tier base', () => {
  const xs = ACTIONS.map((a) => actionXp(a))
  expect(new Set(xs).size).toBeGreaterThan(10)
  for (const xp of xs) {
    expect(xp).toBeGreaterThanOrEqual(9)
    expect(xp).toBeLessThanOrEqual(22)
  }
  const tierAvg = (tier: number) => {
    const rows = ACTIONS.filter((a) => a.tier === tier).map((a) => actionXp(a))
    return rows.reduce((n, v) => n + v, 0) / rows.length
  }
  expect(tierAvg(1)).toBeLessThan(tierAvg(3))
  expect(tierAvg(3)).toBeLessThan(tierAvg(5))
  const forge = ACTIONS.find((a) => a.choices?.length)!
  const choiceA = forge.choices![0]!.id
  const choiceB = forge.choices![forge.choices!.length - 1]!.id
  expect(actionXp(forge, choiceA)).not.toBe(actionXp(forge, choiceB))
})

test('rigs are much slower and pay the same XP per hour across tiers', () => {
  const avgRun = (tier: number) => {
    const rows = ACTIONS.filter((a) => a.tier === tier)
    const crafts = Math.floor((IDLE.maxRunSec * 1000) / (rigIntervalSec(15, tier) * 1000))
    const xp = rows.reduce((n, a) => n + crafts * rigXpPerCraft(a), 0) / rows.length
    return { crafts, xp }
  }
  const low = avgRun(1)
  const high = avgRun(5)
  expect(low.crafts).toBeGreaterThanOrEqual(150)
  expect(low.crafts).toBeLessThanOrEqual(300)
  expect(high.crafts).toBeLessThan(low.crafts)
  expect(high.xp / low.xp).toBeGreaterThan(0.9)
  expect(high.xp / low.xp).toBeLessThan(1.1)
})

test('enchanting gains XP from several sources with different formulas', () => {
  const { db, bus, user, sqlite } = setup()
  addItems(db, user.id, 'copper_ore', 1)
  const d = distillItem(db, bus, user.id, 'copper_ore')
  expect(d.xp).toBeGreaterThan(0)
  const afterDistill = getActionXp(db, user.id, 'distill')
  let toLevel5 = 0
  for (let l = 1; l < 5; l++) toLevel5 += skillXpForLevel(l)
  awardActionXp(db, bus, user.id, { actionId: 'distill', amount: toLevel5 })
  addItems(db, user.id, 'metal_essence', 2)
  addItems(db, user.id, 'copper_ore', 20)
  addItems(db, user.id, 'slime_goo', 2)
  addItems(db, user.id, 'bronze_sword', 1)
  const swordId = listGearInstances(db, user.id)[0]!.id
  const beforeEnchant = getActionXp(db, user.id, 'distill')
  const ench = applyEnchant(db, bus, user.id, swordId, { enchantId: 'mainHand:strength' })
  expect(ench.ok).toBe(true)
  expect(ench.xp).toBeGreaterThan(1)
  expect(getActionXp(db, user.id, 'distill')).toBeGreaterThan(beforeEnchant)
  expect(beforeEnchant).toBeGreaterThan(afterDistill)
  sqlite.close()
})

test('the early curve paces level 5 around a 3-hour rig run', () => {
  let toLevel5 = 0
  for (let level = 1; level < 5; level++) toLevel5 += skillXpForLevel(level)
  expect(toLevel5).toBeGreaterThanOrEqual(600)
  expect(toLevel5).toBeLessThanOrEqual(900)
  expect(skillXpForLevel(90)).toBeGreaterThan(skillXpForLevel(1) * 50)
})

test('batch actions produce modest yields', () => {
  const arrows = ACTIONS.find((a) => a.id === 'fletch-arrows')!
  const steal = ACTIONS.find((a) => a.id === 'steal-coins')!
  expect(arrows.produces).toEqual([{ item: 'arrow', count: 5 }])
  expect(steal.produces).toEqual([{ item: 'coins', count: 3 }])
})

function timedOutput(action: (typeof ACTIONS)[number], hours: number): number {
  const interval = actionIntervalSec(action, 15)
  return Math.floor((hours * 3600) / interval) + 15
}

test('2 hours of mining each feeds 3 hours of bronze smelting', () => {
  const copper = ACTIONS.find((a) => a.id === 'mine-copper')!
  const tin = ACTIONS.find((a) => a.id === 'mine-tin')!
  const smelt = ACTIONS.find((a) => a.id === 'smelt-bronze')!
  const bars = timedOutput(smelt, 3)
  const copperMined = timedOutput(copper, 2)
  const tinMined = timedOutput(tin, 2)
  expect(smelt.consumes).toEqual([
    { item: 'copper_ore', count: 1 },
    { item: 'tin_ore', count: 1 },
  ])
  expect(copperMined).toBeGreaterThanOrEqual(bars - 2)
  expect(tinMined).toBeGreaterThanOrEqual(bars - 2)
  expect(timedOutput(copper, 2)).toBeLessThan(timedOutput(smelt, 3) + 5)
})

test('gathering rigs are faster but pay the same XP per hour as artisans', () => {
  const mine = ACTIONS.find((a) => a.id === 'mine-copper')!
  const smelt = ACTIONS.find((a) => a.id === 'smelt-bronze')!
  expect(actionIntervalSec(mine, 15)).toBeLessThan(actionIntervalSec(smelt, 15))
  const mineRate = rigXpPerCraft(mine) / actionIntervalSec(mine, 15)
  const smeltRate = rigXpPerCraft(smelt) / actionIntervalSec(smelt, 15)
  expect(mineRate / smeltRate).toBeGreaterThan(0.95)
  expect(mineRate / smeltRate).toBeLessThan(1.05)
})

test('crafting recipes vary in small counts instead of being all ones', () => {
  const combat = new Set(['attack', 'strength', 'ranged', 'magic'])
  const multi = new Set(['coal', 'rune_essence', 'vial', 'arrow'])
  const counts = new Set<number>()
  for (const action of ACTIONS) {
    if (combat.has(action.skillId)) continue
    const carpentry = action.skillId === 'carpentry'
    const lists = action.consumes ? [action.consumes] : []
    for (const c of action.choices ?? []) if (c.consumes) lists.push(c.consumes)
    for (const list of lists) {
      for (const c of list) {
        if (carpentry) {
          expect(c.count).toBeGreaterThan(0)
          expect(c.count).toBeLessThanOrEqual(14)
          continue
        }
        counts.add(c.count)
        if (multi.has(c.item)) expect(c.count).toBeLessThanOrEqual(3)
        else expect(c.count).toBe(1)
      }
    }
  }
  expect(counts.has(1)).toBe(true)
  expect(counts.has(2)).toBe(true)
  expect(counts.has(3)).toBe(true)
})

test('smithing crafts tools that speed a profession and are enchanted two ways', () => {
  const { db, bus, user, sqlite } = setup()
  const mine = ACTION_BY_ID.get('mine-copper')!
  const forge = ACTION_BY_ID.get('forge-bronze')!
  expect(forge.choices!.some((c) => c.id === 'bronze_pickaxe')).toBe(true)
  expect(forge.choices!.some((c) => c.id === 'bronze_hammer')).toBe(true)
  const pick = ITEM_BY_ID.get('bronze_pickaxe')!
  expect(pick.slot).toBe('tool')
  expect(pick.tool?.skill).toBe('mining')
  expect(pick.tool?.speed).toBeGreaterThan(0)

  addItems(db, user.id, 'bronze_pickaxe', 1)
  expect(equipItem(db, bus, user.id, 'bronze_pickaxe').ok).toBe(true)
  const withTool = loadProgress(db, user.id)
  expect(withTool.tools.get('mining')?.speed).toBeCloseTo(pick.tool!.speed)
  const fast = rigRecipe(mine, undefined, withTool)
  const plain = rigRecipe(mine, undefined, { ...withTool, tools: new Map() })
  expect(fast.speed!).toBeLessThan(plain.speed!)
  expect(plain.speed!).toBeCloseTo(actionSpeed(mine))

  let toLevel5 = 0
  for (let l = 1; l < 5; l++) toLevel5 += skillXpForLevel(l)
  awardActionXp(db, bus, user.id, { actionId: 'distill', amount: toLevel5 })
  const pickId = listGearInstances(db, user.id)[0]!.id
  addItems(db, user.id, 'metal_essence', 2)
  addItems(db, user.id, 'copper_ore', 10)
  addItems(db, user.id, 'slime_goo', 2)
  expect(applyEnchant(db, bus, user.id, pickId, { enchantId: 'tool:speed' }).ok).toBe(true)
  const honed = loadProgress(db, user.id).tools.get('mining')!
  expect(honed.speed).toBeCloseTo((pick.tool?.speed ?? 0) + 0.25)
  expect(applyEnchant(db, bus, user.id, pickId, { enchantId: 'tool:yield' }).ok).toBe(true)
  const bountiful = loadProgress(db, user.id).tools.get('mining')!
  expect(bountiful.speed).toBeCloseTo(pick.tool?.speed ?? 0)
  expect(bountiful.yield).toBeCloseTo(0.25)
  const richer = rigRecipe(mine, undefined, loadProgress(db, user.id))
  expect(richer.yieldBonus).toBeGreaterThanOrEqual(0.25)
  sqlite.close()
})

test('a weakness hit adds 25% damage for the matching combat style', () => {
  const { db, bus, user, sqlite } = setup()
  addItems(db, user.id, 'bronze_sword', 1)
  equipItem(db, bus, user.id, 'bronze_sword')
  const sword = loadPlayerCombat(db, user.id)
  startEncounter(db, bus, user.id, 'slime')
  const normal = combatResolve(db, bus, user.id, true, () => 0.99)!
  expect(normal.weak).toBe(false)
  expect(normal.damage).toBe(sword.power)

  clearEncounter(db, user.id)
  unequipItem(db, user.id, 'mainHand')
  addItems(db, user.id, 'oak_staff', 1)
  equipItem(db, bus, user.id, 'oak_staff')
  const staff = loadPlayerCombat(db, user.id)
  expect(staff.combatStyle).toBe('magic')
  startEncounter(db, bus, user.id, 'slime')
  const weak = combatResolve(db, bus, user.id, true, () => 0.99)!
  expect(weak.weak).toBe(true)
  expect(weak.damage).toBe(Math.max(1, Math.round(staff.power * 1.25)))
  expect(ITEM_BY_ID.get('oak_staff')?.slot).toBe('mainHand')
  sqlite.close()
})

test('a boss frenzies under half health and hits harder', () => {
  const { db, bus, user, sqlite } = setup()
  addItems(db, user.id, 'bronze_sword', 1)
  equipItem(db, bus, user.id, 'bronze_sword')
  startEncounter(db, bus, user.id, 'wolf')
  let hitsBefore = 0
  let last
  for (let i = 0; i < 6; i++) {
    const hit = combatResolve(db, bus, user.id, true, () => 0.99)!
    if (hit.frenzied) {
      last = hit
      break
    }
    if (hit.outcome !== 'ongoing') break
    hitsBefore = hit.playerDamage
  }
  expect(last?.frenzied).toBe(true)
  expect(last!.playerDamage).toBeGreaterThan(hitsBefore)
  sqlite.close()
})

test('contracts change the fight terms and bare-knuckle blocks supplies', () => {
  const { db, bus, user, sqlite } = setup()
  const greedy = startEncounter(db, bus, user.id, 'goblin', 'greedy')
  expect(greedy.ok).toBe(true)
  if (!greedy.ok) return
  expect(greedy.encounter.monsterDamage).toBe(4)
  expect(greedy.encounter.xpReward).toBe(18)

  clearEncounter(db, user.id)
  addItems(db, user.id, 'attack_potion', 1)
  addItems(db, user.id, 'cooked_shrimp', 1)
  const bare = startEncounter(db, bus, user.id, 'slime', 'bare-knuckle')
  expect(bare.ok).toBe(true)
  if (!bare.ok) return
  expect(bare.drank).toBeNull()
  expect(bare.encounter.monsterDamage).toBe(2)
  expect(getItemCount(db, user.id, 'attack_potion')).toBe(1)
  let ate = false
  for (let i = 0; i < 12; i++) {
    const hit = combatResolve(db, bus, user.id, false)!
    if (hit.ate) ate = true
    if (hit.outcome !== 'ongoing') break
  }
  expect(ate).toBe(false)
  expect(getItemCount(db, user.id, 'cooked_shrimp')).toBe(1)
  sqlite.close()
})

test('unknown contracts are refused', () => {
  const { db, bus, user, sqlite } = setup()
  const res = startEncounter(db, bus, user.id, 'slime', 'nope')
  expect(res.ok).toBe(false)
  if (!res.ok) expect(res.error).toBe('unknown contract')
  sqlite.close()
})
