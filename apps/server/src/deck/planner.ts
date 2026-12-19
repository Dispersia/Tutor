import type { UserId } from '../ids'
import { modelDefaultFor, type Deps } from '../context'
import { getRoleModel } from '../db/repo'
import { roleReasoning, type Role } from '../env'
import { OpenRouter } from '../llm/openrouter'
import { resolveUserKey } from '../llm/userkey'
import { llmPlanner, type Planner, llmChatPlanner, type ChatPlanner } from './plan'
import { llmReviewer, reviewedPlanner, type Reviewer } from './review'

export async function plannerFor(
  deps: Deps,
  userId: UserId,
  label?: string,
): Promise<Planner | undefined> {
  if (deps.planner) return deps.planner
  const key = await resolveUserKey(deps, userId)
  if (!key) return undefined
  const generator = llmPlanner(
    client(deps, key, userId, 'generator', label),
    modelFor(deps, userId, 'generator'),
    roleReasoning.generator,
  )
  const judge = llmReviewer(
    client(deps, key, userId, 'judge', label),
    modelFor(deps, userId, 'judge'),
    roleReasoning.judge,
  )
  return reviewedPlanner(generator, judge)
}

export async function chatPlannerFor(deps: Deps, userId: UserId): Promise<ChatPlanner | undefined> {
  if (deps.chatPlanner) return deps.chatPlanner
  const key = await resolveUserKey(deps, userId)
  if (!key) return undefined
  const or = client(deps, key, userId, 'generator')
  return llmChatPlanner(or, modelFor(deps, userId, 'generator'), roleReasoning.generator)
}

export async function reviewerFor(deps: Deps, userId: UserId): Promise<Reviewer | undefined> {
  if (deps.reviewer) return deps.reviewer
  const key = await resolveUserKey(deps, userId)
  if (!key) return undefined
  const or = client(deps, key, userId, 'judge')
  return llmReviewer(or, modelFor(deps, userId, 'judge'), roleReasoning.judge)
}

function modelFor(deps: Deps, userId: UserId, role: Role): string {
  return getRoleModel(deps.db, userId, role, modelDefaultFor(deps, role))
}

function client(deps: Deps, key: string, userId: UserId, role: Role, label?: string): OpenRouter {
  return new OpenRouter(key, deps.or.baseUrl, { role, userId, label })
}
