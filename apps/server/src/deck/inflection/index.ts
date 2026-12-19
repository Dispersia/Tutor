import { ja } from './ja'
import { ko } from './ko'
import type {
  IndexedForm,
  InflectionModule,
  InflectionPoint,
  PointBrief,
  Requirement,
  WordClass,
} from './types'

export type { PointBrief } from './types'

const MODULES: Record<string, InflectionModule> = { ja, ko }

function moduleFor(lang: string): InflectionModule | undefined {
  return MODULES[lang]
}

export function aliasOf(lang: string, word: string): string | undefined {
  return moduleFor(lang)?.aliasOf?.(word)
}

export function inflectionReading(lang: string, surface: string): string | undefined {
  return moduleFor(lang)?.readingOf?.(surface)
}

export function isPointToken(lang: string, word: string): boolean {
  return Boolean(moduleFor(lang)?.points.some((point) => point.token === word))
}

export function pointExplanation(lang: string, token: string): string | undefined {
  return moduleFor(lang)?.points.find((point) => point.token === token)?.explanation
}

export function buildInflectionIndex(
  lang: string,
  known: ReadonlySet<string>,
): Map<string, IndexedForm[]> {
  const module = moduleFor(lang)
  const index = new Map<string, IndexedForm[]>()
  if (!module) return index
  const points = module.points.filter((point) => known.has(point.token))
  for (const lexeme of known) addLexeme(module, points, lexeme, index)
  return index
}

function addLexeme(
  module: InflectionModule,
  points: InflectionPoint[],
  lexeme: string,
  index: Map<string, IndexedForm[]>,
): void {
  if (!module.classOf(lexeme)) return
  for (const point of points) {
    const built = module.conjugate(lexeme, point.id)
    if (!built) continue
    for (const form of built.forms) push(index, entry(built.lexeme, built.point, form, false))
    if (built.stem) push(index, entry(built.lexeme, built.point, built.stem, true))
  }
}

function entry(
  lexeme: string,
  point: string,
  form: { surface: string; reading?: string },
  stemOnly: boolean,
): IndexedForm {
  return { lexeme, point, surface: form.surface, reading: form.reading, stemOnly }
}

function push(index: Map<string, IndexedForm[]>, form: IndexedForm): void {
  const entries = index.get(form.surface)
  if (entries) entries.push(form)
  else index.set(form.surface, [form])
}

interface CachedForms {
  lang: string
  size: number
  index: Map<string, IndexedForm[]>
}

const cache = new WeakMap<ReadonlySet<string>, CachedForms>()

function knownForms(lang: string, known: ReadonlySet<string>): Map<string, IndexedForm[]> {
  const hit = cache.get(known)
  if (hit && hit.lang === lang && hit.size === known.size) return hit.index
  const index = buildInflectionIndex(lang, known)
  cache.set(known, { lang, size: known.size, index })
  return index
}

export function inflectionKnown(
  lang: string,
  token: string,
  known: ReadonlySet<string>,
  allowStem = false,
): boolean {
  const entries = knownForms(lang, known).get(token)
  return Boolean(entries?.some((form) => allowStem || !form.stemOnly))
}

export function duePoints(lang: string, known: ReadonlySet<string>): PointBrief[] {
  const module = moduleFor(lang)
  if (!module) return []
  for (const point of module.points) {
    if (known.has(point.token)) continue
    if (!requirementsMet(point, known, module)) continue
    return [briefOf(module, point, known)]
  }
  return []
}

function requirementsMet(
  point: InflectionPoint,
  known: ReadonlySet<string>,
  module: InflectionModule,
): boolean {
  return point.requires.every((req) => requirementMet(req, known, module))
}

function requirementMet(
  req: Requirement,
  known: ReadonlySet<string>,
  module: InflectionModule,
): boolean {
  if (req.kind === 'word') return known.has(req.word)
  if (req.kind === 'point') {
    const token = pointToken(module, req.point)
    return token !== undefined && known.has(token)
  }
  return countClass(module, known, req.cls) >= req.count
}

function pointToken(module: InflectionModule, id: string): string | undefined {
  return module.points.find((point) => point.id === id)?.token
}

function countClass(module: InflectionModule, known: ReadonlySet<string>, cls: WordClass): number {
  let count = 0
  for (const word of known) if (module.classOf(word) === cls) count++
  return count
}

function briefOf(
  module: InflectionModule,
  point: InflectionPoint,
  known: ReadonlySet<string>,
): PointBrief {
  const lexeme = [...known].find((word) => {
    const built = module.conjugate(word, point.id)
    return built !== undefined && built.forms.length > 0
  })
  const built = lexeme ? module.conjugate(lexeme, point.id) : undefined
  const form = built?.forms[0]?.surface
  return {
    id: point.id,
    token: point.token,
    label: point.label,
    explanation: point.explanation,
    forms: point.forms,
    example: lexeme && form ? `${lexeme} → ${form}` : undefined,
  }
}
