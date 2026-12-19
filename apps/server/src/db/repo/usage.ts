import type { UserId } from '../../ids'
import { gt, sql } from 'drizzle-orm'
import type { Db } from '../client'
import { llmUsage } from '../schema'
import { id, now } from './helpers'

export interface UsageRow {
  role: string
  model: string
  userId?: UserId
  label?: string
  promptTokens: number
  completionTokens: number
  totalTokens: number
  costUsd: number
}

export interface UsageSummary {
  label: string | null
  role: string
  model: string
  calls: number
  promptTokens: number
  completionTokens: number
  costUsd: number
}

export function recordLlmUsage(db: Db, row: UsageRow): void {
  db.insert(llmUsage)
    .values({ id: id(), at: now(), ...row })
    .run()
}

export function usageSummary(db: Db, since?: number): UsageSummary[] {
  return db
    .select({
      label: llmUsage.label,
      role: llmUsage.role,
      model: llmUsage.model,
      calls: sql<number>`count(*)`,
      promptTokens: sql<number>`sum(${llmUsage.promptTokens})`,
      completionTokens: sql<number>`sum(${llmUsage.completionTokens})`,
      costUsd: sql<number>`sum(${llmUsage.costUsd})`,
    })
    .from(llmUsage)
    .where(since === undefined ? undefined : gt(llmUsage.at, since))
    .groupBy(llmUsage.label, llmUsage.role, llmUsage.model)
    .orderBy(sql`sum(${llmUsage.costUsd}) desc`)
    .all()
}
