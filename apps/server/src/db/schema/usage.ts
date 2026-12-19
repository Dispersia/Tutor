import type { UserId } from '../../ids'
import { index, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { users } from './users'

export const llmUsage = sqliteTable(
  'llm_usage',
  {
    id: text('id').primaryKey(),
    at: integer('at').notNull(),
    userId: text('user_id')
      .$type<UserId>()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    model: text('model').notNull(),
    label: text('label'),
    promptTokens: integer('prompt_tokens').notNull().default(0),
    completionTokens: integer('completion_tokens').notNull().default(0),
    totalTokens: integer('total_tokens').notNull().default(0),
    costUsd: real('cost_usd').notNull().default(0),
  },
  (t) => [index('idx_llm_usage_at').on(t.at), index('idx_llm_usage_label').on(t.label)],
)
