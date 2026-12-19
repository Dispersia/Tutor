import type { CardId, UserId } from '../../ids'
import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { users } from './users'

export const awayHaul = sqliteTable('away_haul', {
  userId: text('user_id')
    .$type<UserId>()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  awayMs: integer('away_ms').notNull().default(0),
  gainedJson: text('gained_json').notNull().default('{}'),
  xpJson: text('xp_json').notNull().default('{}'),
  levelupsJson: text('levelups_json').notNull().default('[]'),
  eventsJson: text('events_json').notNull().default('[]'),
  createdAt: integer('created_at').notNull(),
})

export const dailyCounters = sqliteTable(
  'daily_counters',
  {
    userId: text('user_id')
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    day: text('day').notNull(),
    key: text('key').notNull(),
    value: integer('value').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day, t.key] })],
)

export const commissions = sqliteTable(
  'commissions',
  {
    userId: text('user_id')
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    day: text('day').notNull(),
    templateId: text('template_id').notNull(),
    claimedAt: integer('claimed_at').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
)

export const collectionEntries = sqliteTable(
  'collection_entries',
  {
    userId: text('user_id')
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    key: text('key').notNull(),
    count: integer('count').notNull().default(1),
    firstAt: integer('first_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind, t.key] })],
)

export const workshopUpgrades = sqliteTable(
  'workshop_upgrades',
  {
    userId: text('user_id')
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    upgradeId: text('upgrade_id').notNull(),
    boughtAt: integer('bought_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.upgradeId] })],
)

export const combatMisses = sqliteTable(
  'combat_misses',
  {
    userId: text('user_id')
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    cardId: text('card_id').$type<CardId>().notNull(),
    missedAt: integer('missed_at').notNull(),
    count: integer('count').notNull().default(1),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.cardId] }),
    index('idx_combat_misses_user').on(t.userId, t.missedAt),
  ],
)
