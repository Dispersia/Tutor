import type { HeroId, UserId } from '../ids'
import {
  addGuildLog,
  addHero,
  getBossEncounter,
  getHero,
  getItemCount,
  heroOfferExists,
  listGuildQuests,
  listHeroEquipment,
  listHeroes,
  saveHero,
  setHeroActive,
  setHeroTalents,
} from '../db/repo'
import type { Db } from '../db/client'
import { atomic } from '../db/repo/helpers'
import type { EventBus } from '../events'
import {
  addHeroXp,
  classDefaultBuild,
  heroLevelCapForTraining,
  classOfHero,
  heroLevelInfo,
  heroStats,
  heroXpForNext,
  recruitCost,
  tavernOffers,
  validateBuild,
  type HeroBuild,
  type HeroInput,
  type HeroView,
  type TavernOffer,
} from '../game/guild'
import { userDay } from './clock'
import { ensureGuild, roomBuilt } from './guild'
import { heroGearPieces, heroGearViews } from './guildHeroGear'
import { consumeItems } from './items'

type HeroRow = ReturnType<typeof listHeroes>[number]

function parseBuild(classId: string, json: string): HeroBuild {
  const classDef = classOfHero(classId)
  try {
    const parsed = JSON.parse(json) as HeroBuild
    if (!validateBuild(classDef, parsed)) return parsed
  } catch {}
  return classDefaultBuild(classDef.id)
}

function heroTalents(raw: string, classId: string): HeroBuild {
  return parseBuild(classId, raw)
}

function parseHeroIds(json: string): HeroId[] {
  try {
    const parsed = JSON.parse(json) as unknown
    return Array.isArray(parsed) ? (parsed.filter((v) => typeof v === 'string') as HeroId[]) : []
  } catch {
    return []
  }
}

export function heroOnQuestIds(db: Db, userId: UserId, now: number): Set<HeroId> {
  const out = new Set<HeroId>()
  for (const q of listGuildQuests(db, userId)) {
    if (q.resolvedAt > 0 || q.endsAt <= now) continue
    for (const id of parseHeroIds(q.heroIdsJson)) out.add(id)
  }
  return out
}

export function heroLevelCap(db: Db, userId: UserId): number {
  return roomBuilt(db, userId, 'training_yard') ? heroLevelCapForTraining(1) : 10
}

function trainingXpMult(db: Db, userId: UserId): number {
  return roomBuilt(db, userId, 'training_yard') ? 1.1 : 1
}

function heroRosterCap(db: Db, userId: UserId): number {
  return roomBuilt(db, userId, 'tavern') ? 4 : 3
}

export function heroInputOf(db: Db, userId: UserId, row: HeroRow): HeroInput {
  const classDef = classOfHero(row.classId)
  const talents = heroTalents(row.talentsJson, row.classId)
  const gear = heroGearPieces(db, userId, row.id)
  return {
    id: row.id,
    name: row.name,
    classId: classDef.id,
    level: row.level,
    personality: row.personality,
    palette: row.palette,
    talents,
    hp: row.hp,
    gear,
  }
}

function statusOf(row: HeroRow, onQuest: boolean, now: number): HeroView['status'] {
  if (onQuest) return 'quest'
  if (row.recoveryEndsAt > now) return 'recovering'
  return 'idle'
}

function viewLabel(row: HeroRow, classDef: ReturnType<typeof classOfHero>) {
  return {
    id: row.id,
    name: row.name,
    classId: classDef.id,
    className: classDef.name,
    classIcon: classDef.icon,
    role: classDef.role,
    personality: row.personality,
    palette: row.palette,
  }
}

function viewProgress(row: HeroRow, info: ReturnType<typeof heroLevelInfo>, cap: number) {
  return {
    level: row.level,
    levelCap: cap,
    xp: info.intoLevel,
    xpForNext: heroXpForNext(row.level),
  }
}

function viewName(
  row: HeroRow,
  classDef: ReturnType<typeof classOfHero>,
  info: ReturnType<typeof heroLevelInfo>,
  cap: number,
) {
  return { ...viewLabel(row, classDef), ...viewProgress(row, info, cap) }
}

function viewPresence(row: HeroRow, onQuest: boolean, now: number) {
  return {
    active: row.active === 1,
    status: statusOf(row, onQuest, now),
    recoveryEndsAt: row.recoveryEndsAt,
  }
}

interface ViewIdentityReq {
  row: HeroRow
  classDef: ReturnType<typeof classOfHero>
  info: ReturnType<typeof heroLevelInfo>
  cap: number
  onQuest: boolean
  now: number
}

function viewIdentity(req: ViewIdentityReq) {
  return {
    ...viewName(req.row, req.classDef, req.info, req.cap),
    ...viewPresence(req.row, req.onQuest, req.now),
  }
}

function viewVitals(row: HeroRow, stats: ReturnType<typeof heroStats>) {
  return {
    hp: row.hp,
    maxHp: stats.maxHp,
    mp: stats.maxMp,
    maxMp: stats.maxMp,
    stats,
  }
}

function viewKit(
  db: Db,
  userId: UserId,
  row: HeroRow,
  classDef: ReturnType<typeof classOfHero>,
  input: HeroInput,
) {
  const gearRows = listHeroEquipment(db, userId).filter((e) => e.heroId === row.id)
  return {
    build: input.talents,
    actives: classDef.actives,
    passives: classDef.passives,
    gear: heroGearViews(db, userId, gearRows),
    tags: classDef.tags,
  }
}

function heroViewOf(db: Db, userId: UserId, row: HeroRow, now: number): HeroView {
  const classDef = classOfHero(row.classId)
  const input = heroInputOf(db, userId, row)
  const stats = heroStats(input)
  const onQuest = heroOnQuestIds(db, userId, now).has(row.id)
  const cap = heroLevelCap(db, userId)
  return {
    ...viewIdentity({
      row,
      classDef,
      info: heroLevelInfo(row.xp, cap),
      cap,
      onQuest,
      now,
    }),
    ...viewVitals(row, stats),
    ...viewKit(db, userId, row, classDef, input),
  }
}

export interface TavernOfferView extends TavernOffer {
  recruited: boolean
  free: boolean
  canAfford: boolean
}

function offerView(offer: TavernOffer, rosterCount: number, coins: number): TavernOfferView {
  const cost = recruitCost(offer, rosterCount)
  return {
    ...offer,
    cost,
    free: cost === 0,
    recruited: false,
    canAfford: coins >= cost,
  }
}

export function tavernView(db: Db, userId: UserId, now = Date.now()) {
  ensureGuild(db, userId)
  const day = userDay(db, userId, now)
  const rows = listHeroes(db, userId)
  const coins = getItemCount(db, userId, 'coins')
  const offers = tavernOffers(userId, day).map((offer) => ({
    ...offerView(offer, rows.length, coins),
    recruited: heroOfferExists(db, userId, offer.id),
  }))
  return {
    day,
    coins,
    rosterCap: heroRosterCap(db, userId),
    activeCount: rows.filter((r) => r.active === 1).length,
    rosterCount: rows.length,
    offers,
    heroes: rows.map((row) => heroViewOf(db, userId, row, now)),
  }
}

function offerProblem(db: Db, userId: UserId, offerId: string, now: number) {
  const day = userDay(db, userId, now)
  const offer = tavernOffers(userId, day).find((o) => o.id === offerId)
  if (!offer) return { error: 'that offer is no longer available' }
  if (heroOfferExists(db, userId, offerId)) return { error: 'already recruited' }
  const rows = listHeroes(db, userId)
  const cost = recruitCost(offer, rows.length)
  if (getItemCount(db, userId, 'coins') < cost) return { error: 'not enough coins' }
  return { offer, rows, cost }
}

function insertRecruit(db: Db, userId: UserId, offer: TavernOffer, active: boolean) {
  const classDef = classOfHero(offer.classId)
  const heroId = addHero(db, {
    userId,
    name: offer.name,
    classId: classDef.id,
    personality: offer.personality,
    palette: offer.palette,
    offerId: offer.id,
    active,
    talentsJson: JSON.stringify(classDefaultBuild(classDef.id)),
  })
  return { heroId, classDef }
}

function announceRecruit(
  db: Db,
  bus: EventBus,
  userId: UserId,
  info: { offer: TavernOffer; heroId: string; classDefId: string; classDefName: string },
): void {
  addGuildLog(db, userId, {
    kind: 'hero',
    text: `${info.offer.name} the ${info.classDefName} joined the guild.`,
    data: { heroId: info.heroId, classId: info.classDefId },
  })
  bus.emit('hero.recruited', { userId, heroId: info.heroId, classId: info.classDefId })
}

function recruitTx(db: Db, bus: EventBus, userId: UserId, offerId: string, now: number) {
  ensureGuild(db, userId)
  const check = offerProblem(db, userId, offerId, now)
  if ('error' in check) return { ok: false as const, error: check.error! }
  const { offer, rows, cost } = check
  if (cost > 0) consumeItems(db, bus, userId, [{ item: 'coins', count: cost }])
  const active = rows.filter((r) => r.active === 1).length < heroRosterCap(db, userId)
  const { heroId, classDef } = insertRecruit(db, userId, offer, active)
  announceRecruit(db, bus, userId, {
    offer,
    heroId,
    classDefId: classDef.id,
    classDefName: classDef.name,
  })
  return { ok: true as const, heroId, cost }
}

export const recruitHero = atomic(recruitTx)

function setActiveTx(db: Db, userId: UserId, heroId: HeroId, active: boolean) {
  const hero = getHero(db, userId, heroId)
  if (!hero) return { ok: false as const, error: 'hero not found' }
  if (active) {
    const activeCount = listHeroes(db, userId).filter(
      (r) => r.active === 1 && r.id !== heroId,
    ).length
    if (activeCount >= 3) return { ok: false as const, error: 'roster already has 3 active heroes' }
  }
  setHeroActive(db, userId, heroId, active)
  return { ok: true as const }
}

export const setHeroActiveState = atomic(setActiveTx)

function setTalentsTx(db: Db, userId: UserId, heroId: HeroId, build: HeroBuild) {
  const hero = getHero(db, userId, heroId)
  if (!hero) return { ok: false as const, error: 'hero not found' }
  if (getBossEncounter(db, userId)) {
    return { ok: false as const, error: 'talents are locked during a boss fight' }
  }
  const error = validateBuild(classOfHero(hero.classId), build)
  if (error) return { ok: false as const, error }
  setHeroTalents(db, userId, heroId, JSON.stringify(build))
  return { ok: true as const }
}

export const setHeroTalentsState = atomic(setTalentsTx)

export function awardHeroXp(
  db: Db,
  bus: EventBus,
  userId: UserId,
  heroId: HeroId,
  amount: number,
): { heroId: HeroId; name: string; xp: number; level: number; levelUp: boolean } | undefined {
  const hero = getHero(db, userId, heroId)
  if (!hero) return undefined
  const cap = heroLevelCap(db, userId)
  const gained = Math.max(0, Math.round(amount * trainingXpMult(db, userId)))
  const result = addHeroXp(hero.level, hero.xp, gained, cap)
  saveHero(db, userId, heroId, { level: result.level, xp: result.xp })
  if (result.levelUp) bus.emit('hero.leveled', { userId, heroId, level: result.level })
  return { heroId, name: hero.name, xp: gained, level: result.level, levelUp: result.levelUp }
}

function restTx(db: Db, userId: UserId, now: number) {
  const onQuest = heroOnQuestIds(db, userId, now)
  let rested = 0
  for (const row of listHeroes(db, userId)) {
    if (onQuest.has(row.id)) continue
    if (row.hp === null && row.recoveryEndsAt === 0) continue
    saveHero(db, userId, row.id, { hp: null, recoveryEndsAt: 0 })
    rested += 1
  }
  if (rested > 0)
    addGuildLog(db, userId, { kind: 'rest', text: 'The heroes rested at the tavern.' })
  return { ok: true as const, rested }
}

export const restHeroes = atomic(restTx)
