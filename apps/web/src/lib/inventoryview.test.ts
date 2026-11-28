import { expect, test } from 'bun:test'
import type { GearInstanceDTO } from './skills'
import { candidateGroupsIn, isWeaponSlot } from './inventoryview'

function piece(
  over: Partial<GearInstanceDTO> & { id: string; itemId: string; slot: string },
): GearInstanceDTO {
  return {
    quality: 'common',
    stats: { strength: 0, agility: 0, intellect: 0, stamina: 0, haste: 0, crit: 0, mastery: 0 },
    armour: 0,
    power: 0,
    gearScore: 0,
    equipped: false,
    enchant: [],
    requirements: {},
    missing: [],
    ...over,
  }
}

test('isWeaponSlot marks the main hand only', () => {
  expect(isWeaponSlot('mainHand')).toBe(true)
  expect(isWeaponSlot('offHand')).toBe(false)
  expect(isWeaponSlot('head')).toBe(false)
})

test('weapons collapse to one entry per item', () => {
  const groups = candidateGroupsIn('mainHand', [
    piece({ id: 'a', itemId: 'bronze_sword', slot: 'mainHand' }),
    piece({ id: 'b', itemId: 'bronze_sword', slot: 'mainHand' }),
    piece({ id: 'c', itemId: 'iron_sword', slot: 'mainHand' }),
  ])
  expect(groups.length).toBe(2)
  expect(groups.find((g) => g.instance.itemId === 'bronze_sword')?.count).toBe(2)
  expect(groups.find((g) => g.instance.itemId === 'iron_sword')?.count).toBe(1)
})

test('armour keeps every piece', () => {
  const groups = candidateGroupsIn('head', [
    piece({ id: 'a', itemId: 'bronze_helm', slot: 'head' }),
    piece({ id: 'b', itemId: 'bronze_helm', slot: 'head' }),
  ])
  expect(groups.length).toBe(2)
})

test('the equipped weapon represents its group', () => {
  const groups = candidateGroupsIn('mainHand', [
    piece({ id: 'spare', itemId: 'bronze_sword', slot: 'mainHand' }),
    piece({ id: 'worn', itemId: 'bronze_sword', slot: 'mainHand', equipped: true }),
  ])
  expect(groups.length).toBe(1)
  expect(groups[0]!.instance.id).toBe('worn')
  expect(groups[0]!.count).toBe(2)
})

test('enchanted copies stay separate from plain ones', () => {
  const groups = candidateGroupsIn('mainHand', [
    piece({ id: 'a', itemId: 'bronze_sword', slot: 'mainHand' }),
    piece({ id: 'b', itemId: 'bronze_sword', slot: 'mainHand', enchant: ['sharp_edge'] }),
  ])
  expect(groups.length).toBe(2)
})
