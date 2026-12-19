import { join } from 'node:path'
import { env, roleReasoning } from '../apps/server/src/env'
import { openDb } from '../apps/server/src/db/client'
import {
  addCard,
  completeLesson,
  deleteDeck,
  getRoleModel,
  getUserSetting,
  listCards,
  updateDeckSettings,
} from '../apps/server/src/db/repo'
import { decryptSecret } from '../apps/server/src/auth'
import { OpenRouter } from '../apps/server/src/llm/openrouter'
import { llmPlanner } from '../apps/server/src/deck/plan'
import { llmReviewer, reviewedPlanner } from '../apps/server/src/deck/review'
import { createDeckForBuild, fillDeck } from '../apps/server/src/deck/generate'
import type { CharacterVariant } from '../apps/server/src/deck/settings'
import { curriculumView } from '../apps/server/src/services'
import type { DeckId, UserId } from '../apps/server/src/ids'

const deckId = process.argv[2] as DeckId | undefined
if (!deckId) throw new Error('usage: bun scripts/rebuild-deck-examples.ts <deckId>')

const { db, sqlite } = openDb(join(env.dataDir, 'tutor.db'))

interface DeckRow {
  id: DeckId
  userId: UserId
  name: string
  sourceLang: string
  targetLang: string
  settingsJson: string
}
const deckRow = sqlite
  .query(
    'select id, user_id as userId, name, source_lang as sourceLang, target_lang as targetLang, settings_json as settingsJson from decks where id = ?',
  )
  .get(deckId) as DeckRow | undefined
if (!deckRow) throw new Error(`deck not found: ${deckId}`)

const userId = deckRow.userId
const settings = JSON.parse(deckRow.settingsJson || '{}') as Record<string, unknown>

const view = curriculumView(db, userId).find((d) => d.deckId === deckId)
let keptComplete = 0
for (const lesson of view?.lessons ?? []) {
  if (lesson.complete) {
    completeLesson(db, userId, lesson.id)
    keptComplete++
  }
}
console.log(`kept ${keptComplete} completed lessons complete`)

const realCards = listCards(db, userId, deckId)
const stepByWord = new Map<string, number>()
for (const c of realCards) {
  if (c.payload?.template === 'vocab' && typeof c.payload.step === 'number') {
    stepByWord.set(c.back, c.payload.step)
  }
}
const oldExamples = realCards.filter(
  (c) => typeof c.payload?.template === 'string' && c.payload.template !== 'vocab',
)
console.log(`real deck: ${stepByWord.size} vocab cards, ${oldExamples.length} old examples`)

const storedWords = (settings.words as string[] | undefined) ?? []
const words = storedWords.length > 0 ? storedWords : [...stepByWord.keys()]
if (words.length === 0) throw new Error('deck has no word list and no vocab cards to rebuild from')
console.log(`deck "${deckRow.name}" (${deckId}) — ${words.length} words`)

const key = await decryptSecret(
  getUserSetting(db, userId, 'openrouter_key') || undefined,
  env.secret,
)
if (!key) throw new Error('no OpenRouter key for the deck owner')
const model = getRoleModel(db, userId, 'generator', env.modelRoles.generator ?? env.defaultModel)
console.log(`generator model: ${model}`)
if (process.env.REBUILD_DRY === '1') {
  console.log(
    `dry run ok — data dir ${env.dataDir}, key ${key.slice(0, 8)}…, ${words.length} words`,
  )
  sqlite.close()
  process.exit(0)
}
const or = new OpenRouter(key, undefined)
const planner = reviewedPlanner(
  llmPlanner(or, model, roleReasoning.generator),
  llmReviewer(or, model, roleReasoning.judge),
)

const instruction = (settings.instruction as string | undefined) ?? 'Continue the deck'

const created = await createDeckForBuild(db, userId, {
  instruction,
  targetLang: deckRow.targetLang,
  sourceLang: deckRow.sourceLang,
  words,
  count: words.length,
  name: `__rebuild_${Date.now()}`,
  variant: settings.variant as CharacterVariant | undefined,
  readingScript: settings.readingScript as string | undefined,
  showReadings: settings.showReadings as boolean | undefined,
  disabledExercises: settings.disabledExercises as string[] | undefined,
  pitchAccent: settings.pitchAccent as boolean | undefined,
  sourceLabel: deckRow.name,
  planner,
})
const ctx = {
  instruction,
  targetLang: deckRow.targetLang,
  sourceLang: deckRow.sourceLang,
  variant: settings.variant as CharacterVariant | undefined,
  readingScript: settings.readingScript as string | undefined,
  pitchAccent: settings.pitchAccent as boolean | undefined,
}
const started = Date.now()
try {
  await fillDeck(db, userId, created.deckId, {
    ctx,
    opts: { words, count: words.length, knownWords: [], startStep: 0 },
    planner,
  })
} catch (err) {
  deleteDeck(db, created.deckId)
  throw err
}
console.log(`generated in ${Math.round((Date.now() - started) / 1000)}s`)

interface Pending {
  type: string
  front: string
  back: string
  readings: Record<string, string>
  tags: string[]
  payload: Record<string, unknown>
  metadata: Record<string, unknown>
  step: number
}
const tempCards = listCards(db, userId, created.deckId)
const pending: Pending[] = []
let anchor = ''
let skipped = 0
for (const c of tempCards) {
  if (c.payload?.template === 'vocab') {
    anchor = c.back
    continue
  }
  const step = stepByWord.get(anchor)
  if (typeof step !== 'number') {
    skipped++
    continue
  }
  pending.push({
    type: c.type,
    front: c.front,
    back: c.back,
    readings: c.readings,
    tags: c.tags,
    payload: { ...(c.payload ?? {}), step },
    metadata: (c.metadata ?? {}) as Record<string, unknown>,
    step,
  })
}
console.log(`new examples: ${pending.length} (${skipped} skipped: unknown anchor)`)
if (pending.length === 0) {
  deleteDeck(db, created.deckId)
  throw new Error('generation produced no examples — deck left untouched')
}

for (const c of oldExamples) {
  sqlite.run('delete from srs where card_id = ?', [c.id])
  sqlite.run('delete from srs_reviews where card_id = ?', [c.id])
  sqlite.run('delete from reviews where card_id = ?', [c.id])
  sqlite.run('delete from cards where id = ?', [c.id])
}
for (const e of pending) {
  addCard(db, userId, {
    deckId,
    type: e.type as never,
    sourceLang: deckRow.sourceLang,
    targetLang: deckRow.targetLang,
    front: e.front,
    back: e.back,
    readings: e.readings,
    tags: e.tags,
    payload: e.payload,
    metadata: e.metadata as never,
    origin: 'llm',
  })
}
deleteDeck(db, created.deckId)
updateDeckSettings(db, deckId, { instruction })

console.log(`done: removed ${oldExamples.length} old examples, added ${pending.length}`)
sqlite.close()
