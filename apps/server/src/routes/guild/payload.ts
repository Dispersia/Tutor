import { toCardId, type CardId } from '../../ids'
import type { Context } from 'hono'
import { countScheduledCards } from '../../db/repo'
import type { AppEnv, Deps } from '../../context'
import { combatQuiet } from '../../services'
import {
  bossBoardView,
  gearInventoryForHeroes,
  hallView,
  questBoardView,
  settleGuildQuests,
  tavernView,
} from '../../services'
import type { PublicUser } from '../../db/repo'
import { buildReviewDrill, drillEnv } from '../reviewDrill'

function cardSet(ids: { cardId: string }[]): Set<CardId> {
  return new Set(ids.map((h) => toCardId(h.cardId)))
}

async function bossDrillFor(
  deps: Deps,
  user: PublicUser,
  history: { cardId: string }[],
): Promise<Awaited<ReturnType<typeof buildReviewDrill>>> {
  const env = drillEnv(deps, user.id, combatQuiet(deps.db, user.id))
  return buildReviewDrill({ deps, user, env, exclude: cardSet(history) })
}

export async function bossPayload(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const now = Date.now()
  settleGuildQuests(deps.db, deps.events, user.id, now)
  const board = bossBoardView(deps.db, user.id, now)
  const instance =
    board.encounter?.state.outcome === 'ongoing'
      ? await bossDrillFor(deps, user, board.encounter.history)
      : null
  return {
    ...board,
    instance: instance?.instance ?? null,
    reviewCount: countScheduledCards(deps.db, user.id),
  }
}

export async function guildPayload(c: Context<AppEnv>) {
  const deps = c.get('deps')
  const user = c.get('user')!
  const now = Date.now()
  settleGuildQuests(deps.db, deps.events, user.id, now)
  const hall = hallView(deps.db, user.id, now)
  const tavern = tavernView(deps.db, user.id, now)
  const gear = gearInventoryForHeroes(deps.db, user.id)
  const quests = questBoardView(deps.db, deps.events, user.id, now)
  const boss = await bossPayload(c)
  return { ...hall, tavern, gear, quests, boss }
}
