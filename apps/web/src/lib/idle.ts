import { formatInterval, idleProduces } from '@tutor/core'
import type { IdleRigDTO, SkillDTO } from './skills'

export const fmtInterval = formatInterval

export function rigRunning(rig: IdleRigDTO | null | undefined, now: number): boolean {
  return Boolean(rig?.active && rig.runEndsAt > now)
}

export function rigGainedSince(
  rig: IdleRigDTO | null,
  since: number,
  now: number,
): Record<string, number> {
  if (!rig || !rigRunning(rig, now)) return {}
  const dt = (Math.min(now, rig.runEndsAt) - since) / 1000
  if (dt <= 0 || rig.intervalSec <= 0) return {}
  return idleProduces(rig.crafts + dt / rig.intervalSec, rig.produces).produced
}

export function rigGain(rig: IdleRigDTO | null, item: string, since: number, now: number): number {
  if (!rig) return 0
  return rigGainedSince(rig, since, now)[item] ?? 0
}

function rigRunStartMs(rig: { runEndsAt: number; runStartedAt: number; runSec: number }): number {
  return rig.runStartedAt > 0 ? rig.runStartedAt : rig.runEndsAt - rig.runSec * 1000
}

export function rigRunLengthSec(rig: {
  runEndsAt: number
  runStartedAt: number
  runSec: number
}): number {
  return (rig.runEndsAt - rigRunStartMs(rig)) / 1000
}

export function rigGatheredTotal(rig: IdleRigDTO | null, now: number): Record<string, number> {
  if (!rig || !rigRunning(rig, now)) return {}
  const dt = (Math.min(now, rig.runEndsAt) - rigRunStartMs(rig)) / 1000
  if (dt <= 0 || rig.intervalSec <= 0) return {}
  return idleProduces(dt / rig.intervalSec, rig.produces).produced
}

export function rigSecondsLeft(rig: IdleRigDTO | null, now: number): number {
  if (!rig) return 0
  return Math.max(0, Math.round((rig.runEndsAt - now) / 1000))
}

export function fmtClock(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.round(s / 60)}m`
  const h = Math.floor(s / 3600)
  const m = Math.round((s % 3600) / 60)
  if (m === 0) return `${h}h`
  if (m === 60) return `${h + 1}h`
  return `${h}h ${m}m`
}

export function itemRigs(skills: SkillDTO[], now: number): Map<string, IdleRigDTO> {
  const map = new Map<string, IdleRigDTO>()
  for (const s of skills) {
    for (const a of s.actions) {
      if (!rigRunning(a.idle, now)) continue
      for (const p of a.idle!.produces) {
        if (!map.has(p.item)) map.set(p.item, a.idle!)
      }
    }
  }
  return map
}

export function anyRigActive(skills: SkillDTO[], now: number): boolean {
  return skills.some((s) => s.actions.some((a) => rigRunning(a.idle, now)))
}
