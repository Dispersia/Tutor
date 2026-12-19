import type { WordInfo } from './lexicon'
import { FREQUENCY } from '../text/lexicon'
import { FREQUENCY_JA } from '../text/frequency-ja'

export const KOREAN_PARTICLES: Record<string, WordInfo> = {
  이: { meaning: 'subject particle (이 after a consonant, 가 after a vowel)' },
  가: { meaning: 'subject particle (가 after a vowel)' },
  을: { meaning: 'object particle (을 after a consonant, 를 after a vowel)' },
  를: { meaning: 'object particle (를 after a vowel)' },
  은: { meaning: 'topic particle (은 after a consonant, 는 after a vowel)' },
  는: { meaning: 'topic particle (는 after a vowel, 은 after a consonant)' },
  에: { meaning: 'to / at / in (place or time)' },
  도: { meaning: 'also / too' },
  만: { meaning: 'only' },
}

const GRAMMAR_ROLE = /\bparticle\b|\bclassifier\b|measure word/i

function namesGrammar(pos: string, meaning: string): boolean {
  return pos === 'part' || pos === 'conj' || GRAMMAR_ROLE.test(meaning)
}

const CHINESE_FUNCTION_WORDS = new Set(
  FREQUENCY.filter((word) => namesGrammar(word.pos, word.en)).map((word) => word.word),
)

const JAPANESE_FUNCTION_WORDS = new Set(
  FREQUENCY_JA.filter((word) => namesGrammar(word.pos, word.en)).map((word) => word.word),
)

export function isFunctionWord(lang: string | undefined, word: string): boolean {
  if (lang === 'zh') return CHINESE_FUNCTION_WORDS.has(word)
  if (lang === 'ja') return JAPANESE_FUNCTION_WORDS.has(word)
  if (lang === 'ko') return Object.hasOwn(KOREAN_PARTICLES, word)
  return false
}
