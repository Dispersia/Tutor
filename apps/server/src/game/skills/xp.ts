import { curveLevelInfo, curveXpForLevel, PROGRESSION_CURVE } from '../curve'
import type { SkillLevelInfo } from './types'

export function skillXpForLevel(level: number): number {
  return curveXpForLevel(PROGRESSION_CURVE, level)
}

export function skillLevelInfo(xp: number): SkillLevelInfo {
  return curveLevelInfo(PROGRESSION_CURVE, xp)
}

export const ACTION_MAX_LEVEL = 100

export function actionLevelInfo(xp: number): SkillLevelInfo {
  const info = skillLevelInfo(xp)
  if (info.level < ACTION_MAX_LEVEL) return info
  return {
    level: ACTION_MAX_LEVEL,
    intoLevel: info.forNext,
    forNext: info.forNext,
    progress: 1,
  }
}

function totalXpToMax(): number {
  let total = 0
  for (let level = 1; level < ACTION_MAX_LEVEL; level++) total += skillXpForLevel(level)
  return total
}

export const ACTION_XP_TO_MAX = totalXpToMax()
