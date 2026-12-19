import { env } from '../apps/server/src/env'
import { openDb } from '../apps/server/src/db/client'
import { usageSummary, type UsageSummary } from '../apps/server/src/db/repo'

const args = process.argv.slice(2)
const since = sinceMs()
const label = flagValue('--label')

const { db, sqlite } = openDb(`${env.dataDir.replace(/\/+$/, '')}/tutor.db`)
const rows = usageSummary(db, since).filter((row) => !label || row.label === label)
printRows(rows)
sqlite.close()

function flagValue(flag: string): string | undefined {
  const i = args.indexOf(flag)
  return i < 0 ? undefined : args[i + 1]
}

function sinceMs(): number | undefined {
  const raw = flagValue('--since')
  if (raw === undefined) return undefined
  const asNumber = Number(raw)
  const ms = Number.isFinite(asNumber) && raw.trim() !== '' ? asNumber : Date.parse(raw)
  return Number.isFinite(ms) ? ms : undefined
}

function printRows(rows: UsageSummary[]): void {
  if (!rows.length) {
    console.log('no LLM usage recorded (grow a deck, then run this again)')
    return
  }
  for (const row of rows) console.log(line(row))
  const total = rows.reduce((sum, row) => sum + row.costUsd, 0)
  console.log(`\ntotal $${total.toFixed(4)} across ${rows.reduce((s, r) => s + r.calls, 0)} calls`)
}

function line(row: UsageSummary): string {
  const cost = `$${row.costUsd.toFixed(4)}`
  const tokens = `${row.promptTokens} in / ${row.completionTokens} out`
  return `${row.label ?? '(unlabeled)'} | ${row.role} | ${row.model} | ${row.calls} calls | ${tokens} | ${cost}`
}
