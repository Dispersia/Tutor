import { expect, test } from 'bun:test'
import { NEW_STATE, type FsrsState } from './srs'
import { faceForItem, itemState, studyItems, type StudyFace } from './studyItem'

const deckId = 'deck' as const

function card(id: string, step: number | undefined, template: string): StudyFace {
  return { id, deckId, payload: step === undefined ? { template } : { template, step } }
}

const state = (reps: number): FsrsState => ({ ...NEW_STATE, reps, state: 'review' })

test('a vocab card and its sentence are one study item, headed by the vocab card', () => {
  const items = studyItems([
    card('sentence', 1, 'sentence'),
    card('vocab', 1, 'vocab'),
    card('other', 2, 'vocab'),
  ])
  expect(items).toHaveLength(2)
  const first = items[0]!
  expect(first.key).toBe('deck:1')
  expect(first.head.id).toBe('vocab')
  expect(first.faces.map((f) => f.id).sort()).toEqual(['sentence', 'vocab'])
})

test('cards without a step stand alone', () => {
  const items = studyItems([card('a', undefined, 'vocab'), card('b', undefined, 'vocab')])
  expect(items.map((i) => i.key).sort()).toEqual(['a', 'b'])
})

test('a reinforcement card joins the word it reinforces', () => {
  const items = studyItems([
    card('vocab', 1, 'vocab'),
    { id: 'rein', deckId, payload: { template: 'sentence', reinforces: 'vocab' } },
  ])
  expect(items).toHaveLength(1)
  expect(items[0]!.faces.map((f) => f.id).sort()).toEqual(['rein', 'vocab'])
})

test('the day-one second exposure is the sentence, later reviews alternate faces', () => {
  const [item] = studyItems([card('vocab', 1, 'vocab'), card('sentence', 1, 'sentence')])
  const srs = (reps: number) => new Map([['vocab', state(reps)]])
  expect(faceForItem(item!, new Map()).id).toBe('vocab')
  expect(faceForItem(item!, srs(1)).id).toBe('sentence')
  expect(faceForItem(item!, srs(2)).id).toBe('vocab')
  expect(faceForItem(item!, srs(3)).id).toBe('sentence')
})

test('itemState reads the shared schedule from any face', () => {
  const [item] = studyItems([card('vocab', 1, 'vocab'), card('sentence', 1, 'sentence')])
  expect(itemState(item!, new Map([['sentence', state(1)]]))?.reps).toBe(1)
})
