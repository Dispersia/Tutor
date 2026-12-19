import { expect, test } from 'bun:test'
import { BAND_BY_ID } from './bands'
import { applyYield, computeBonuses } from './modifiers'
import {
  ACTIONS,
  ACTION_MAX_LEVEL,
  ACTION_XP_TO_MAX,
  ITEMS,
  ITEM_BY_ID,
  SKILLS,
  SKILL_BY_ID,
  actionLevelInfo,
  actionsForSkill,
  bandLevelRequired,
  type ActionDef,
  missingUnlocks,
  skillLevelInfo,
  skillXpForLevel,
} from './skills'
test('content integrity: ids, references and coverage', () => {
  const skillIds = new Set(SKILLS.map((s) => s.id))
  expect(skillIds.size).toBe(SKILLS.length)

  const itemIds = new Set(ITEMS.map((i) => i.id))
  expect(itemIds.size).toBe(ITEMS.length)

  const actionIds = new Set(ACTIONS.map((a) => a.id))
  expect(actionIds.size).toBe(ACTIONS.length)

  for (const s of SKILLS) {
    expect(actionsForSkill(s.id).length).toBeGreaterThan(0)
  }
  for (const a of ACTIONS) {
    expect(skillIds.has(a.skillId)).toBe(true)
    for (const c of [...(a.consumes ?? []), ...(a.produces ?? [])]) {
      expect(itemIds.has(c.item)).toBe(true)
    }
    for (const r of a.requires ?? []) expect(skillIds.has(r.skill)).toBe(true)
    if (a.equip) {
      expect(['mainHand', 'chest', 'legs', 'neck']).toContain(a.equip.slot)
      const anyItem = ITEMS.some((i) => i.slot === a.equip!.slot && i.tags?.includes(a.equip!.tag))
      expect(anyItem).toBe(true)
    }
  }
})

test('combat actions are gated by forged/fletched gear', () => {
  const melee = ACTIONS.find((a) => a.id === 'train-attack')!
  expect(melee.equip).toEqual({ slot: 'mainHand', tag: 'melee' })
  const ranged = ACTIONS.find((a) => a.id === 'train-ranged')!
  expect(ranged.equip).toEqual({ slot: 'mainHand', tag: 'bow' })
  expect(ranged.consumes?.some((c) => c.item === 'arrow')).toBe(true)
  expect(ACTIONS.some((a) => a.id === 'forge-bronze')).toBe(true)
  expect(ACTIONS.some((a) => a.id === 'fletch-oak-bow')).toBe(true)
})

test('skill XP curve + level info', () => {
  expect(skillXpForLevel(1)).toBe(180)
  expect(skillXpForLevel(2)).toBe(180)
  expect(skillXpForLevel(5)).toBe(181)
  expect(skillXpForLevel(60)).toBe(5314)
  expect(skillXpForLevel(90)).toBe(17804)
  expect(skillXpForLevel(90)).toBeGreaterThan(skillXpForLevel(1) * 90)
  expect(skillLevelInfo(0)).toMatchObject({ level: 1, intoLevel: 0, forNext: 180 })
  expect(skillLevelInfo(500).level).toBe(3)
  expect(skillLevelInfo(1000).level).toBeGreaterThan(2)
  let total = 0
  for (let i = 1; i < ACTION_MAX_LEVEL; i++) total += skillXpForLevel(i)
  expect(total).toBe(ACTION_XP_TO_MAX)
})

test('action levels cap at 100 (so a profession reads out of 100)', () => {
  expect(actionLevelInfo(0).level).toBe(1)
  expect(actionLevelInfo(1_000).level).toBe(skillLevelInfo(1_000).level)
  expect(actionLevelInfo(10_000_000).level).toBe(ACTION_MAX_LEVEL)
  expect(actionLevelInfo(10_000_000).progress).toBe(1)
})

test('every level increases the skill effect', () => {
  for (const s of SKILLS) {
    expect(s.effect.value).toBeGreaterThan(0)
    expect(s.effectLabel.length).toBeGreaterThan(0)
  }
})

test('unlock + material helpers', () => {
  const mine = ACTIONS.find((a) => a.id === 'mine-iron')!
  expect(missingUnlocks(mine, () => 1).length).toBe(1)
  expect(missingUnlocks(mine, () => 5).length).toBe(0)
  const brew = ACTIONS.find((a) => a.id === 'brew-attack')!
  expect((brew.consumes ?? []).map((c) => c.item).sort()).toEqual(['guam', 'vial'])
})

test('starter bronze chain is playable from Mining 1 (tin has a source)', () => {
  const smelt = ACTIONS.find((a) => a.id === 'smelt-bronze')!
  expect(missingUnlocks(smelt, () => 1)).toEqual([])
  for (const c of smelt.consumes ?? []) {
    const source = ACTIONS.find(
      (a) =>
        missingUnlocks(a, () => 1).length === 0 &&
        (a.produces ?? []).some((p) => p.item === c.item),
    )
    expect(source).toBeDefined()
  }
})

test('computeBonuses: per-action levels stack', () => {
  const levels = new Map<string, number>([
    ['mine-copper', 11],
    ['agility-drill', 11],
  ])
  const b = computeBonuses(levels)
  expect(b.yield('mine-copper')).toBeCloseTo(0.1)
  expect(b.yield('mine-essence')).toBeCloseTo(0)
  expect(b.globalXp).toBeCloseTo(0.05)
})

test('applyYield applies yield bonus and double chance deterministically', () => {
  expect(applyYield(1, 0, 0, () => 0.99)).toBe(1)
  expect(applyYield(1, 0.5, 0, () => 0)).toBe(2)
  expect(applyYield(1, 0, 1, () => 0)).toBe(2)
  expect(applyYield(10, 0.1, 0, () => 0.99)).toBe(11)
})

test('items expose equipment slots + tags', () => {
  expect(ITEM_BY_ID.get('bronze_sword')?.slot).toBe('mainHand')
  expect(ITEM_BY_ID.get('bronze_sword')?.tags).toContain('melee')
  expect(ITEM_BY_ID.get('oak_shortbow')?.tags).toContain('bow')
  expect(ITEM_BY_ID.get('steel_platebody')?.tags).toContain('armour')
  expect(SKILL_BY_ID.get('mining')?.category).toBe('gathering')
  expect(SKILL_BY_ID.get('blacksmithing')?.category).toBe('artisan')
  expect(SKILL_BY_ID.get('attack')?.category).toBe('combat')
})

test('actions are listed in progression order: level required, then tier', () => {
  const requirementLevel = (a: ActionDef): number =>
    (a.requires ?? []).reduce((n, r) => Math.max(n, r.level), 1)
  const key = (a: ActionDef): number => {
    const tier = a.band ? (BAND_BY_ID.get(a.band)?.tier ?? 1) : 0
    return tier * 1000 + (a.band ? bandLevelRequired(a) : requirementLevel(a))
  }
  for (const s of SKILLS) {
    const acts = actionsForSkill(s.id)
    for (let i = 1; i < acts.length; i++) {
      const prev = acts[i - 1]!
      const cur = acts[i]!
      const prevKey = key(prev)
      const curKey = key(cur)
      expect(curKey).toBeGreaterThanOrEqual(prevKey)
      if (curKey === prevKey) expect(cur.tier).toBeGreaterThanOrEqual(prev.tier)
    }
  }

  const order = actionsForSkill('blacksmithing').map((a) => a.id)
  const firstIron = order.indexOf('smelt-iron')
  expect(order[0]).toBe('smelt-bronze')
  for (const a of actionsForSkill('blacksmithing')) {
    if (a.id.includes('bronze')) expect(order.indexOf(a.id)).toBeLessThan(firstIron)
  }
})

test('the chains build on each other: multi-profession gates and new slots', () => {
  expect(SKILL_BY_ID.get('enchanting')?.category).toBe('support')
  const distill = ACTIONS.find((a) => a.id === 'distill')!
  expect(distill.skillId).toBe('enchanting')
  const enchant = ACTIONS.find((a) => a.id === 'enchant-amulet')!
  expect(enchant.skillId).toBe('jewelcrafting')
  expect(enchant.consumes?.map((c) => c.item).sort()).toEqual([
    'air_rune',
    'nature_rune',
    'sapphire_amulet',
  ])
  const superAttack = ACTIONS.find((a) => a.id === 'brew-super-attack')!
  expect(superAttack.requires?.map((r) => r.skill).sort()).toEqual(['farming', 'herblore'])
  const produced = new Set(
    ACTIONS.flatMap((a) => [
      ...(a.produces ?? []).map((c) => c.item),
      ...(a.table ?? []).map((e) => e.item),
      ...(a.choices ?? []).flatMap((ch) => [
        ...(ch.produces ?? []).map((c) => c.item),
        ...(ch.table ?? []).map((e) => e.item),
      ]),
    ]),
  )
  for (const a of ACTIONS) for (const c of a.consumes ?? []) expect(produced.has(c.item)).toBe(true)
  expect(ITEM_BY_ID.get('steel_legs')?.slot).toBe('legs')
  expect(ITEM_BY_ID.get('enchanted_amulet')?.slot).toBe('neck')
  expect(ITEM_BY_ID.get('enchanted_amulet')?.power).toBeGreaterThan(0)
})
