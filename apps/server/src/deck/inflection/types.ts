export type WordClass = 'verb' | 'adjective'

export type Requirement =
  | { kind: 'word'; word: string }
  | { kind: 'point'; point: string }
  | { kind: 'class'; cls: WordClass; count: number }

export interface InflectionPoint {
  id: string
  token: string
  label: string
  explanation: string
  forms: string[]
  requires: Requirement[]
}

export interface InflectedForm {
  surface: string
  reading?: string
}

export interface Conjugation {
  lexeme: string
  point: string
  forms: InflectedForm[]
  stem?: InflectedForm
}

export interface IndexedForm {
  lexeme: string
  point: string
  surface: string
  reading?: string
  stemOnly: boolean
}

export interface PointBrief {
  id: string
  token: string
  label: string
  explanation: string
  forms: string[]
  example?: string
}

export interface InflectionModule {
  lang: string
  points: InflectionPoint[]
  classOf(lexeme: string): WordClass | undefined
  conjugate(lexeme: string, pointId: string): Conjugation | undefined
  aliasOf?(word: string): string | undefined
  readingOf?(surface: string): string | undefined
}
