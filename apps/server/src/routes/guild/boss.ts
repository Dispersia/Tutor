import { toCardId, toHeroId, type HeroId, type UserId } from '../../ids'
import type { Context } from 'hono'
import { countScheduledCards } from '../../db/repo'
import {
  leaveBossFight,
  bossBoardView,
  resolveBossHit,
  startBossFight,
  summary,
} from '../../services'
import type { App, AppEnv } from '../../context'
import { bool, idField, jsonBody, str, strArray } from '../body'
import { fail } from '../errors'
import { judgeFor } from '../practice/judge'
import {
  drillEnv,
  gradeReviewHit,
  resolveHitTarget,
  reviewDrillLog,
  type DrillEnv,
  type ReviewHitBody,
} from '../reviewDrill'
import { combatQuiet } from '../../services'
import { bossPayload } from './payload'

export function registerGuildBoss(app: App) {
  app.get('/api/guild/boss', (c) => bossRoute(c))
  app.post('/api/guild/boss/start', (c) => startRoute(c))
  app.post('/api/guild/boss/hit', (c) => hitRoute(c))
  app.post('/api/guild/boss/leave', (c) => leaveRoute(c))
}

async function bossRoute(c: Context<AppEnv>) {
  return c.json(await bossPayload(c))
}

function heroIdsOf(body: Record<string, unknown>): HeroId[] {
  return (strArray(body, 'heroIds') ?? []).map((id) => toHeroId(id))
}

async function startRoute(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const body = await jsonBody(c)
  const bossId = str(body, 'bossId')
  const contract = str(body, 'contract') || 'standard'
  if (!bossId) return fail(c, 400, 'bossId required')
  if (countScheduledCards(deps.db, user.id) === 0) {
    return fail(c, 409, 'review some cards in practice before you fight')
  }
  const res = startBossFight(deps.db, deps.events, user.id, {
    bossId,
    contract,
    heroIds: heroIdsOf(body),
    now: Date.now(),
  })
  if (!res.ok) return fail(c, startStatus(res.error), res.error)
  return c.json({ ok: true, ...(await bossPayload(c)), state: res.state })
}

function startStatus(error: string): 400 | 404 | 409 {
  if (error === 'unknown boss') return 404
  if (error === 'unknown contract') return 400
  if (error.includes('hero')) return 400
  return 409
}

function envFor(deps: AppEnv['Variables']['deps'], userId: UserId): DrillEnv {
  return drillEnv(deps, userId, combatQuiet(deps.db, userId))
}

function readHit(body: Record<string, unknown>): ReviewHitBody {
  return {
    exerciseId: str(body, 'exerciseId'),
    cardId: idField(body, 'cardId', toCardId),
    answer: body.answer,
    timedOut: bool(body, 'timedOut'),
  }
}

async function gradeBossCard(
  c: Context<AppEnv>,
  target: Extract<ReturnType<typeof resolveHitTarget>, { card: unknown }>,
  body: ReviewHitBody,
) {
  const deps = c.get('deps')
  const user = c.get('user')!
  return gradeReviewHit({
    deps,
    user,
    card: target.card,
    def: target.def,
    body,
    judge: await judgeFor(c, target.card),
    env: envFor(deps, user.id),
    timeoutText: 'Out of time — the boss punishes the fumble.',
  })
}

async function bossHitPayload(
  c: Context<AppEnv>,
  graded: Awaited<ReturnType<typeof gradeBossCard>>,
  res: { state: NonNullable<ReturnType<typeof resolveBossHit>['state']>; history?: unknown },
) {
  const deps = c.get('deps')
  const user = c.get('user')!
  return {
    ok: true,
    result: graded.result,
    state: res.state,
    outcome: res.state.outcome,
    reward: res.state.reward ?? null,
    history: res.history,
    ...(await bossPayload(c)),
    stats: summary(deps.db, user.id),
  }
}

async function performBossHit(c: Context<AppEnv>, body: ReviewHitBody) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const target = resolveHitTarget(deps, user, body)
  if ('status' in target) return { status: target.status, error: target.error }
  const graded = await gradeBossCard(c, target, body)
  const res = resolveBossHit(deps.db, deps.events, user.id, {
    correct: graded.result.correct,
    drill: reviewDrillLog(target.card, graded),
    now: Date.now(),
  })
  if (!res.ok || !res.state) return { status: 409, error: res.error ?? 'no active boss fight' }
  return { payload: await bossHitPayload(c, graded, { state: res.state, history: res.history }) }
}

async function hitRoute(c: Context<AppEnv>) {
  const body = readHit(await jsonBody(c))
  const res = await performBossHit(c, body)
  if ('status' in res) return fail(c, res.status as 400 | 404 | 409, res.error ?? 'bad request')
  return c.json(res.payload)
}

function leaveRoute(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const res = leaveBossFight(deps.db, user.id)
  return c.json({ ok: res.ok, board: bossBoardView(deps.db, user.id) })
}
