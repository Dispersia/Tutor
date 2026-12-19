import { FREQUENCY_JA } from '../../text/frequency-ja'
import type { Conjugation, InflectedForm, InflectionModule, InflectionPoint } from './types'

type VerbClass = 'ichidan' | 'godan' | 'suru' | 'kuru'

const SURU = 'する'
const KURU = '来る'
const ICHIDAN = new Set(['いる', '見る', '食べる'])
const KANA = new Map(FREQUENCY_JA.map((w) => [w.word, w.kana]))
const CURATED_VERBS = new Set(FREQUENCY_JA.filter((w) => w.pos === 'verb').map((w) => w.word))
const GODAN_STEM: Record<string, string> = {
  う: 'い',
  く: 'き',
  ぐ: 'ぎ',
  す: 'し',
  つ: 'ち',
  ぬ: 'に',
  ぶ: 'び',
  む: 'み',
  る: 'り',
}

const ENDINGS: InflectedForm[] = [
  { surface: 'ます', reading: 'ます' },
  { surface: 'ません', reading: 'ません' },
  { surface: 'ました', reading: 'ました' },
  { surface: 'ませんでした', reading: 'ませんでした' },
]

const POLITE: InflectionPoint = {
  id: 'ja.polite',
  token: 'ます',
  label: 'Polite verb ending: ます / ません / ました / ませんでした',
  explanation:
    'The polite form is the verb ending you use with people you do not know well. Add ます for the present or future (書きます), ません for the negative (書きません), ました for the past (書きました) and ませんでした for the past negative (書きませんでした). The stem depends on the verb class. Godan (五段) verbs change their last kana from the u-row to the i-row before the ending: 書く→書き, 話す→話し, 買う→買い, 飲む→飲み, 待つ→待ち, 作る→作り. Ichidan (一段) verbs drop る: 食べる→食べ, 見る→見. する becomes し and 来る becomes 来. A verb ending in -eru or -iru is usually ichidan, but 帰る, 入る, 走る and 知る are godan; when unsure, check the dictionary form.',
  forms: ENDINGS.map((form) => form.surface),
  requires: [{ kind: 'class', cls: 'verb', count: 1 }],
}

function verbClass(lexeme: string): VerbClass | undefined {
  if (lexeme === KURU) return 'kuru'
  if (lexeme === SURU || (lexeme.endsWith(SURU) && lexeme.length > SURU.length)) return 'suru'
  if (ICHIDAN.has(lexeme)) return 'ichidan'
  if (CURATED_VERBS.has(lexeme)) return 'godan'
  return undefined
}

function stemOf(lexeme: string, cls: VerbClass): string {
  if (cls === 'suru') return lexeme === SURU ? 'し' : `${lexeme.slice(0, -SURU.length)}し`
  if (cls === 'kuru') return '来'
  if (cls === 'ichidan') return lexeme.slice(0, -1)
  return `${lexeme.slice(0, -1)}${GODAN_STEM[lexeme.slice(-1)] ?? ''}`
}

function readingStemOf(lexeme: string, cls: VerbClass, stem: string): string | undefined {
  if (cls === 'suru') return lexeme === SURU ? 'し' : undefined
  if (cls === 'kuru') return 'き'
  const reading = KANA.get(lexeme)
  if (!reading) return undefined
  if (cls === 'ichidan') return reading.slice(0, -1)
  return `${reading.slice(0, -1)}${stem.slice(-1)}`
}

function conjugation(lexeme: string, stem: string, readingStem: string | undefined): Conjugation {
  return {
    lexeme,
    point: POLITE.id,
    forms: ENDINGS.map((form) => ({
      surface: `${stem}${form.surface}`,
      reading: readingStem && form.reading ? `${readingStem}${form.reading}` : undefined,
    })),
    stem: { surface: stem, reading: readingStem },
  }
}

function conjugate(lexeme: string, pointId: string): Conjugation | undefined {
  if (pointId !== POLITE.id) return undefined
  const cls = verbClass(lexeme)
  if (!cls) return undefined
  const stem = stemOf(lexeme, cls)
  if (!stem) return undefined
  return conjugation(lexeme, stem, readingStemOf(lexeme, cls, stem))
}

let readings: Map<string, string> | undefined

function readingOf(surface: string): string | undefined {
  if (!readings) {
    readings = new Map()
    for (const word of FREQUENCY_JA) {
      if (word.pos !== 'verb') continue
      const built = conjugate(word.word, POLITE.id)
      if (!built) continue
      for (const form of built.forms) if (form.reading) readings.set(form.surface, form.reading)
      if (built.stem?.reading) readings.set(built.stem.surface, built.stem.reading)
    }
  }
  return readings.get(surface)
}

export const ja: InflectionModule = {
  lang: 'ja',
  points: [POLITE],
  classOf: (lexeme) => (verbClass(lexeme) ? 'verb' : undefined),
  conjugate,
  readingOf,
}
