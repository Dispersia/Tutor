import type { UserId } from '../ids'
import {
  addGuildLog,
  getGuildState,
  listGuildQuests,
  resolveGuildQuest,
  saveHero,
} from '../db/repo'
import type { Db } from '../db/client'
import { inTransaction } from '../db/repo/helpers'
import type { EventBus } from '../events'
import {
  DURATION_REWARD_MULT,
  QUEST_KIND_BY_ID,
  QUEST_RECOVERY_MS,
  REGION_BY_ID,
  REGIONS,
  baseQuantity,
  difficultyOf,
  questReward,
  questRumourFlag,
  questStory,
  rollQuestSuccess,
  type QuestReward,
  type QuestStory,
} from '../game/guild'
import { addFame, ensureGuild, mapComfort, parseFlags, roomBuilt, saveFlags } from './guild'
import { awardHeroXp } from './guildHeroes'
import {
  chanceFor,
  heroAvgLevel,
  heroNames,
  mergedQuestEffects,
  parseHeroIds,
  questHeroRows,
  type HeroRow,
  type QuestRow,
} from './guildQuestShared'
import { grantFixedItems } from './items'

interface SettleCtx {
  db: Db
  bus: EventBus
  userId: UserId
  now: number
}

function durationKey(ms: number): string {
  if (ms <= 60_000) return 'quick'
  if (ms <= 300_000) return 'standard'
  return 'long'
}

function durationMult(row: QuestRow): number {
  return DURATION_REWARD_MULT[durationKey(row.durationMs)] ?? 1
}

function rewardContext(ctx: SettleCtx, row: QuestRow) {
  const region = REGION_BY_ID.get(row.region) ?? REGIONS[0]!
  const heroes =
    row.party === 'heroes' ? questHeroRows(ctx.db, ctx.userId, parseHeroIds(row.heroIdsJson)) : []
  const effects = mergedQuestEffects(heroes)
  if (roomBuilt(ctx.db, ctx.userId, 'shop')) effects.goldPct = (effects.goldPct ?? 0) + 0.1
  return { region, heroes, effects }
}

function rewardStatic(
  row: QuestRow,
  built: ReturnType<typeof rewardContext>,
  difficulty: ReturnType<typeof difficultyOf>,
  mult: number,
) {
  return {
    id: row.id,
    kind: row.kind as 'gather' | 'hunt' | 'explore',
    target: row.target,
    region: built.region,
    difficulty,
    durationMult: mult,
    party: row.party === 'heroes' ? ('heroes' as const) : ('locals' as const),
  }
}

function rewardQuantity(
  ctx: SettleCtx,
  row: QuestRow,
  difficulty: ReturnType<typeof difficultyOf>,
  mult: number,
): number {
  const comfort = mapComfort(ctx.db, ctx.userId)
  const baseQty = baseQuantity(difficulty, mult, Math.floor(comfort.total / 12))
  const feastMult = row.feast === 1 ? 1.2 : 1
  const vault = roomBuilt(ctx.db, ctx.userId, 'vault') ? 1 : 0
  return Math.round(baseQty * feastMult) + vault
}

function rewardInput(ctx: SettleCtx, row: QuestRow, success: boolean) {
  const built = rewardContext(ctx, row)
  const difficulty = difficultyOf(row.difficulty)
  const mult = durationMult(row)
  const quantity = rewardQuantity(ctx, row, difficulty, mult)
  return {
    input: {
      ...rewardStatic(row, built, difficulty, mult),
      success,
      quantity,
      avgLevel: heroAvgLevel(built.heroes),
      purse: row.purse,
      effects: built.effects,
      heroNames: heroNames(built.heroes),
    },
    heroes: built.heroes,
    region: built.region,
  }
}

function settleHeroXp(ctx: SettleCtx, xp: number, heroes: HeroRow[]): string[] {
  const ups: string[] = []
  for (const hero of heroes) {
    const res = awardHeroXp(ctx.db, ctx.bus, ctx.userId, hero.id, xp)
    if (res?.levelUp) ups.push(`${res.name} reached level ${res.level}`)
    const recovery = roomBuilt(ctx.db, ctx.userId, 'tavern')
      ? QUEST_RECOVERY_MS * 0.75
      : QUEST_RECOVERY_MS
    saveHero(ctx.db, ctx.userId, hero.id, { recoveryEndsAt: ctx.now + recovery })
  }
  return ups
}

function saveRumour(db: Db, userId: UserId, rumour: string): void {
  const state = getGuildState(db, userId)!
  const flags = parseFlags(state.flagsJson)
  flags[rumour] = true
  saveFlags(db, userId, flags)
}

function emitResolved(ctx: SettleCtx, row: QuestRow, success: boolean): void {
  ctx.bus.emit('quest.resolved', {
    userId: ctx.userId,
    questId: row.id,
    kind: row.kind,
    region: row.region,
    party: row.party,
    success,
  })
}

function storeSettled(
  ctx: SettleCtx,
  row: QuestRow,
  reward: QuestReward,
  story: QuestStory,
  success: boolean,
): void {
  resolveGuildQuest(ctx.db, ctx.userId, row.id, {
    resultJson: JSON.stringify(reward),
    storyJson: JSON.stringify(story),
    at: ctx.now,
  })
  addGuildLog(ctx.db, ctx.userId, {
    kind: 'quest',
    text: `${story.title}: ${success ? 'success' : 'partial success'}`,
    data: { questId: row.id, success, story, reward },
  })
  emitResolved(ctx, row, success)
}

function builtStory(
  ctx: SettleCtx,
  row: QuestRow,
  built: ReturnType<typeof rewardInput>,
  success: boolean,
  heroNamesList: string[],
): QuestStory {
  const kind = row.kind as 'gather' | 'hunt' | 'explore'
  return questStory({
    id: row.id,
    kind,
    target: row.target,
    region: built.region,
    party: row.party === 'heroes' ? 'heroes' : 'locals',
    success,
    heroNames: heroNamesList,
    kindName: QUEST_KIND_BY_ID.get(kind)!.name,
  })
}

function settleOne(ctx: SettleCtx, row: QuestRow): void {
  const chance = chanceFor(ctx.db, ctx.userId, row, ctx.now)
  const success = rollQuestSuccess(row.id, chance)
  const built = rewardInput(ctx, row, success)
  const reward = questReward(built.input)
  grantFixedItems(ctx.db, ctx.bus, ctx.userId, [...reward.objective, ...reward.bonus])
  reward.heroLevelUps = settleHeroXp(ctx, reward.xp, built.heroes)
  addFame(ctx.db, ctx.bus, ctx.userId, reward.fame)
  const story = builtStory(ctx, row, built, success, heroNames(built.heroes))
  const kind = row.kind as 'gather' | 'hunt' | 'explore'
  const rumour = questRumourFlag({ kind, region: built.region, success })
  if (rumour) saveRumour(ctx.db, ctx.userId, rumour)
  storeSettled(ctx, row, reward, story, success)
}

export function settleGuildQuests(db: Db, bus: EventBus, userId: UserId, now = Date.now()): number {
  ensureGuild(db, userId)
  const due = listGuildQuests(db, userId).filter((q) => q.resolvedAt === 0 && q.endsAt <= now)
  if (!due.length) return 0
  inTransaction(db, (tx) => {
    const ctx: SettleCtx = { db: tx, bus, userId, now }
    for (const row of due) settleOne(ctx, row)
  })
  return due.length
}
