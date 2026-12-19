import type { GearInstanceId, HeroId, UserId } from '../../ids'
import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { users } from './users'
import { gearInstances } from './gear'

export const guildState = sqliteTable('guild_state', {
  userId: text('user_id')
    .$type<UserId>()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  fame: integer('fame').notNull().default(0),
  flagsJson: text('flags_json').notNull().default('{}'),
  lastDigestAt: integer('last_digest_at').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
})

export const guildRooms = sqliteTable(
  'guild_rooms',
  {
    userId: text('user_id')
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roomId: text('room_id').notNull(),
    built: integer('built').notNull().default(0),
    tier: integer('tier').notNull().default(1),
    layoutJson: text('layout_json').notNull().default('[]'),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.roomId] })],
)

export const heroes = sqliteTable(
  'heroes',
  {
    id: text('id').$type<HeroId>().primaryKey(),
    userId: text('user_id')
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    classId: text('class_id').notNull(),
    personality: text('personality').notNull().default('steady'),
    palette: text('palette').notNull().default('amber'),
    level: integer('level').notNull().default(1),
    xp: integer('xp').notNull().default(0),
    hp: integer('hp'),
    recoveryEndsAt: integer('recovery_ends_at').notNull().default(0),
    talentsJson: text('talents_json').notNull().default('{}'),
    offerId: text('offer_id').notNull().default(''),
    active: integer('active').notNull().default(1),
    recruitedAt: integer('recruited_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [index('idx_heroes_user').on(t.userId), index('idx_heroes_offer').on(t.userId, t.offerId)],
)

export const heroEquipment = sqliteTable(
  'hero_equipment',
  {
    heroId: text('hero_id')
      .$type<HeroId>()
      .notNull()
      .references(() => heroes.id, { onDelete: 'cascade' }),
    slot: text('slot').notNull(),
    userId: text('user_id')
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    instanceId: text('instance_id')
      .$type<GearInstanceId>()
      .notNull()
      .references(() => gearInstances.id, { onDelete: 'cascade' }),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.heroId, t.slot] }),
    index('idx_hero_equipment_user').on(t.userId),
  ],
)

export const guildQuests = sqliteTable(
  'guild_quests',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    slot: integer('slot').notNull().default(0),
    templateId: text('template_id').notNull(),
    kind: text('kind').notNull(),
    target: text('target').notNull().default(''),
    region: text('region').notNull(),
    difficulty: integer('difficulty').notNull().default(1),
    durationMs: integer('duration_ms').notNull(),
    purse: integer('purse').notNull().default(0),
    feast: integer('feast').notNull().default(0),
    party: text('party').notNull().default('locals'),
    heroIdsJson: text('hero_ids_json').notNull().default('[]'),
    startedAt: integer('started_at').notNull(),
    endsAt: integer('ends_at').notNull(),
    resolvedAt: integer('resolved_at').notNull().default(0),
    resultJson: text('result_json').notNull().default('{}'),
    storyJson: text('story_json').notNull().default('{}'),
    notifiedEndsAt: integer('notified_ends_at').notNull().default(0),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('idx_guild_quests_user').on(t.userId, t.resolvedAt)],
)

export const bossEncounters = sqliteTable('boss_encounters', {
  userId: text('user_id')
    .$type<UserId>()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  bossId: text('boss_id').notNull(),
  contract: text('contract').notNull().default('standard'),
  stateJson: text('state_json').notNull().default('{}'),
  historyJson: text('history_json').notNull().default('[]'),
  startedAt: integer('started_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
})

export const guildLog = sqliteTable(
  'guild_log',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .$type<UserId>()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    text: text('text').notNull(),
    dataJson: text('data_json').notNull().default('{}'),
    createdAt: integer('created_at').notNull(),
    seenAt: integer('seen_at').notNull().default(0),
  },
  (t) => [index('idx_guild_log_user').on(t.userId, t.seenAt)],
)
