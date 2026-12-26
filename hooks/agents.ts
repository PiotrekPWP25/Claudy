// Tokens of the other coding agents on this computer, read from the logs they keep.
// Pure: which files hold them, how to read a line, how to add up days. `register.tsx` does the reading.

import type { AgentId, Agents, Mark } from '../types'
import { dayKey, formatTokens, shiftDay } from './pet.js'

export const AGENTS: readonly { id: AgentId; name: string; emoji: string }[] = [
  { id: 'antigravity', name: 'AntiGravity', emoji: '🛸' },
]

/** Off until `/pet-agenci wlacz`: nothing of another agent's is read before that. */
export const NO_AGENTS: Agents = { isOn: false, days: {}, logs: {} }

/** How many days are kept and how old a log may be to be read. */
export const AGENT_DAYS = 30
export const AGENT_MAX_AGE_MS = (AGENT_DAYS + 1) * 86_400_000

const DAY = /^\d{4}-\d{2}-\d{2}$/
const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0)

/** One model response: `id` is the same wherever the response is written, so a copy counts once. */
export type Spend = { id: string; file: string; step: number; day: string; used: number }

/** AntiGravity keeps one folder per surface (CLI, desktop app, IDE), one log per conversation. */
export const antigravityRoots = (home: string): string[] =>
  ['antigravity-cli', 'antigravity', 'antigravity-ide'].map(surface => `${home}/.gemini/${surface}/brain`)

export const antigravityLog = (conversation: string): string => `${conversation}/.system_generated/logs/transcript.jsonl`

function spendOf(file: string, step: unknown, when: unknown, used: number): Spend | undefined {
  const ms = typeof when === 'string' ? Date.parse(when) : Number.NaN

  return typeof step === 'number' && Number.isFinite(ms) && used > 0 ? { id: `${file}#${step}`, file, step, day: dayKey(ms), used } : undefined
}

/** The responses in a piece of an AntiGravity log. The cache is a field of its own there. */
export function antigravitySpends(file: string, text: string): Spend[] {
  const out: Spend[] = []

  for (const line of text.split('\n')) {
    // Most lines are long tool results: parse only the ones with a count.
    if (!line.includes('"output_tokens"')) {
      continue
    }

    try {
      const row = JSON.parse(line) as Record<string, unknown>
      const spend = spendOf(file, row.step_index, row.created_at, count(row.input_tokens) + count(row.output_tokens))

      if (spend !== undefined) {
        out.push(spend)
      }
    } catch {
      // Not a whole line of JSON: skip it.
    }
  }

  return out
}

/** Adds responses to those seen so far; one seen again counts at its highest. */
export function collect(seen: Map<string, Spend>, spends: readonly Spend[]): void {
  for (const s of spends) {
    if (s.used > (seen.get(s.id)?.used ?? 0)) {
      seen.set(s.id, s)
    }
  }
}

/**
 * Adds one conversation's responses not counted yet to `days`. agy shortens long logs, so what is left of a log
 * says nothing of the whole: `mark` is the last response counted, which may still have grown.
 */
export function countNew(days: Record<string, number>, mark: Mark | undefined, spends: Iterable<Spend>): { days: Record<string, number>; mark: Mark | undefined } {
  const out = { ...days }
  let last = mark

  for (const { step, day, used } of [...spends].sort((a, b) => a.step - b.step)) {
    const had = last === undefined || step > last.step ? 0 : step === last.step ? last.used : Infinity

    if (used > had) {
      out[day] = (out[day] ?? 0) + used - had
      last = { step, day, used }
    }
  }

  return { days: out, mark: last }
}

/** Takes in what was read of the logs; the same object when nothing changed. */
export function mergeAgent(data: Agents, id: AgentId, seen: Iterable<Spend>, today: string): Agents {
  const oldest = shiftDay(today, AGENT_DAYS - 1)
  const byLog = new Map<string, Spend[]>()

  for (const spend of seen) {
    const log = byLog.get(spend.file)

    if (log === undefined) {
      byLog.set(spend.file, [spend])
    } else {
      log.push(spend)
    }
  }

  let days = data.days[id] ?? {}
  const logs = { ...data.logs }

  for (const [file, spends] of byLog) {
    const counted = countNew(days, logs[file], spends)
    days = counted.days

    if (counted.mark !== undefined) {
      logs[file] = counted.mark
    }
  }

  const after: Agents = {
    ...data,
    days: { ...data.days, [id]: Object.fromEntries(Object.entries(days).filter(([day]) => day >= oldest && day <= today)) },
    // A log whose last response is this old has nothing in the days kept.
    logs: Object.fromEntries(Object.entries(logs).filter(([, mark]) => mark.day >= oldest)),
  }

  return JSON.stringify([after.days[id], after.logs]) === JSON.stringify([data.days[id] ?? {}, data.logs]) ? data : after
}

/** Whatever the store held, made safe. */
export function cleanAgents(value: unknown): Agents {
  const raw = (typeof value === 'object' && value !== null ? value : {}) as { isOn?: unknown; days?: unknown; logs?: unknown }
  const object = (map: unknown) => (typeof map === 'object' && map !== null ? map : {}) as Record<string, unknown>
  // Days kept without the marks they were counted to would be counted twice: read again instead.
  const stored = raw.logs === undefined ? {} : object(raw.days)
  const logs: Agents['logs'] = {}

  for (const [file, value] of Object.entries(object(raw.logs))) {
    const { step, day, used } = object(value)

    if (typeof step === 'number' && typeof day === 'string' && DAY.test(day) && typeof used === 'number') {
      logs[file] = { step, day, used }
    }
  }

  const days: Agents['days'] = {}

  for (const { id } of AGENTS) {
    const map = stored[id]

    if (typeof map === 'object' && map !== null) {
      days[id] = Object.fromEntries(
        Object.entries(map)
          .map(([day, used]) => [day, count(used)] as const)
          .filter(([day, used]) => DAY.test(day) && used > 0),
      )
    }
  }

  return { isOn: raw.isOn === true, days, logs }
}

export type AgentRow = { id: AgentId; name: string; emoji: string; today: number; week: number }

/** The agents with any tokens kept, with today's and the last 7 days'. */
export function agentRows(data: Agents, today: string): AgentRow[] {
  return AGENTS.filter(a => Object.keys(data.days[a.id] ?? {}).length > 0).map(a => {
    const days = data.days[a.id] ?? {}
    let week = 0

    for (let i = 0; i < 7; i += 1) {
      week += days[shiftDay(today, i)] ?? 0
    }

    return { ...a, today: days[today] ?? 0, week }
  })
}

export const agentText = (row: AgentRow): string => `${row.emoji} ${row.name}: dziś ${formatTokens(row.today)} · 7 dni ${formatTokens(row.week)}`

export type AgentsCommand = { kind: 'show' } | { kind: 'on' } | { kind: 'off' } | { kind: 'error'; text: string }

/** `/pet-agenci [wlacz | wylacz | odswiez]` */
export function parseAgents(args: string): AgentsCommand {
  switch (args.trim().toLowerCase()) {
    case '':
    case 'odswiez':
    case 'odśwież':
      return { kind: 'show' }
    case 'wlacz':
    case 'włącz':
    case 'on':
      return { kind: 'on' }
    case 'wylacz':
    case 'wyłącz':
    case 'off':
      return { kind: 'off' }
    default:
      return { kind: 'error', text: 'Użycie: /pet-agenci · /pet-agenci wlacz · /pet-agenci wylacz' }
  }
}
