import type { InflectionModule } from './types'

const ALIASES: Record<string, string> = {
  가: '이',
  이: '가',
  를: '을',
  을: '를',
  은: '는',
  는: '은',
}

export const ko: InflectionModule = {
  lang: 'ko',
  points: [],
  classOf: () => undefined,
  conjugate: () => undefined,
  aliasOf: (word) => ALIASES[word],
}
