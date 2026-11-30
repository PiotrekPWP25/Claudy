import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionRateLimit } from 'claude-code'

import type { Activity, Board, BoardView, Friends, LimitWindow, PetData } from '../types'
import {
  ACTIVITY_TEXT,
  EMPTY,
  LIMIT_GOAL,
  SKINS,
  activityFor,
  addTokens,
  barSvg,
  baseFor,
  calendarSvg,
  clean,
  dayKey,
  dayTokens,
  formatTokens,
  inviteOf,
  isUnlocked,
  mood,
  newId,
  nextSkin,
  parseBoard,
  parseFriends,
  petSvg,
  recentTokens,
  recordLimit,
  streak,
  weekTokens,
} from './pet.js'
import { COLUMNS, ROWS, crabCells } from './pixel.js'
import { WINDOWS_BROWSERS, fileUrl, launchers, stateJs, windowHtml, type Platform, type WindowState } from './window.js'

// No model calls. The 5-hour limit readings and token counts come from the
// engine's own usage figures and are kept in the plugin's own store. The only
// network traffic is the friends' leaderboard, and only after `/pet-znajomi dolacz`:
// a nick, a random id and the numbers, sent to the Apps Script URL of the invite.

const PANE = 'crab-pet'
// v2: the streak is counted from the 5-hour limit, not from finished turns.
const STORE_KEY = 'pet-v2'
const pet = atom({ plugin: 'crab-pet', key: 'pet' } as const, EMPTY, { shape: 'limits-1' })
const activity = atom({ plugin: 'crab-pet', key: 'activity' } as const, 'idle' as Activity)
const window5h = atom({ plugin: 'crab-pet', key: 'window' } as const, null as LimitWindow)
const friends = atom({ plugin: 'crab-pet', key: 'friends' } as const, null as Friends)
const board = atom({ plugin: 'crab-pet', key: 'board' } as const, null as Board)
const view = atom({ plugin: 'crab-pet', key: 'view' } as const, 'today' as BoardView)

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
  refreshWindow($)
}

/** What the desktop window shows now: the same crab as the pane, and a line or two. */
async function windowState($: EngineInterface): Promise<WindowState> {
  const data = await read($, pet)
  const doing = await read($, activity)
  const ranks = await read($, board)
  const me = await read($, friends)
  const today = dayKey(await $.clock.now())
  const feeling = mood(data, today)
  const skin = SKINS.find(s => s.id === data.skin) ?? SKINS[0]!
  const days = streak(data, today)
  const rank = (ranks?.today ?? []).findIndex(r => r.id === me?.id) + 1
  const lines = [
    doing === 'idle' ? MOOD_TEXT[feeling] : ACTIVITY_TEXT[doing],
    `🪙 Dziś ${formatTokens(dayTokens(data, today))} tokenów${rank > 0 ? ` · 🏆 #${rank}` : ''}`,
  ]

  return {
    svg: petSvg(skin, feeling, 220, false, doing),
    title: `🦀 ${skin.name} · 🔥 ${days} ${days === 1 ? 'dzień' : 'dni'}`,
    text: lines.join('\n'),
  }
}

/** Sends the crab's state to the desktop window when one is open; never waits or fails the caller. */
function refreshWindow($: EngineInterface): void {
  if (isWindowOpen()) {
    void windowState($).then(state => sendState($, state)).catch(() => undefined)
  }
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

  pushSoon($)
}

// ---- the friends' leaderboard ----

const FRIENDS_KEY = 'friends-v1'
// At most one upload a minute; the board is fetched again once it is this old.
const PUSH_EVERY_MS = 60_000
const PULL_EVERY_MS = 120_000
let lastPush = 0
let isPulling = false

async function loadFriends($: EngineInterface): Promise<Friends> {
  const raw = (await $.store.get(FRIENDS_KEY)) as Partial<NonNullable<Friends>> | undefined

  if (raw === undefined || raw === null || typeof raw !== 'object') {
    return null
  }

  const { url, group, nick, id, token } = raw

  if (typeof url !== 'string' || typeof group !== 'string' || typeof nick !== 'string' || typeof id !== 'string') {
    return null
  }

  return typeof token === 'string' ? { url, group, nick, id, token } : { url, group, nick, id }
}

async function saveFriends($: EngineInterface, value: Friends): Promise<void> {
  await $.store.set(FRIENDS_KEY, value ?? undefined)
  await update($, friends, () => value)
}

/** The headers a request to the group's server carries: its token, when it has one. */
const authOf = (me: NonNullable<Friends>): Record<string, string> =>
  me.token !== undefined ? { authorization: `Bearer ${me.token}` } : {}

/** Sends this computer's last 7 days of tokens, streak and record; then fetches the board. */
async function push($: EngineInterface): Promise<void> {
  const me = await read($, friends)

  if (me === null) {
    return
  }

  lastPush = await $.clock.now()
  const today = dayKey(lastPush)
  const data = await load($)
  const body = JSON.stringify({
    group: me.group,
    id: me.id,
    nick: me.nick,
    today,
    days: recentTokens(data, today),
    streak: streak(data, today),
    best: data.best,
  })

  const reply = await $.http.fetch(`${me.url}/score`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...authOf(me) },
    body,
  })
  await pull($)

  if (!reply.ok) {
    throw new Error(`HTTP ${reply.status}`)
  }
}

/** Uploads when the last upload is over a minute old; never waits the caller or fails it. */
function pushSoon($: EngineInterface): void {
  void (async () => {
    if ((await $.clock.now()) - lastPush >= PUSH_EVERY_MS) {
      await push($)
    }
  })().catch(() => undefined)
}

/** Fetches the group's board into the `board` atom; a failure is drawn, not thrown. */
async function pull($: EngineInterface): Promise<void> {
  const me = await read($, friends)

  if (me === null || isPulling) {
    return
  }

  isPulling = true

  try {
    const now = await $.clock.now()
    const query = `group=${encodeURIComponent(me.group)}&today=${dayKey(now)}`
    const reply = await $.http.fetch(`${me.url}/board?${query}`, { headers: authOf(me) })
    const next = reply.ok ? parseBoard(reply.text, now) : { today: [], week: [], at: now, error: `HTTP ${reply.status}` }
    await update($, board, () => next)
  } catch {
    const now = await $.clock.now()
    await update($, board, before => ({ today: before?.today ?? [], week: before?.week ?? [], at: now, error: 'brak połączenia' }))
  } finally {
    isPulling = false
  }
}

/** Fetches the board when it is older than two minutes; for drawing, never waits. */
function pullIfStale($: EngineInterface, current: Board, now: number): void {
  if (current === null || now - current.at >= PULL_EVERY_MS) {
    void pull($).catch(() => undefined)
  }
}

async function friendsCommand($: EngineInterface, args: string): Promise<string> {
  const ask = parseFriends(args)
  const me = await read($, friends)

  switch (ask.kind) {
    case 'error':
      return ask.text
    case 'join': {
      const id = me?.id ?? newId()
      const { url, group, nick, token } = ask
      await saveFriends($, token === undefined ? { url, group, nick, id } : { url, group, nick, id, token })
      await update($, board, () => null)
      lastPush = 0

      try {
        await push($)
      } catch (error) {
        return `Zapisano grupę „${ask.group}”, ale serwer nie przyjął wyniku (${error instanceof Error ? error.message : 'brak połączenia'}). Spróbuję po następnej turze.`
      }

      await openPane($)
      return `🦀 Dołączono do grupy „${ask.group}” jako ${ask.nick}. Wysyłane są tylko: nick, losowe id, tokeny i seria.`
    }
    case 'invite':
      return me === null
        ? 'Najpierw dołącz do grupy: /pet-znajomi dolacz <serwer>#<grupa> <nick>'
        : `Wyślij znajomemu tę linię (z jego nickiem na końcu):\n/pet-znajomi dolacz ${inviteOf(me)} `
    case 'leave':
      await saveFriends($, null)
      await update($, board, () => null)
      return 'Wyszedłeś z rankingu. Twoje dotychczasowe wyniki zostają na serwerze grupy.'
    case 'refresh':
      if (me === null) {
        return 'Nie należysz do żadnej grupy.'
      }

      lastPush = 0
      await push($).catch(() => undefined)
      await openPane($)
      return 'Ranking odświeżony.'
    case 'status':
      return me === null
        ? 'Ranking znajomych: /pet-znajomi dolacz <serwer>#<grupa> <nick> · zaproszenie · odswiez · wyjdz'
        : `Grupa „${me.group}”, nick ${me.nick}. Komendy: zaproszenie · odswiez · wyjdz`
  }
}

// A failed write only costs the animation; it never holds up a tool or a turn.
const setActivity = ($: EngineInterface, value: Activity) =>
  update($, activity, () => value)
    .then(() => refreshWindow($))
    .catch(() => undefined)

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

// ---- the desktop window (`/pet okno`), drawn by hooks/window.ts ----

type Stream = AsyncIterator<unknown, { code: number | null }>

// The session's folder, as session.start gave it: the system's guess on engines without session.info.
let sessionCwd = ''
let windowFolder: string | undefined
let windowVersion = 0
let isWindowShown = false
let windowChild: Stream | undefined
let windowLastWrite = 0
let windowPending: WindowState | undefined
let isWindowFlushing = false

const WRITE_EVERY_MS = 500

const isWindowOpen = (): boolean => isWindowShown

/** Starts one command; true once it is running or has exited cleanly, false when it could not start. */
async function tryStart($: EngineInterface, argv: string[]): Promise<boolean> {
  let stream: Stream

  try {
    stream = $.process.spawn({ argv })[Symbol.asyncIterator]() as Stream
  } catch {
    return false
  }

  const first = stream.next().then(
    step => (step.done ? (step.value?.code === 0 ? 'ok' : 'failed') : 'running'),
    () => 'failed' as const,
  )
  const verdict = await Promise.race([first, $.clock.sleep(1500).then(() => 'running' as const)])

  if (verdict === 'failed') {
    return false
  }

  if (verdict === 'running') {
    // Keep reading so the windowChild lives with the session; it ends with the window or the module.
    windowChild = stream
    void (async () => {
      await first

      for (;;) {
        const step = await stream.next()

        if (step.done) {
          break
        }
      }
    })()
      .catch(() => undefined)
      .finally(() => {
        if (windowChild === stream) {
          windowChild = undefined
        }
      })
  }

  return true
}

/** Writes the page, opens the window, and starts sending the crab's state. */
async function openWindow($: EngineInterface, state: WindowState): Promise<string> {
  // Older engines have neither session.info nor hookEnv: guess the system from the
  // session's folder and keep the files beside the mod's own folder.
  const info = await Promise.resolve()
    .then(() => $.session.info())
    .catch(() => undefined)
  const env = await Promise.resolve()
    .then(() => $.process.hookEnv())
    .catch(() => ({}) as Record<string, string>)
  const root = await Promise.resolve()
    .then(() => $.plugin.root)
    .catch(() => '')
  const data = env.CLAUDE_PLUGIN_DATA || (root ? `${root}/../crab-pet-data` : '')

  if (data === '') {
    return 'Nie mam folderu na pliki okna, więc go nie otworzę.'
  }

  const platform = (info?.platform ?? (/^[A-Za-z]:[\\/]/.test(sessionCwd) ? 'windows' : sessionCwd.startsWith('/') ? 'linux' : 'unknown')) as Platform
  const sep = platform === 'windows' ? '\\' : '/'
  windowFolder = `${data}${sep}window`
  const page = `${windowFolder}${sep}crab.html`
  const profile = `${windowFolder}${sep}profile`

  await $.fs.write(page, windowHtml())
  isWindowShown = true
  windowVersion += 1
  await $.fs.write(`${windowFolder}${sep}state.js`, stateJs(windowVersion, state))
  windowLastWrite = await $.clock.now()

  if (windowChild !== undefined) {
    return '🦀 Okienko kraba już jest otwarte.'
  }

  // Under WSL the window opens on Windows, so the paths go over as Windows paths.
  let target = page
  let targetProfile = profile

  if (platform === 'wsl') {
    const win = await $.process.run(['wslpath', '-w', page]).catch(() => undefined)
    const winProfile = await $.process.run(['wslpath', '-w', profile]).catch(() => undefined)
    target = win?.stdout.trim() || page
    targetProfile = winProfile?.stdout.trim() || profile
  }

  const present = new Set<string>()

  if (platform === 'windows') {
    for (const exe of WINDOWS_BROWSERS) {
      if (await $.fs.exists(exe).catch(() => false)) {
        present.add(exe)
      }
    }
  }

  for (const argv of launchers(platform, target, targetProfile, exe => present.has(exe))) {
    if (await tryStart($, argv)) {
      return `🦀 Krab otwarty w okienku (${argv[0]?.split(/[\\/]/).pop()}). Zamkniesz je: /pet zamknij`
    }
  }

  return `Nie udało się otworzyć okna. Otwórz ręcznie: ${fileUrl(page)}`
}

/** Sends a new state to the window, at most twice a second; the last one always lands. */
function sendState($: EngineInterface, state: WindowState): void {
  if (!isWindowShown || windowFolder === undefined) {
    return
  }

  windowPending = state

  if (isWindowFlushing) {
    return
  }

  isWindowFlushing = true

  void (async () => {
    const wait = windowLastWrite + WRITE_EVERY_MS - (await $.clock.now())

    if (wait > 0) {
      await $.clock.sleep(wait)
    }

    while (windowPending !== undefined && isWindowShown && windowFolder !== undefined) {
      const next = windowPending
      windowPending = undefined
      windowVersion += 1
      await $.fs.write(`${windowFolder}/state.js`, stateJs(windowVersion, next))
      windowLastWrite = await $.clock.now()
    }
  })()
    .catch(() => undefined)
    .finally(() => {
      isWindowFlushing = false
    })
}

/** Tells the page to close, and ends the browser process the mod started. */
async function closeWindow($: EngineInterface): Promise<string> {
  if (!isWindowShown || windowFolder === undefined) {
    return 'Okienko kraba nie jest otwarte.'
  }

  isWindowShown = false
  windowPending = undefined
  windowVersion += 1
  await $.fs.write(`${windowFolder}/state.js`, stateJs(windowVersion, { closed: true })).catch(() => undefined)
  // Give the page one poll to read it, then end the windowChild.
  await $.clock.sleep(1700)
  await windowChild?.return?.({ code: null }).catch(() => undefined)
  windowChild = undefined

  return 'Okienko kraba zamknięte.'
}

// ---- the terminal's pixel crab, animated in place ----

const CRAB_KEY = 'crab'
const FRAME_MS = 350
let frame = 0
let ticker: { cancel: () => void } | undefined

/** Starts the frame timer once; it repaints the crab with blit and stops when the pane is gone. */
function animate($: EngineInterface): void {
  if (ticker !== undefined) {
    return
  }

  let isBusy = false

  ticker = $.clock.every(FRAME_MS, () => {
    if (isBusy) {
      return
    }

    isBusy = true
    frame += 1

    void (async () => {
      const data = await read($, pet)
      const today = dayKey(await $.clock.now())
      const skin = SKINS.find(s => s.id === data.skin) ?? SKINS[0]!
      const cells = crabCells(skin, mood(data, today), await read($, activity), frame)
      const result = await $.ui.blit({ requestId: PANE, key: CRAB_KEY, cells })

      // Nothing mounted any more (pane closed, or another surface): the next terminal draw starts it again.
      if (result.deny !== undefined) {
        ticker?.cancel()
        ticker = undefined
      }
    })()
      .catch(() => {
        ticker?.cancel()
        ticker = undefined
      })
      .finally(() => {
        isBusy = false
      })
  })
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
    sessionCwd = e.cwd
    await update($, pet, () => EMPTY)
    await save($, await load($))
    await setActivity($, 'idle')
    await $.command.register({ name: 'pet', description: 'Otwórz panel Claude Pet (/pet okno: okienko na pulpicie · /pet zamknij)' })
    await $.command.register({ name: 'pet-test', description: 'Claude Pet: włącz/wyłącz tryb testowy (wszystkie skiny odblokowane)' })
    await $.command.register({ name: 'pet-znajomi', description: 'Claude Pet: ranking znajomych (dolacz <url>#<grupa> <nick> · zaproszenie · odswiez · wyjdz)' })
    const me = await loadFriends($)
    await update($, friends, () => me)
    void openPane($)
    void $.session.usage().then(usage => measure($, usage.rateLimits))

    return next(e)
  })

  on('command.run', { command: 'pet' }, async ($, e) => {
    const word = e.args.trim().toLowerCase()

    if (word === 'okno' || word === 'window') {
      return { text: await openWindow($, await windowState($)) }
    }

    if (word === 'zamknij' || word === 'close') {
      return { text: await closeWindow($) }
    }

    await openPane($)

    return { text: 'Claude Pet otwarty. /pet okno: krab w okienku na pulpicie.' }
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

  on('command.run', { command: 'pet-znajomi' }, async ($, e) => ({ text: await friendsCommand($, e.args) }))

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

    // Every turn's tokens, the main thread's and each subagent's (each reports its own).
    const usage = result.usage

    if (usage !== undefined) {
      void (async () => {
        const today = dayKey(await $.clock.now())
        const before = await load($)
        const after = addTokens(before, today, usage)

        if (after !== before) {
          await save($, after)
          pushSoon($)
        }
      })().catch(() => undefined)
    }

    return result
  })

  // ---- the pane ----

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const data = await read($, pet)
    const doing = await read($, activity)
    const live = await read($, window5h)
    const me = await read($, friends)
    const ranks = await read($, board)
    const which = await read($, view)
    const now = await $.clock.now()
    const today = dayKey(now)
    const days = streak(data, today)

    if (me !== null) {
      pullIfStale($, ranks, now)
    }

    const rows = (which === 'today' ? ranks?.today : ranks?.week) ?? []
    const myRank = (ranks?.today ?? []).findIndex(r => r.id === me?.id) + 1
    const tokensToday = dayTokens(data, today)
    const cacheToday = data.tokens?.[today]?.cache ?? 0
    const tokensText = `Dziś ${formatTokens(tokensToday)} tokenów · 7 dni ${formatTokens(weekTokens(data, today))}`
    const rowText = (r: { nick: string; tokens: number; streak: number }, i: number) =>
      `${i + 1}. ${r.nick} — ${formatTokens(r.tokens)} tok. · 🔥 ${r.streak} ${r.streak === 1 ? 'dzień' : 'dni'}`
    const feeling = mood(data, today)
    const skin = SKINS.find(s => s.id === data.skin) ?? SKINS[0]!
    const upcoming = nextSkin(data)
    const todayMax = Math.round(data.limits[today] ?? 0)
    const nowText = live === null ? 'brak odczytu (limit widać tylko na subskrypcji)' : `${Math.round(live.percent)}%${resetTime(live.resetsAt)}`

    const wear = (id: string) => () => {
      void load($).then(fresh => save($, { ...fresh, skin: id }))
    }

    // The terminal draws no SVG: the crab as animated pixel art, and the figures as text.
    if (e.surface === 'terminal') {
      const { Raster } = $.ui.resolve(e)
      animate($)

      return (
        <Box flexDirection="column">
          <Raster key={CRAB_KEY} columns={COLUMNS} rows={ROWS} cells={crabCells(skin, feeling, doing, frame)} />
          <Text bold>🦀 Claude Pet ({skin.name}) {ACTIVITY_TEXT[doing]}</Text>
          <Text>🔥 Seria limitów: {days} dni (rekord {data.best})</Text>
          <Text dimColor>Limit 5h teraz: {nowText}. Dziś max {todayMax}/{LIMIT_GOAL}%. {MOOD_TEXT[feeling]}</Text>
          <Text dimColor>🪙 {tokensText}</Text>
          {me !== null && <Text bold>🏆 Ranking „{me.group}” (dziś)</Text>}
          {me !== null && (ranks?.today ?? []).slice(0, 5).map((r, i) => <Text key={r.id}>{rowText(r, i)}</Text>)}
          <Text dimColor>/pet okno: krab w okienku na pulpicie</Text>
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
            {myRank > 0 && <Text dimColor>🏆 #{myRank} dziś · {formatTokens(tokensToday)}</Text>}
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
        <Box flexDirection="column" gap={0}>
          <Text>🪙 {tokensText}</Text>
          <Text dimColor>input + output; cache dziś osobno: {formatTokens(cacheToday)}</Text>
        </Box>

        <Box flexDirection="column" gap={1}>
          <Text bold>🏆 Znajomi{me !== null ? ` · grupa „${me.group}”` : ''}</Text>
          {me === null ? (
            <Text dimColor>Porównuj tokeny i serie ze znajomymi: /pet-znajomi dolacz &lt;serwer&gt;#&lt;grupa&gt; &lt;nick&gt; (zaproszenie dostaniesz od znajomego).</Text>
          ) : (
            <Box flexDirection="column" gap={1}>
              <Box flexDirection="row" gap={1}>
                <Button key="board-today" variant={which === 'today' ? 'primary' : 'secondary'} onPress={() => void update($, view, () => 'today')}>Dziś</Button>
                <Button key="board-week" variant={which === 'week' ? 'primary' : 'secondary'} onPress={() => void update($, view, () => 'week')}>7 dni</Button>
                <Button key="board-refresh" variant="secondary" onPress={() => void push($).catch(() => undefined)}>Odśwież</Button>
              </Box>
              {ranks === null && <Text dimColor>Wczytuję ranking…</Text>}
              {ranks !== null && rows.length === 0 && <Text dimColor>Pusto. Wyślij zaproszenie: /pet-znajomi zaproszenie</Text>}
              {rows.map((r, i) => (
                <Box key={r.id} flexDirection="column" gap={0}>
                  <Text bold={r.id === me.id} color={r.id === me.id ? 'success' : undefined}>
                    {i === 0 ? '👑' : '🦀'} {rowText(r, i)}{r.id === me.id ? ' (Ty)' : ''}
                  </Text>
                  <Svg source={barSvg(r.tokens, rows[0]?.tokens ?? 0)} alt={`${r.nick}: ${formatTokens(r.tokens)} tokenów`} width={270} />
                </Box>
              ))}
              {ranks?.error !== undefined && <Text color="warning">Ranking: {ranks.error}</Text>}
            </Box>
          )}
        </Box>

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
          Rekord: {data.best} dni · dzień liczy się, gdy zużyjesz {LIMIT_GOAL}% limitu 5h · {me === null ? 'dane tylko na tym komputerze' : 'do rankingu idą tylko nick, losowe id, tokeny i seria'}
        </Text>
        {data.test === true && <Text color="warning">🧪 Tryb testowy: wszystkie skiny odblokowane (/pet-test wyłącza)</Text>}
      </Box>
    )
  })
}
