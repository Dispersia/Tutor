import type { UserId } from '../ids'
import type { Deps } from '../context'
import { getModel } from '../db/repo'
import { roleReasoning } from '../env'
import { OpenRouter } from '../llm/openrouter'
import { resolveUserKey } from '../llm/userkey'
import { llmPlanner, type Planner, llmChatPlanner, type ChatPlanner } from './plan'
import { llmReviewer, reviewedPlanner, type Reviewer } from './review'

export async function plannerFor(deps: Deps, userId: UserId): Promise<Planner | undefined> {
  if (deps.planner) return deps.planner
  const key = await resolveUserKey(deps, userId)
  if (!key) return undefined
  const model = getModel(deps.db, userId, deps.defaultModel)
  const or = new OpenRouter(key, deps.or.baseUrl)
  return reviewedPlanner(
    llmPlanner(or, model, roleReasoning.generator),
    llmReviewer(or, model, roleReasoning.judge),
  )
}

export async function chatPlannerFor(deps: Deps, userId: UserId): Promise<ChatPlanner | undefined> {
  if (deps.chatPlanner) return deps.chatPlanner
  const key = await resolveUserKey(deps, userId)
  if (!key) return undefined
  const model = getModel(deps.db, userId, deps.defaultModel)
  return llmChatPlanner(new OpenRouter(key, deps.or.baseUrl), model, roleReasoning.generator)
}

export async function reviewerFor(deps: Deps, userId: UserId): Promise<Reviewer | undefined> {
  if (deps.reviewer) return deps.reviewer
  const key = await resolveUserKey(deps, userId)
  if (!key) return undefined
  const model = getModel(deps.db, userId, deps.defaultModel)
  return llmReviewer(new OpenRouter(key, deps.or.baseUrl), model, roleReasoning.judge)
}
