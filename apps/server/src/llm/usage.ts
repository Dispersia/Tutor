import type { UserId } from '../ids'
import type { Role } from '../env'

export interface UsageEvent {
  model: string
  role?: Role
  label?: string
  userId?: UserId
  promptTokens: number
  completionTokens: number
  totalTokens: number
  costUsd: number
}

export type UsageSink = (event: UsageEvent) => void

let sink: UsageSink | undefined

export function setUsageSink(next?: UsageSink): void {
  sink = next
}

export function recordUsage(event: UsageEvent): void {
  sink?.(event)
}
