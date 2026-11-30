import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionRateLimit } from 'claude-code'

import type { Activity, LimitWindow, PetData } from '../types'
import {
  ACTIVITY_TEXT,
  EMPTY,
  LIMIT_GOAL,
  SKINS,
  activityFor,
  barSvg,
  baseFor,
  calendarSvg,
  clean,
  dayKey,
  isUnlocked,
  mood,
  nextSkin,
  petSvg,
  recordLimit,
  streak,
} from './pet.js'

// Fully local: no model calls, no network. The 5-hour limit readings come from
// the engine's own usage figures and are kept in the plugin's own store.

const PANE = 'crab-pet'
// v2: the streak is counted from the 5-hour limit, not from finished turns.
const STORE_KEY = 'pet-v2'
const pet = atom({ plugin: 'crab-pet', key: 'pet' } as const, EMPTY, { shape: 'limits-1' })
const activity = atom({ plugin: 'crab-pet', key: 'activity' } as const, 'idle' as Activity)
const window5h = atom({ plugin: 'crab-pet', key: 'window' } as const, null as LimitWindow)

const MOOD_TEXT = {
  happy: `Najedzony, limit 5h wyciśnięty!`,
  hungry: `Głodny… wykorzystaj dziś ${LIMIT_GOAL}% limitu 5h, żeby seria nie przepadła.`,
  sad: `Smutny. Wykorzystaj ${LIMIT_GOAL}% limitu 5h i zacznij nową serię.`,
} as const

async function load($: EngineInterface): Promise<PetData> {
  const stored = await $.store.get(STORE_KEY)

  if (stored !== undefined) {
    return clean(stored)
  }

  // First run of v2: keep the worn skin and the record, so unlocked skins stay unlocked.
  const old = (await $.store.get('pet')) as { skin?: unknown; best?: unknown } | undefined

  return clean({ limits: {}, skin: old?.skin, best: old?.best })
}

async function save($: EngineInterface, data: PetData): Promise<void> {
  await $.store.set(STORE_KEY, data)
  await update($, pet, () => data)
}

const fiveHour = (limits: readonly SessionRateLimit[]) => limits.find(l => l.kind === 'five_hour')

/** One reading of the 5-hour window: shown live and kept as today's high mark. */
async function measure($: EngineInterface, limits: readonly SessionRateLimit[]): Promise<void> {
  const reading = fiveHour(limits)

  if (reading === undefined) {
    return
  }

  await update($, window5h, () => ({ percent: reading.percentUsed, resetsAt: reading.resetsAt }))

  const today = dayKey(await $.clock.now())
  // Re-read the store: another session may have recorded meanwhile.
  const before = await load($)
  const after = recordLimit(before, today, reading.percentUsed)

  if (after === before) {
    return
  }

  await save($, after)

  if ((before.limits[today] ?? 0) < LIMIT_GOAL && (after.limits[today] ?? 0) >= LIMIT_GOAL) {
    $.ui.toast(`🔥 Limit 5h wyciśnięty! Seria: ${streak(after, today)}`)
  }

  for (const skin of SKINS) {
    if (before.best < skin.unlockAt && after.best >= skin.unlockAt) {
      $.ui.toast(`🦀 Nowy skin odblokowany: ${skin.name}!`)
    }
  }
}

// A failed write only costs the animation; it never holds up a tool or a turn.
const setActivity = ($: EngineInterface, value: Activity) => update($, activity, () => value).catch(() => undefined)

// Coding, painting and planning stay on screen at least this long, so a quick save still shows.
const HOLD_MS = 2500
// Each change of activity bumps `seq`; a delayed change applies only if nothing came after it.
let seq = 0
let holdUntil = 0
// The session's permission mode, as the last prompt or tool call reported it.
let permissionMode: string | undefined

async function show($: EngineInterface, value: Activity): Promise<void> {
  seq += 1
  await setActivity($, value)
  holdUntil = value === 'thinking' || value === 'idle' || value === baseFor(permissionMode) ? 0 : (await $.clock.now()) + HOLD_MS
}

/** Switches to `value` once the current pose has been held long enough; never waits the caller. */
function settle($: EngineInterface, value: Activity): void {
  seq += 1
  const mine = seq

  void (async () => {
    const wait = holdUntil - (await $.clock.now())

    if (wait > 0) {
      await $.clock.sleep(wait)
    }

    if (seq === mine) {
      await setActivity($, value)
    }
  })().catch(() => undefined)
}

// Starts small, as a widget; the person can expand it to the full pane.
const openPane = ($: EngineInterface) => $.ui.open({ id: PANE, title: 'Claude Pet', placement: 'widget' })

function resetTime(resetsAt: string | undefined): string {
  if (resetsAt === undefined) {
    return ''
  }

  try {
    return ` · reset ${new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit' }).format(new Date(resetsAt))}`
  } catch {
    return ''
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await update($, pet, () => EMPTY)
    await save($, await load($))
    await setActivity($, 'idle')
    await $.command.register({ name: 'pet', description: 'Otwórz panel Claude Pet' })
    await $.command.register({ name: 'pet-test', description: 'Claude Pet: włącz/wyłącz tryb testowy (wszystkie skiny odblokowane)' })
    void openPane($)
    void $.session.usage().then(usage => measure($, usage.rateLimits))

    return next(e)
  })

  on('command.run', { command: 'pet' }, async $ => {
    await openPane($)

    return { text: 'Claude Pet otwarty.' }
  })

  on('command.run', { command: 'pet-test' }, async $ => {
    const before = await load($)
    const isOn = before.test !== true
    // clean() puts a test-only skin back to Zielony when test mode goes off.
    await save($, clean({ ...before, test: isOn }))
    await openPane($)

    return {
      text: isOn
        ? '🧪 Tryb testowy włączony: wszystkie skiny odblokowane. Seria i rekord bez zmian. Wyłącz ponownie /pet-test.'
        : 'Tryb testowy wyłączony: skiny znów odblokowuje seria.',
    }
  })

  // The engine pushes the usage figures after each turn and when a window moves.
  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) {
      await measure($, e.rateLimits)
    }

    return next(e)
  })

  // ---- what Claude is doing, drawn as the crab's animation ----

  // The permission mode rides on the settings-hook events: plan mode draws the whiteboard.
  on('classic.UserPromptSubmit', async ($, e, next) => {
    permissionMode = e.permission_mode ?? permissionMode

    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      await show($, baseFor(permissionMode))
    }

    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const hint =
      'file_path' in e && typeof e.file_path === 'string'
        ? e.file_path
        : 'skill' in e && typeof e.skill === 'string'
          ? e.skill
          : undefined
    const base = baseFor(permissionMode)
    const doing = activityFor(e.tool, hint, base)

    // A reading tool does not cut a held pose short.
    if (doing === base) {
      settle($, base)
    } else {
      await show($, doing)
    }

    try {
      const result = await next(e)

      // Plan mode can start or end inside a turn; the next prompt reports the mode again.
      if (e.tool === 'EnterPlanMode' && !result.isError) {
        permissionMode = 'plan'
      } else if (e.tool === 'ExitPlanMode' && !result.isError) {
        permissionMode = undefined
      }

      return result
    } finally {
      // Back to the base pose until the next tool or the end of the turn;
      // read the mode again, as Enter/ExitPlanMode may have just changed it.
      settle($, baseFor(permissionMode))
    }
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)

    if (e.agentId === undefined) {
      settle($, 'idle')
    }

    return result
  })

  // ---- the pane ----

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const data = await read($, pet)
    const doing = await read($, activity)
    const live = await read($, window5h)
    const today = dayKey(await $.clock.now())
    const days = streak(data, today)
    const feeling = mood(data, today)
    const skin = SKINS.find(s => s.id === data.skin) ?? SKINS[0]!
    const upcoming = nextSkin(data)
    const todayMax = Math.round(data.limits[today] ?? 0)
    const nowText = live === null ? 'brak odczytu (limit widać tylko na subskrypcji)' : `${Math.round(live.percent)}%${resetTime(live.resetsAt)}`

    const wear = (id: string) => () => {
      void load($).then(fresh => save($, { ...fresh, skin: id }))
    }

    // The terminal draws no pictures: a short text version.
    if (e.surface === 'terminal') {
      return (
        <Box flexDirection="column">
          <Text bold>🦀 Claude Pet ({skin.name}) {ACTIVITY_TEXT[doing]}</Text>
          <Text>🔥 Seria limitów: {days} dni (rekord {data.best})</Text>
          <Text dimColor>Limit 5h teraz: {nowText}. Dziś max {todayMax}/{LIMIT_GOAL}%. {MOOD_TEXT[feeling]}</Text>
        </Box>
      )
    }

    const { Svg } = $.ui.resolve(e)
    const alt = `Krab ${skin.name}${doing === 'idle' ? `, ${feeling}` : `: ${ACTIVITY_TEXT[doing]}`}`

    // The small widget form: the crab at work, the streak and today's limit.
    if (e.props.placement === 'widget') {
      return (
        <Box flexDirection="row" alignItems="center" gap={1}>
          <Svg source={petSvg(skin, feeling, 92, false, doing)} alt={alt} width={92} isInteractive />
          <Box flexDirection="column">
            <Text bold>🔥 {days} {days === 1 ? 'dzień' : 'dni'}</Text>
            <Text dimColor>{doing === 'idle' ? `Limit 5h: ${live === null ? '–' : `${Math.round(live.percent)}%`}` : ACTIVITY_TEXT[doing]}</Text>
          </Box>
        </Box>
      )
    }

    const bar = (label: string, value: number, max: number, text: string, goal?: number) => (
      <Box flexDirection="column" gap={0}>
        <Text>{label}: {text}</Text>
        <Svg source={barSvg(value, max, goal)} alt={`${label}: ${text}`} width={270} />
      </Box>
    )

    return (
      <Box flexDirection="column" gap={2} padding={1}>
        <Box flexDirection="column" alignItems="center" gap={1}>
          <Svg source={petSvg(skin, feeling, 230, false, doing)} alt={alt} width={230} isInteractive />
          <Text bold>🔥 Seria limitów: {days} {days === 1 ? 'dzień' : 'dni'}</Text>
          <Text dimColor>{doing === 'idle' ? MOOD_TEXT[feeling] : ACTIVITY_TEXT[doing]}</Text>
        </Box>

        {bar('Limit 5h teraz', live?.percent ?? 0, 100, nowText, LIMIT_GOAL)}
        {bar('Dzisiejszy rekord', todayMax, 100, `${todayMax}% (cel ${LIMIT_GOAL}%)`, LIMIT_GOAL)}

        {upcoming !== undefined &&
          bar(`Do skina ${upcoming.name}`, Math.min(data.best, upcoming.unlockAt), upcoming.unlockAt, `${data.best}/${upcoming.unlockAt} dni`)}

        <Box flexDirection="column" gap={1}>
          <Text bold>Ostatnie 30 dni</Text>
          <Svg source={calendarSvg(data, today)} alt="Kalendarz serii limitów z ostatnich 30 dni" width={270} />
        </Box>

        <Box flexDirection="column" gap={1}>
          <Text bold>Garderoba</Text>
          <Box flexDirection="row" gap={2} flexWrap="wrap">
            {SKINS.map(s => {
              const isOpen = isUnlocked(data, s)

              return (
                <Box key={s.id} flexDirection="column" alignItems="center" gap={1}>
                  <Svg source={petSvg(s, 'happy', 64, !isOpen)} alt={isOpen ? s.name : `${s.name} (zablokowany)`} width={64} isInteractive={isOpen} />
                  <Text>{s.name}</Text>
                  {!isOpen ? (
                    <Text dimColor>🔒 {s.unlockAt} dni serii</Text>
                  ) : s.id === skin.id ? (
                    <Text color="success">Założony</Text>
                  ) : (
                    <Button key={`wear-${s.id}`} variant="secondary" onPress={wear(s.id)}>Załóż</Button>
                  )}
                </Box>
              )
            })}
          </Box>
        </Box>

        <Text dimColor>
          Rekord: {data.best} dni · dzień liczy się, gdy zużyjesz {LIMIT_GOAL}% limitu 5h · dane tylko na tym komputerze
        </Text>
        {data.test === true && <Text color="warning">🧪 Tryb testowy: wszystkie skiny odblokowane (/pet-test wyłącza)</Text>}
      </Box>
    )
  })
}
