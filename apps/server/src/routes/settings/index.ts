import { toDeckId, type UserId } from '../../ids'
import type { Context } from 'hono'
import {
  getModel,
  getRoleModel,
  getUserSetting,
  listDecks,
  rememberedDeckInstruction,
  setDailyGoal,
  setUserSetting,
} from '../../db/repo'
import { INTRODUCE_ID, registry } from '../../exercises'
import { isTimeZone, setUserTimeZone } from '../../services/clock'
import { readStudyPrefs, writeStudyPrefs, type StudyPrefs } from '../../services/study'
import { hasUserKey, saveUserKey } from '../../llm/userkey'
import { modelDefaultFor, type App, type AppEnv, type Deps } from '../../context'
import { ROLES, type Role } from '../../env'
import { idField, bool, jsonBody, num, obj, str, strArray } from '../body'
import { fail } from '../errors'
import { clampFoodThreshold, FOOD_THRESHOLD_DEFAULT } from '../../game/combat'

export function registerSettings(app: App) {
  app.get('/api/settings', (c) => c.json(settingsView(c.get('deps'), c.get('user')!.id)))
  app.put('/api/settings', (c) => updateSettings(c))
  app.put('/api/settings/openrouter-key', (c) => saveKey(c))
}

function settingsView(deps: Deps, userId: UserId) {
  return {
    model: getModel(deps.db, userId, deps.defaultModel),
    modelDefault: deps.defaultModel,
    models: roleModelsView(deps, userId),
    modelDefaults: roleDefaults(deps),
    study: readStudyPrefs(deps.db, userId),
    openrouter: { key: hasUserKey(deps, userId) },
    deckInstruction: rememberedDeckInstruction(deps.db, userId) ?? '',
    foodThreshold: Number(
      getUserSetting(deps.db, userId, 'foodThreshold') ?? FOOD_THRESHOLD_DEFAULT,
    ),
    desiredRetention: Number(getUserSetting(deps.db, userId, 'desiredRetention') ?? 90),
    haptics: Number(getUserSetting(deps.db, userId, 'haptics') ?? 0),
    drawing: getUserSetting(deps.db, userId, 'drawing') === '1',
    strictTone: getUserSetting(deps.db, userId, 'strictTone') === '1',
    combatQuiet: getUserSetting(deps.db, userId, 'combatQuiet') === '1',
  }
}

async function updateSettings(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const userId = c.get('user')!.id
  const body = await jsonBody(c)
  const model = str(body, 'model')
  const study = obj(body, 'study')
  const models = obj(body, 'models')
  const error =
    modelError(model) ??
    modelsError(models) ??
    studyError(deps, userId, study) ??
    timeZoneError(body)
  if (error) return fail(c, 400, error)
  if (model !== undefined) setUserSetting(deps.db, userId, 'model', model.trim())
  applyRoleModels(deps, userId, models)
  if (study) writeStudyPrefs(deps.db, userId, studyPatch(study))
  applyScalars(deps, userId, body)
  return c.json(settingsReply(deps, userId))
}

function timeZoneError(body: Record<string, unknown>): string | undefined {
  const zone = str(body, 'timezone')
  if (zone === undefined || isTimeZone(zone)) return undefined
  return 'unknown time zone'
}

function settingsReply(deps: Deps, userId: UserId) {
  return {
    model: getModel(deps.db, userId, deps.defaultModel),
    models: roleModelsView(deps, userId),
    study: readStudyPrefs(deps.db, userId),
  }
}

function roleModelsView(deps: Deps, userId: UserId): Record<Role, string> {
  const pairs = ROLES.map((role) => [
    role,
    getRoleModel(deps.db, userId, role, modelDefaultFor(deps, role)),
  ])
  return Object.fromEntries(pairs) as Record<Role, string>
}

function roleDefaults(deps: Deps): Record<Role, string> {
  return Object.fromEntries(ROLES.map((role) => [role, modelDefaultFor(deps, role)])) as Record<
    Role,
    string
  >
}

function modelsError(models?: Record<string, unknown>): string | undefined {
  if (!models) return undefined
  for (const role of ROLES) {
    const value = models[role]
    if (value !== undefined && typeof value !== 'string') return `invalid model for ${role}`
  }
  return undefined
}

function applyRoleModels(deps: Deps, userId: UserId, models?: Record<string, unknown>): void {
  if (!models) return
  for (const role of ROLES) {
    const value = models[role]
    if (typeof value === 'string') setUserSetting(deps.db, userId, `model.${role}`, value.trim())
  }
}

function modelError(model?: string): string | undefined {
  if (model === undefined) return undefined
  return model.trim() ? undefined : 'invalid model'
}

function studyError(
  deps: Deps,
  userId: UserId,
  study?: Record<string, unknown>,
): string | undefined {
  const activeDeckId = study ? str(study, 'activeDeckId') : undefined
  if (activeDeckId !== undefined && !deckExists(deps, userId, activeDeckId)) return 'unknown deck'
  return undefined
}

function deckExists(deps: Deps, userId: UserId, wanted: unknown): boolean {
  if (typeof wanted !== 'string' || !wanted) return true
  return listDecks(deps.db, userId).some((d) => d.id === wanted)
}

function studyPatch(study: Record<string, unknown>): Partial<StudyPrefs> {
  const patch: Partial<StudyPrefs> = {}
  const showZhuyin = bool(study, 'showZhuyin')
  if (showZhuyin !== undefined) patch.showZhuyin = showZhuyin
  const showFurigana = bool(study, 'showFurigana')
  if (showFurigana !== undefined) patch.showFurigana = showFurigana
  const newPerDay = num(study, 'newPerDay')
  if (newPerDay !== undefined) patch.newPerDay = newPerDay
  const maxReviews = num(study, 'maxReviewsPerDay')
  if (maxReviews !== undefined) patch.maxReviewsPerDay = maxReviews
  const autoReinforce = bool(study, 'autoReinforce')
  if (autoReinforce !== undefined) patch.autoReinforce = autoReinforce
  const disabled = strArray(study, 'disabledExercises')
  if (disabled) patch.disabledExercises = knownExercises(disabled)
  const steps = study.learningSteps
  if (Array.isArray(steps)) patch.learningSteps = positiveSteps(steps)
  const activeDeckId = idField(study, 'activeDeckId', toDeckId)
  if (activeDeckId !== undefined) patch.activeDeckId = activeDeckId || null
  return patch
}

function knownExercises(ids: string[]): string[] {
  const known = new Set(registry.list().map((d) => d.id))
  return ids.filter(
    (id): id is string => typeof id === 'string' && id !== INTRODUCE_ID && known.has(id),
  )
}

function positiveSteps(steps: number[]): number[] {
  return steps.filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0)
}

function applyScalars(deps: Deps, userId: UserId, body: Record<string, unknown>): void {
  const zone = str(body, 'timezone')
  if (zone !== undefined) setUserTimeZone(deps.db, userId, zone)
  const dailyGoal = num(body, 'dailyGoal')
  if (dailyGoal !== undefined) setDailyGoal(deps.db, userId, dailyGoal)
  const foodThreshold = num(body, 'foodThreshold')
  if (foodThreshold !== undefined) {
    setUserSetting(deps.db, userId, 'foodThreshold', String(clampFoodThreshold(foodThreshold)))
  }
  const desiredRetention = num(body, 'desiredRetention')
  if (desiredRetention !== undefined) {
    setUserSetting(deps.db, userId, 'desiredRetention', String(clamp(desiredRetention, 70, 97)))
  }
  const haptics = num(body, 'haptics')
  if (haptics !== undefined) {
    setUserSetting(deps.db, userId, 'haptics', String(clamp(haptics, 0, 5)))
  }
  applyFlags(deps, userId, body)
}

const FLAGS = ['drawing', 'strictTone', 'combatQuiet'] as const

function applyFlags(deps: Deps, userId: UserId, body: Record<string, unknown>): void {
  for (const flag of FLAGS) {
    const value = bool(body, flag)
    if (value !== undefined) setUserSetting(deps.db, userId, flag, value ? '1' : '0')
  }
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.round(n)))
}

async function saveKey(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const key = str(await jsonBody(c), 'key')
  await saveUserKey(deps, user.id, key ?? '')
  return c.json({ ok: true, openrouter: { key: hasUserKey(deps, user.id) } })
}
