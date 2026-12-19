import { env, roleReasoning } from '../apps/server/src/env'
import { openDb } from '../apps/server/src/db/client'
import { getRoleModel, getUserSetting, listCards, recordLlmUsage } from '../apps/server/src/db/repo'
import { decryptSecret } from '../apps/server/src/auth'
import { OpenRouter } from '../apps/server/src/llm/openrouter'
import { setUsageSink } from '../apps/server/src/llm/usage'
import { llmPlanner, type Planner } from '../apps/server/src/deck/plan'
import { llmReviewer, reviewedPlanner } from '../apps/server/src/deck/review'
import { acceptPlanned } from '../apps/server/src/deck/intro'
import { lexiconOrder } from '../apps/server/src/deck/lexicon'
import { persistCards, type DeckContext, type PersistOpts } from '../apps/server/src/deck/context'
import { wordRequest } from '../apps/server/src/deck/planArgs'
import { writeFallbackCards, type FallbackRequest } from '../apps/server/src/deck/fallback'
import { isFunctionWord } from '../apps/server/src/deck/functionWords'
import type { DeckId, UserId } from '../apps/server/src/ids'

const args = process.argv.slice(2)
const dry = args.includes('--dry')
const target = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--model')
const modelFlag = args.indexOf('--model')
const modelOverride = modelFlag >= 0 ? args[modelFlag + 1] : undefined

const { db, sqlite } = openDb(`${env.dataDir.replace(/\/+$/, '')}/tutor.db`)

interface DeckRow {
  id: DeckId
  userId: UserId
  name: string
  sourceLang: string
  targetLang: string
  settingsJson: string
}

interface DeckInfo {
  deck: DeckRow
  ctx: DeckContext
  cursor: number
  words: string[]
}

interface MissingWord {
  word: string
  step: number
}

const decks = sqlite
  .query(
    'select id, user_id as userId, name, source_lang as sourceLang, target_lang as targetLang, settings_json as settingsJson from decks',
  )
  .all() as DeckRow[]

const chosen = target ? decks.filter((d) => d.id === target) : decks
if (!chosen.length) {
  console.error(`no deck matching ${JSON.stringify(target ?? '')} in ${env.dataDir}`)
  process.exit(1)
}

interface DeckSettings {
  instruction?: string
  variant?: DeckContext['variant']
  readingScript?: string
  words?: string[]
  cursor?: number
}

function deckInfo(deck: DeckRow): DeckInfo | undefined {
  const settings = JSON.parse(deck.settingsJson || '{}') as DeckSettings
  const words = settings.words ?? lexiconOrder(deck.targetLang)
  if (!words?.length) return undefined
  return { deck, cursor: settings.cursor ?? 0, words, ctx: contextOf(deck, settings) }
}

function contextOf(deck: DeckRow, settings: DeckSettings): DeckContext {
  return {
    instruction: settings.instruction ?? 'Continue the deck',
    targetLang: deck.targetLang,
    sourceLang: deck.sourceLang,
    variant: settings.variant,
    readingScript: settings.readingScript,
  }
}

function cardsOf(info: DeckInfo) {
  return listCards(db, info.deck.userId, info.deck.id)
}

function missingWords(info: DeckInfo): MissingWord[] {
  const have = new Set(cardsOf(info).map((card) => card.back))
  return info.words
    .slice(0, info.cursor)
    .map((word, i) => ({ word, step: i + 1 }))
    .filter(({ word }) => !have.has(word))
}

function knownAt(info: DeckInfo, step: number): string[] {
  return cardsOf(info)
    .filter((card) => Number(card.payload?.step ?? 0) < step)
    .map((card) => card.back)
}

function futureAt(info: DeckInfo, step: number): Set<string> {
  return new Set(info.words.slice(step))
}

function persistOptsFor(info: DeckInfo, step: number, known: string[]): PersistOpts {
  return {
    targetLang: info.ctx.targetLang,
    sourceLang: info.ctx.sourceLang,
    readingScript: info.ctx.readingScript,
    startStep: step - 1,
    futureWords: futureAt(info, step),
    knownWords: known,
  }
}

function fallbackRequest(info: DeckInfo, step: number, known: string[]): FallbackRequest {
  return {
    db,
    userId: info.deck.userId,
    deckId: info.deck.id,
    ctx: info.ctx,
    knownWords: known,
    futureWords: futureAt(info, step),
  }
}

async function teachOne(info: DeckInfo, planner: Planner, item: MissingWord): Promise<string> {
  const known = knownAt(info, item.step)
  const planned = await planner(wordRequest(info.ctx, item.word, known))
  const { cards } = acceptPlanned(planned, [item.word])
  if (dry) return cards.length ? 'would teach' : 'would fall back'
  const stored = cards.length
    ? persistCards(
        db,
        info.deck.userId,
        info.deck.id,
        persistOptsFor(info, item.step, known),
        cards,
      ).newWords
    : []
  if (stored.length) return 'taught'
  const filled = writeFallbackCards(fallbackRequest(info, item.step, known), [item])
  return filled.length ? 'plain card' : 'nothing'
}

async function keyFor(userId: UserId): Promise<string | undefined> {
  const own = await decryptSecret(
    getUserSetting(db, userId, 'openrouter_key') || undefined,
    env.secret,
  )
  return own ?? env.openrouterKey
}

function plannerFor(userId: UserId, key: string, deckId: DeckId): Planner {
  const or = new OpenRouter(key, undefined, { role: 'generator', userId, label: `deck:${deckId}` })
  const generator = modelFor(userId, 'generator')
  const judge = modelFor(userId, 'judge')
  return reviewedPlanner(
    llmPlanner(or, generator, roleReasoning.generator),
    llmReviewer(or, judge, roleReasoning.judge),
  )
}

function modelFor(userId: UserId, role: 'generator' | 'judge'): string {
  const override = role === 'generator' ? modelOverride : undefined
  return override ?? getRoleModel(db, userId, role, env.modelRoles[role] ?? env.defaultModel)
}

async function teachDeck(info: DeckInfo): Promise<void> {
  const missing = missingWords(info)
  console.log(
    `\n=== ${info.deck.name} (${info.deck.targetLang}) — ${missing.length} word(s) with no card ===`,
  )
  if (!missing.length) return
  const key = await keyFor(info.deck.userId)
  if (!key) {
    console.error('no OpenRouter key (user or server) — set OPENROUTER_API_KEY')
    return
  }
  const planner = plannerFor(info.deck.userId, key, info.deck.id)
  console.log(`using ${modelFor(info.deck.userId, 'generator')}${dry ? ' (dry run)' : ''}`)
  for (const item of missing) {
    const how = await teachOne(info, planner, item)
    const kind = isFunctionWord(info.ctx.targetLang, item.word) ? 'grammar word' : 'word'
    console.log(`  ${item.word} (step ${item.step}, ${kind}): ${how}`)
  }
}

async function main(): Promise<void> {
  setUsageSink((event) => recordLlmUsage(db, { ...event, role: event.role ?? 'generator' }))
  for (const deck of chosen) {
    const info = deckInfo(deck)
    if (!info) {
      console.log(`· ${deck.name}: no word list`)
      continue
    }
    await teachDeck(info)
  }
  sqlite.close()
}

void main()
