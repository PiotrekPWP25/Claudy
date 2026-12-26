import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionRateLimit } from 'claude-code'

import type { Activity, AgentId, Agents, Board, BoardView, Character, Friends, LimitWindow, PetData, Reaction, Remote, SyncConfig } from '../types'
import { AGY_INSTALL, agyFolder, agyPlugin, claudeFile, isSameLook, parseLooks, wearLook } from './agy.js'
import {
  AGENTS,
  AGENT_MAX_AGE_MS,
  NO_AGENTS,
  agentRows,
  agentText,
  antigravityLog,
  antigravityRoots,
  antigravitySpends,
  cleanAgents,
  collect,
  mergeAgent,
  parseAgents,
  type Spend,
} from './agents.js'
import {
  ACHIEVEMENTS,
  CHARACTERS,
  ACTIVITY_TEXT,
  EMPTY,
  FREEZE_MAX,
  REACTION_TEXT,
  LIMIT_GOAL,
  SKINS,
  activityFor,
  addTokens,
  barSvg,
  baseFor,
  calendarSvg,
  characterOf,
  clean,
  cleanDevice,
  dayKey,
  dayTokens,
  formatTokens,
  inviteOf,
  isUnlocked,
  mergeDevices,
  mood,
  newAchievements,
  newId,
  newKey,
  nextSkin,
  parseBoard,
  parseCharacter,
  parseDevices,
  parseFriends,
  parseSync,
  petSvg,
  reactionFor,
  recentTokens,
  recordLimit,
  fives,
  recordWindow,
  shiftDay,
  skinCommand,
  COLORS,
  colorCommand,
  paint,
  wornSkin,
  windowKey,
  streak,
  streakInfo,
  syncInviteOf,
  weekTokens,
} from './pet.js'
import { petRaster } from './pixel.js'
import { WINDOWS_BROWSERS, fileUrl, launchers, stateJs, windowHtml, type Platform, type WindowState } from './window.js'

// No model calls. The 5-hour limit readings and token counts come from the
// engine's own usage figures and are kept in the plugin's own store. The only
// network traffic goes to the server a friend hosts, and only after you join:
// the leaderboard (`/pet-znajomi dolacz`: a nick, a random id and the numbers) and
// the streak sync between your own computers (`/pet-sync`: the limit history,
// tokens, record and achievements, under a personal random key).
// The other agents' logs are read only after `/pet-agenci wlacz`, for their token
// counts and dates alone; those stay on this computer.

const PANE = 'crab-pet'
// v2: the streak is counted from the 5-hour limit, not from finished turns.
const STORE_KEY = 'pet-v2'
const pet = atom({ plugin: 'crab-pet', key: 'pet' } as const, EMPTY, { shape: 'limits-1' })
const activity = atom({ plugin: 'crab-pet', key: 'activity' } as const, 'idle' as Activity)
const window5h = atom({ plugin: 'crab-pet', key: 'window' } as const, null as LimitWindow)
const friends = atom({ plugin: 'crab-pet', key: 'friends' } as const, null as Friends)
const board = atom({ plugin: 'crab-pet', key: 'board' } as const, null as Board)
const view = atom({ plugin: 'crab-pet', key: 'view' } as const, 'today' as BoardView)
const remote = atom({ plugin: 'crab-pet', key: 'remote' } as const, {} as Remote)
const sync = atom({ plugin: 'crab-pet', key: 'sync' } as const, null as SyncConfig)
const reaction = atom({ plugin: 'crab-pet', key: 'reaction' } as const, 'none' as Reaction)

const agents = atom({ plugin: 'crab-pet', key: 'agents' } as const, NO_AGENTS)

const MOOD_TEXT = {
  happy: `Najedzony, limit 5h wyciśnięty!`,
  hungry: `Głodny… wykorzystaj dziś ${LIMIT_GOAL}% limitu 5h, żeby seria nie przepadła.`,
  sad: `Smutny. Wykorzystaj ${LIMIT_GOAL}% limitu 5h i zacznij nową serię.`,
} as const

/** What Klaudia says instead: the same news, tsundere. */
const KLAUDIA_MOOD_TEXT = {
  happy: `„Hmph, limit 5h wyciśnięty. N-nie żebym była z ciebie dumna!”`,
  hungry: `„Baka! Wykorzystaj dziś ${LIMIT_GOAL}% limitu 5h, bo seria przepadnie!”`,
  sad: `„Zaczynamy nową serię? Wykorzystaj ${LIMIT_GOAL}% limitu 5h. N-nie żebym na ciebie czekała!”`,
} as const

const KLAUDIA_REACTION_TEXT: Record<Reaction, string> = {
  none: '',
  oops: '💢 B-baka! Coś nie wyszło!',
  party: '🎉 N-no dobra, udało się. Ale to nic nie znaczy!',
  love: '💗 …t-tylko tym razem.',
}

/** The lines of the chosen character. */
const textsOf = (who: Character) =>
  who === 'klaudia'
    ? { mood: KLAUDIA_MOOD_TEXT, reaction: KLAUDIA_REACTION_TEXT, emoji: '🎀', name: 'Klaudia', pet: 'Pogłaszcz po głowie 🎀' }
    : { mood: MOOD_TEXT, reaction: REACTION_TEXT, emoji: '🦀', name: 'Krab', pet: 'Pogłaszcz 🦀' }

async function load($: EngineInterface): Promise<PetData> {
  const stored = await $.store.get(STORE_KEY)

  if (stored !== undefined) {
    return clean(stored)
  }

  // First run of v2: keep the worn skin and the record, so unlocked skins stay unlocked.
  const old = (await $.store.get('pet')) as { skin?: unknown; best?: unknown } | undefined

  return clean({ limits: {}, skin: old?.skin, best: old?.best })
}

type Change = { before: PetData; after: PetData }
let petQueue: Promise<unknown> = Promise.resolve()

/** Changes the stored pet, one change at a time, each from what the last one left: none is written over. */
function change($: EngineInterface, edit: (own: PetData) => PetData): Promise<Change> {
  const done = petQueue.then(async () => {
    const before = await load($)
    const after = edit(before)

    if (after !== before) {
      await $.store.set(STORE_KEY, after)
      await update($, pet, () => after)
    }

    return { before, after }
  })
  petQueue = done.catch(() => undefined)

  return done
}

/** A change with all that follows from it; nothing when `edit` gives back the same object. */
async function save($: EngineInterface, edit: (own: PetData) => PetData): Promise<Change> {
  const { before, after } = await change($, edit)

  if (after !== before) {
    refreshWindow($)
    void inAgyQueue(() => writeCrab($, !isSameLook(before, after))).catch(() => undefined)
    void award($).catch(() => undefined)
  }

  return { before, after }
}

/** This computer's data with your other computers' (the same as its own without `/pet-sync`). */
async function shown($: EngineInterface, today: string): Promise<PetData> {
  return mergeDevices(await read($, pet), await read($, remote), today)
}

// ---- achievements and the freeze toast ----

const FREEZE_SEEN_KEY = 'freeze-seen'
let isAwarding = false

/** Earns what the data has reached, with a toast; tells once when a freeze saved yesterday. */
async function award($: EngineInterface): Promise<void> {
  if (isAwarding) {
    return
  }

  isAwarding = true

  try {
    const today = dayKey(await $.clock.now())
    const others = await read($, remote)
    const me = await read($, friends)
    const top = (await read($, board))?.today ?? []
    const isFirstToday = me !== null && top.length >= 2 && top[0]?.id === me.id && (top[0]?.tokens ?? 0) > 0
    let fresh: ReturnType<typeof newAchievements> = []
    const { after } = await change($, own => {
      fresh = newAchievements(mergeDevices(own, others, today), { today, isFirstToday, devices: 1 + Object.keys(others).length, pets: own.pets ?? 0 })

      return fresh.length > 0 ? { ...own, earned: { ...own.earned, ...Object.fromEntries(fresh.map(a => [a.id, today])) } } : own
    })
    const merged = mergeDevices(after, others, today)

    if (fresh.length > 0) {
      $.ui.toast(
        fresh.length === 1
          ? `🏅 Nowe osiągnięcie: ${fresh[0]!.emoji} ${fresh[0]!.name}`
          : `🏅 Nowe osiągnięcia: ${fresh.map(a => `${a.emoji} ${a.name}`).join(', ')}`,
      )
    }

    const yesterday = shiftDay(today, 1)

    if (streakInfo(merged, today).frozen.includes(yesterday) && (await $.store.get(FREEZE_SEEN_KEY)) !== yesterday) {
      await $.store.set(FREEZE_SEEN_KEY, yesterday)
      $.ui.toast(`❄️ Mrożenie uratowało serię! Wczoraj bez limitu, a seria trwa: ${streak(merged, today)} dni`)
    }
  } finally {
    isAwarding = false
  }
}

/** What the desktop window shows now: the same crab as the pane, and a line or two. */
async function windowState($: EngineInterface): Promise<WindowState> {
  const today = dayKey(await $.clock.now())
  const data = await shown($, today)
  const doing = await read($, activity)
  const react = await read($, reaction)
  const ranks = await read($, board)
  const me = await read($, friends)
  const feeling = mood(data, today)
  const skin = wornSkin(data)
  const who = characterOf(data)
  const texts = textsOf(who)
  const days = streak(data, today)
  const rank = (ranks?.today ?? []).findIndex(r => r.id === me?.id) + 1
  const lines = [
    react !== 'none' ? texts.reaction[react] : doing === 'idle' ? texts.mood[feeling] : ACTIVITY_TEXT[doing],
    `🪙 Dziś ${formatTokens(dayTokens(data, today))} tokenów${rank > 0 ? ` · 🏆 #${rank}` : ''}`,
  ]

  return {
    svg: petSvg(skin, feeling, 220, false, doing, react, who),
    title: `${texts.emoji} ${who === 'klaudia' ? `Klaudia · ${skin.name}` : skin.name} · 🔥 ${days} ${days === 1 ? 'dzień' : 'dni'} · ⚡ ${fives(data)}`,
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
  const others = await read($, remote)
  const { before, after } = await save($, own => {
    const recorded = recordWindow(recordLimit(own, today, reading.percentUsed), windowKey(reading.resetsAt), reading.percentUsed)

    // The record counts the streak your other computers helped build, too.
    return recorded === own ? own : { ...recorded, best: Math.max(recorded.best, mergeDevices(recorded, others, today).best) }
  })

  if (after === before) {
    return
  }

  if (fives(after) > fives(before)) {
    $.ui.toast(`⚡ Okno 5h wyciśnięte! Licznik okien: ${fives(mergeDevices(after, others, today))}`)
  }

  if ((before.limits[today] ?? 0) < LIMIT_GOAL && (after.limits[today] ?? 0) >= LIMIT_GOAL) {
    $.ui.toast(`🔥 Limit 5h wyciśnięty! Seria: ${streak(mergeDevices(after, others, today), today)}`)
  }

  for (const skin of SKINS) {
    if (before.best < skin.unlockAt && after.best >= skin.unlockAt) {
      $.ui.toast(`🦀 Nowy skin odblokowany: ${skin.name}!`)
    }
  }

  pushSoon($)
}

// ---- the other agents' tokens (`/pet-agenci`), parsed by hooks/agents.ts ----

const AGENTS_KEY = 'agents-v1'
const SCAN_EVERY_MS = 60_000
const READ_MAX = 4 * 1024 * 1024
let lastScan = 0
let scanning: Promise<void> | undefined
// What this session has read: each response once, and how far into each log.
const spends: Record<AgentId, Map<string, Spend>> = { antigravity: new Map() }
const readTo = new Map<string, number>()

/** The folders in `path`; none when it is not there. */
async function foldersIn($: EngineInterface, path: string): Promise<string[]> {
  const entries = await $.fs.list(path).catch(() => [])

  return entries.filter(e => e.kind === 'dir').map(e => `${path}/${e.name}`)
}

/** A file's figures when it is there and new enough to matter. */
async function recentFile($: EngineInterface, path: string): Promise<{ size: number; mtimeMs: number } | undefined> {
  const stat = await $.fs.stat(path).catch(() => undefined)

  return stat?.kind === 'file' && (await $.clock.now()) - stat.mtimeMs < AGENT_MAX_AGE_MS ? stat : undefined
}

/** Reads what a log gained since the last time, whole lines only. */
async function readLog($: EngineInterface, path: string, size: number): Promise<void> {
  let at = readTo.get(path) ?? 0

  if (size < at) {
    at = 0
  }

  while (at < size) {
    const { base64 } = await $.fs.read(path, { as: 'bytes', offset: at, length: Math.min(READ_MAX, size - at) })
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0))
    const end = bytes.lastIndexOf(10) + 1

    if (end === 0) {
      // The last line is still being written, unless one line alone fills the whole read: then skip past it.
      if (bytes.length < READ_MAX) {
        break
      }

      at += bytes.length
      continue
    }

    collect(spends.antigravity, antigravitySpends(path, new TextDecoder().decode(bytes.subarray(0, end))))
    at += end
  }

  readTo.set(path, at)
}

async function readAntigravity($: EngineInterface, home: string): Promise<void> {
  for (const root of antigravityRoots(home)) {
    for (const conversation of await foldersIn($, root)) {
      const path = antigravityLog(conversation)
      const file = await recentFile($, path)

      if (file !== undefined && file.size !== readTo.get(path)) {
        // One unreadable log does not stop the others; it is tried again the next time.
        await readLog($, path, file.size).catch(() => undefined)
      }
    }
  }
}

/** What the store holds; when another session turned the reading off, this one stops showing and reading, too. */
async function storedAgents($: EngineInterface): Promise<Agents> {
  const stored = cleanAgents(await $.store.get(AGENTS_KEY))

  if (!stored.isOn) {
    await update($, agents, () => stored)
  }

  return stored
}

async function readAgents($: EngineInterface): Promise<void> {
  const home = await homeOf($)

  if (home === undefined || !(await storedAgents($)).isOn) {
    return
  }

  await readAntigravity($, home).catch(() => undefined)
  const today = dayKey(await $.clock.now())
  // Read the store last: another session may have written, or turned this off, meanwhile.
  const before = await storedAgents($)

  if (!before.isOn) {
    return
  }

  const after = AGENTS.reduce((data, { id }) => mergeAgent(data, id, spends[id].values(), today), before)

  if (after !== before) {
    await $.store.set(AGENTS_KEY, after)
  }

  await update($, agents, () => after)
}

/** Reads the logs now; a caller that comes meanwhile waits for the same reading. */
function scanAgents($: EngineInterface): Promise<void> {
  scanning ??= readAgents($).finally(() => {
    scanning = undefined
  })

  return scanning
}

/** Reads the logs when it is on and the last reading is over a minute old; never waits or fails. */
function scanAgentsSoon($: EngineInterface): void {
  void (async () => {
    const now = await $.clock.now()

    if ((await read($, agents)).isOn && now - lastScan >= SCAN_EVERY_MS) {
      lastScan = now
      await scanAgents($)
    }
  })().catch(() => undefined)
}

async function agentsCommand($: EngineInterface, args: string): Promise<string> {
  const ask = parseAgents(args)

  if (ask.kind === 'error') {
    return ask.text
  }

  if (ask.kind !== 'show') {
    const chosen = { ...cleanAgents(await $.store.get(AGENTS_KEY)), isOn: ask.kind === 'on' }
    await $.store.set(AGENTS_KEY, chosen)
    await update($, agents, () => chosen)
  }

  if (!(await read($, agents)).isOn) {
    return ask.kind === 'off'
      ? 'Tokeny innych agentów wyłączone. /pet-agenci wlacz włączy je ponownie.'
      : `Claudy może pokazywać też tokeny z: ${AGENTS.map(a => a.name).join(', ')}. Czyta wtedy ich logi na tym komputerze i niczego nie wysyła. Włącz: /pet-agenci wlacz`
  }

  await scanAgents($)
  const rows = agentRows(await read($, agents), dayKey(await $.clock.now()))

  return [
    ...(rows.length > 0 ? rows.map(agentText) : [`Nie znalazłem tokenów z ostatnich 30 dni (${AGENTS.map(a => a.name).join(', ')}).`]),
    'Do serii i rankingu liczy się tylko Claude. Wyłącz: /pet-agenci wylacz',
  ].join('\n')
}

// ---- one crab with agy (`/pet-agy`): the plugin there works by itself, this only shares looks and the streak ----

const AGY_KEY = 'agy-v1'
let agyQueue: Promise<unknown> = Promise.resolve()

/** One change of the shared file at a time: a write still running must not bring back what `wylacz` empties. */
function inAgyQueue<T>(work: () => Promise<T>): Promise<T> {
  const done = agyQueue.then(work)
  agyQueue = done.catch(() => undefined)

  return done
}

async function homeOf($: EngineInterface): Promise<string | undefined> {
  return (await $.env.get('HOME')) || (await $.env.get('USERPROFILE')) || undefined
}

const claudePath = (home: string): string => `${agyFolder(home)}/claude.json`

/** Tells agy's crab this one's looks, limits and tokens; takes over looks picked in agy later than here. */
async function writeCrab($: EngineInterface, isNewLook: boolean): Promise<void> {
  const home = (await $.store.get(AGY_KEY)) === true ? await homeOf($) : undefined

  if (home === undefined) {
    return
  }

  const now = await $.clock.now()
  const there = parseLooks(await $.fs.read(`${agyFolder(home)}/pet.json`).catch(() => ''))
  let lookAt = isNewLook ? now : parseLooks(await $.fs.read(claudePath(home)).catch(() => '')).lookAt

  if (there.lookAt > lookAt) {
    lookAt = there.lookAt
    await change($, own => wearLook(own, there.data))
    refreshWindow($)
  }

  const { limits, best } = await shown($, dayKey(now))
  await $.fs.write(claudePath(home), claudeFile({ ...(await load($)), limits, best }, lookAt))
}

async function agyCommandRun($: EngineInterface, args: string): Promise<string> {
  const ask = parseAgents(args).kind
  const home = await homeOf($)

  if (home === undefined) {
    return 'Nie znam Twojego folderu domowego (HOME), więc nie znajdę plików agy.'
  }

  const isInstalled = await $.fs.exists(`${agyPlugin(home)}/plugin.json`)
  const install = `Claudy do agy instaluje się osobno, w terminalu:\n${AGY_INSTALL}\nPotem wpisz /pet w agy.`

  if (ask === 'on') {
    await $.store.set(AGY_KEY, true)
    await inAgyQueue(() => writeCrab($, true))

    return `🦀 Krab w agy ma teraz ten sam wygląd i widzi serię z Claude Code.${isInstalled ? '' : `\n${install}`}`
  }

  if (ask === 'off') {
    await $.store.set(AGY_KEY, false)
    // Emptied, which agy takes for no file: older engines have no $.fs.remove.
    await inAgyQueue(async () => {
      if (await $.fs.exists(claudePath(home))) {
        await $.fs.write(claudePath(home), '')
      }
    })

    return 'Krab w agy żyje znów osobno.'
  }

  return (await $.store.get(AGY_KEY)) === true
    ? 'Krab w agy i ten tutaj są połączone. Rozłącz: /pet-agy wylacz'
    : `Wspólny wygląd i seria z krabem w agy: /pet-agy wlacz${isInstalled ? '' : `\n${install}`}`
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

  const today = dayKey(await $.clock.now())
  // Your other computers' tokens and limits count too; both send the same totals under one id.
  const data = mergeDevices(await load($), await read($, remote), today)
  const body = JSON.stringify({
    group: me.group,
    id: me.id,
    nick: me.nick,
    today,
    days: recentTokens(data, today),
    streak: streak(data, today),
    best: data.best,
    fives: fives(data),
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

/** Uploads to the leaderboard and the sync when the last upload is over a minute old; never waits or fails. */
function pushSoon($: EngineInterface): void {
  void (async () => {
    const now = await $.clock.now()

    if (now - lastPush >= PUSH_EVERY_MS) {
      lastPush = now
      await Promise.allSettled([push($), pushSync($)])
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
      // With /pet-sync, every computer of yours shares one id: one row on the leaderboard.
      const id = (await read($, sync))?.personId ?? me?.id ?? newId()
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

// ---- the streak on all your computers (`/pet-sync`) ----

const SYNC_STORE = 'sync-v1'
const REMOTE_STORE = 'remote-v1'
const SYNC_PULL_EVERY_MS = 5 * 60_000
let lastSyncPull = 0
let isSyncPulling = false

async function loadSync($: EngineInterface): Promise<SyncConfig> {
  const raw = (await $.store.get(SYNC_STORE)) as Partial<NonNullable<SyncConfig>> | undefined

  if (raw === undefined || raw === null || typeof raw !== 'object') {
    return null
  }

  const { url, key, device, personId, token } = raw

  if (typeof url !== 'string' || typeof key !== 'string' || typeof device !== 'string' || typeof personId !== 'string') {
    return null
  }

  return typeof token === 'string' ? { url, key, device, personId, token } : { url, key, device, personId }
}

async function saveSync($: EngineInterface, value: SyncConfig): Promise<void> {
  await $.store.set(SYNC_STORE, value ?? undefined)
  await update($, sync, () => value)
}

async function loadRemote($: EngineInterface): Promise<Remote> {
  const raw = await $.store.get(REMOTE_STORE)
  const out: Remote = {}

  if (typeof raw === 'object' && raw !== null) {
    for (const [id, value] of Object.entries(raw)) {
      const device = cleanDevice(value)

      if (device !== undefined) {
        out[id] = device
      }
    }
  }

  return out
}

async function saveRemote($: EngineInterface, value: Remote): Promise<void> {
  await $.store.set(REMOTE_STORE, Object.keys(value).length > 0 ? value : undefined)
  await update($, remote, () => value)
}

const syncAuth = (s: NonNullable<SyncConfig>): Record<string, string> =>
  s.token !== undefined ? { authorization: `Bearer ${s.token}` } : {}

/** Sends this computer's own history (not the merged one) under the personal key. */
async function pushSync($: EngineInterface): Promise<void> {
  const config = await read($, sync)

  if (config === null) {
    return
  }

  const own = await load($)
  const me = await read($, friends)
  const reply = await $.http.fetch(`${config.url}/sync/${config.key}/${config.device}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', ...syncAuth(config) },
    body: JSON.stringify({
      personId: config.personId,
      ...(me !== null ? { nick: me.nick } : {}),
      limits: own.limits,
      tokens: own.tokens ?? {},
      best: own.best,
      earned: own.earned ?? {},
      maxed: own.maxed ?? [],
      ...(own.fivesOld !== undefined ? { fivesOld: own.fivesOld } : {}),
      ...(own.foldedUntil !== undefined ? { foldedUntil: own.foldedUntil } : {}),
    }),
  })

  if (!reply.ok) {
    throw new Error(`HTTP ${reply.status}`)
  }
}

/** Fetches your other computers' data; raises this computer's record to the shared one. */
async function pullSync($: EngineInterface): Promise<number> {
  const config = await read($, sync)

  if (config === null || isSyncPulling) {
    return 0
  }

  isSyncPulling = true

  try {
    lastSyncPull = await $.clock.now()
    const reply = await $.http.fetch(`${config.url}/sync/${config.key}`, { headers: syncAuth(config) })

    if (!reply.ok) {
      throw new Error(`HTTP ${reply.status}`)
    }

    const others = parseDevices(reply.text, config.device)
    await saveRemote($, others)

    // Skins unlocked by the shared record stay on after clean(), which reads this computer's record.
    const today = dayKey(lastSyncPull)
    const { before, after } = await save($, own => {
      const best = mergeDevices(own, others, today).best

      return best > own.best ? { ...own, best } : own
    })

    if (after === before) {
      refreshWindow($)
      void award($).catch(() => undefined)
    }

    return Object.keys(others).length
  } finally {
    isSyncPulling = false
  }
}

function pullSyncIfStale($: EngineInterface, now: number): void {
  if (now - lastSyncPull >= SYNC_PULL_EVERY_MS) {
    void pullSync($).catch(() => undefined)
  }
}

async function syncCommand($: EngineInterface, args: string): Promise<string> {
  const ask = parseSync(args)
  const config = await read($, sync)
  const me = await read($, friends)

  switch (ask.kind) {
    case 'error':
      return ask.text
    case 'status':
      return config === null
        ? 'Seria na kilku komputerach: /pet-sync kod (na pierwszym), potem /pet-sync dolacz <kod> (na drugim). Potrzebny serwer rankingu.'
        : `Synchronizacja włączona (${1 + Object.keys(await read($, remote)).length} komputery). Kod dla kolejnego: /pet-sync dolacz ${syncInviteOf(config)} · wyjdz`
    case 'leave':
      await saveSync($, null)
      await saveRemote($, {})
      return 'Synchronizacja wyłączona. Ten komputer liczy znów tylko własną serię (rekord zostaje).'
    case 'code': {
      if (config !== null && ask.url === undefined) {
        return `Na drugim komputerze wpisz:\n/pet-sync dolacz ${syncInviteOf(config)}\nTen kod działa jak hasło do Twojej serii — nie wysyłaj go innym.`
      }

      const url = ask.url ?? me?.url
      const token = ask.url !== undefined ? ask.token : me?.token

      if (url === undefined) {
        return 'Podaj serwer: /pet-sync kod https://serwer (ten sam, co do rankingu), albo najpierw dołącz do rankingu: /pet-znajomi dolacz …'
      }

      const fresh = {
        url,
        key: config?.key ?? newKey(),
        device: config?.device ?? newId(),
        personId: config?.personId ?? me?.id ?? newId(),
      }
      await saveSync($, token === undefined ? fresh : { ...fresh, token })

      try {
        await pushSync($)
      } catch (error) {
        return `Serwer nie przyjął danych (${error instanceof Error ? error.message : 'brak połączenia'}). Czy kolega ma już nową wersję serwera z /sync?`
      }

      const saved = (await read($, sync))!
      return `💻 Twoja seria jest na serwerze. Na drugim komputerze wpisz:\n/pet-sync dolacz ${syncInviteOf(saved)}\nTen kod działa jak hasło do Twojej serii — nie wysyłaj go innym.`
    }
    case 'join': {
      const device = config?.device ?? newId()
      const auth: Record<string, string> = ask.token !== undefined ? { authorization: `Bearer ${ask.token}` } : {}
      let others: Remote

      try {
        const reply = await $.http.fetch(`${ask.url}/sync/${ask.key}`, { headers: auth })

        if (!reply.ok) {
          throw new Error(`HTTP ${reply.status}`)
        }

        others = parseDevices(reply.text, device)
      } catch (error) {
        return `Nie udało się pobrać serii (${error instanceof Error ? error.message : 'brak połączenia'}). Sprawdź kod i czy serwer ma /sync.`
      }

      const personId = Object.values(others)[0]?.personId ?? me?.id ?? newId()
      const base = { url: ask.url, key: ask.key, device, personId }
      await saveSync($, ask.token === undefined ? base : { ...base, token: ask.token })
      await saveRemote($, others)

      // One person, one leaderboard row: this computer takes the shared id.
      if (me !== null && me.id !== personId) {
        await saveFriends($, { ...me, id: personId })
      }

      lastSyncPull = await $.clock.now()
      const today = dayKey(lastSyncPull)
      const { after } = await save($, own => ({ ...own, best: Math.max(own.best, mergeDevices(own, others, today).best) }))
      const merged = mergeDevices(after, others, today)
      lastPush = 0
      pushSoon($)
      await openPane($)

      const nick = Object.values(others).find(d => d.nick !== undefined)?.nick
      const hint = me === null && nick !== undefined ? `\nRanking: dołącz tu też do grupy jako ${nick}: /pet-znajomi dolacz <serwer>#<grupa> ${nick}` : ''
      return `💻 Połączono z ${Object.keys(others).length} komputerem/ami. Wspólna seria: ${streak(merged, today)} dni (rekord ${merged.best}).${hint}`
    }
  }
}

// ---- reactions ----

let reactionSeq = 0

/** Shows a reaction over the crab for a moment; never waits the caller. */
function react($: EngineInterface, value: Reaction): void {
  if (value === 'none') {
    return
  }

  reactionSeq += 1
  const mine = reactionSeq

  void (async () => {
    await update($, reaction, () => value)
    refreshWindow($)
    await $.clock.sleep(HOLD_MS)

    if (reactionSeq === mine) {
      await update($, reaction, () => 'none')
      refreshWindow($)
    }
  })().catch(() => undefined)
}

/** One pet: counted on this computer, with hearts. */
async function petCrab($: EngineInterface): Promise<void> {
  react($, 'love')
  await save($, own => ({ ...own, pets: (own.pets ?? 0) + 1 }))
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
  const data = env.CLAUDE_PLUGIN_DATA || (root ? `${root}/../claudy-data` : '')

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

/** The Raster's key: a new size (another character, a taller hat) mounts a new Raster. */
const rasterKey = (r: { columns: number; rows: number }) => `crab-${r.columns}x${r.rows}`
/** The terminal pane's size, as the last draw reported it: Klaudia's picture fills it. */
let paneColumns: number | undefined
let paneRows: number | undefined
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
      const today = dayKey(await $.clock.now())
      const data = await shown($, today)
      const skin = wornSkin(data)
      const picture = petRaster(skin, mood(data, today), await read($, activity), frame, await read($, reaction), characterOf(data), paneColumns, paneRows)
      const result = await $.ui.blit({ requestId: PANE, key: rasterKey(picture), cells: picture.cells })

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
const openPane = ($: EngineInterface) => $.ui.open({ id: PANE, title: 'Claudy', placement: 'widget' })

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
    await save($, own => ({ ...own }))
    await setActivity($, 'idle')
    await $.command.register({ name: 'pet', description: 'Otwórz panel Claudy (/pet okno · /pet zamknij · /pet skin [nazwa] · /pet kolor [nazwa] · /pet postac krab|klaudia)' })
    await $.command.register({ name: 'pet-test', description: 'Claudy: włącz/wyłącz tryb testowy (wszystkie skiny odblokowane)' })
    await $.command.register({ name: 'pet-znajomi', description: 'Claudy: ranking znajomych (dolacz <url>#<grupa> <nick> · zaproszenie · odswiez · wyjdz)' })
    await $.command.register({ name: 'pet-sync', description: 'Claudy: ta sama seria na kilku komputerach (kod · dolacz <kod> · wyjdz)' })
    await $.command.register({ name: 'pet-agenci', description: 'Claudy: tokeny AntiGravity (wlacz · wylacz)' })
    await $.command.register({ name: 'pet-agy', description: 'Claudy: wspólny wygląd i seria z krabem w agy (wlacz · wylacz)' })
    const savedAgents = cleanAgents(await $.store.get(AGENTS_KEY))
    await update($, agents, () => savedAgents)
    scanAgentsSoon($)
    const me = await loadFriends($)
    await update($, friends, () => me)
    const config = await loadSync($)
    // The other computers' last known data, so the shared streak shows before the first fetch.
    const known = config === null ? {} : await loadRemote($)
    await update($, sync, () => config)
    await update($, remote, () => known)
    await update($, reaction, () => 'none')

    if (config !== null) {
      void pullSync($).catch(() => undefined)
    }

    void openPane($)
    void $.session.usage().then(usage => measure($, usage.rateLimits))

    return next(e)
  })

  on('command.run', { command: 'pet' }, async ($, e) => {
    const word = e.args.trim().toLowerCase()
    const [first = '', ...rest] = word.split(/\s+/)

    if (first === 'skin' || first === 'skiny' || first === 'skins' || first === 'garderoba') {
      const answer = skinCommand(await load($), rest.join(' '))
      if (answer.wear !== undefined) {
        const wear = answer.wear
        await save($, own => ({ ...own, skin: wear }))
      }
      return { text: answer.text }
    }

    if (first === 'kolor' || first === 'kolory' || first === 'color' || first === 'colour') {
      const answer = colorCommand(await load($), rest.join(' '))
      if (answer.set !== undefined) {
        const { set } = answer
        await save($, ({ color: _old, ...own }) => (set === null ? own : { ...own, color: set }))
      }
      return { text: answer.text }
    }

    if (word === 'okno' || word === 'window') {
      return { text: await openWindow($, await windowState($)) }
    }

    if (word === 'zamknij' || word === 'close') {
      return { text: await closeWindow($) }
    }

    if (word === 'poglaszcz' || word === 'pogłaszcz' || word === 'glaskaj' || word === 'głaskaj' || word === 'pet') {
      const who = characterOf(await load($))
      await petCrab($)
      await openPane($)
      return { text: who === 'klaudia' ? '🎀 „N-nie głaszcz mnie po głowie! …no dobra, jeszcze raz.”' : '🦀🥰 Krab mruczy z zadowolenia.' }
    }

    const [verb = '', name = ''] = word.split(/\s+/)

    if (verb === 'postac' || verb === 'postać' || verb === 'character') {
      const who = parseCharacter(name)

      if (who === undefined) {
        return { text: `Postać: /pet postac krab · /pet postac klaudia (teraz: ${textsOf(characterOf(await load($))).name})` }
      }

      await save($, own => ({ ...own, character: who }))
      await openPane($)
      return { text: who === 'klaudia' ? '🎀 Klaudia: „Hmph. N-nie żebym się cieszyła, że to ja…”' : '🦀 Krab wraca do panelu.' }
    }

    await openPane($)

    return { text: 'Claudy otwarty. /pet okno: postać w okienku na pulpicie · /pet postac krab|klaudia' }
  })

  on('command.run', { command: 'pet-test' }, async $ => {
    // clean() puts a test-only skin back to Zielony when test mode goes off.
    const { after } = await save($, own => clean({ ...own, test: own.test !== true }))
    const isOn = after.test === true
    await openPane($)

    return {
      text: isOn
        ? '🧪 Tryb testowy włączony: wszystkie skiny odblokowane. Seria i rekord bez zmian. Wyłącz ponownie /pet-test.'
        : 'Tryb testowy wyłączony: skiny znów odblokowuje seria.',
    }
  })

  on('command.run', { command: 'pet-znajomi' }, async ($, e) => ({ text: await friendsCommand($, e.args) }))

  on('command.run', { command: 'pet-agenci' }, async ($, e) => ({ text: await agentsCommand($, e.args) }))

  on('command.run', { command: 'pet-agy' }, async ($, e) => ({ text: await agyCommandRun($, e.args) }))

  on('command.run', { command: 'pet-sync' }, async ($, e) => ({ text: await syncCommand($, e.args) }))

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
      const command = 'command' in e && typeof e.command === 'string' ? e.command : undefined
      react($, reactionFor(e.tool, command, result.isError === true))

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
      scanAgentsSoon($)
    }

    // Every turn's tokens, the main thread's and each subagent's (each reports its own).
    const usage = result.usage

    if (usage !== undefined) {
      void (async () => {
        const today = dayKey(await $.clock.now())
        const { before, after } = await save($, own => addTokens(own, today, usage))

        if (after !== before) {
          pushSoon($)
        }
      })().catch(() => undefined)
    }

    return result
  })

  // ---- the pane ----

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const doing = await read($, activity)
    const live = await read($, window5h)
    const me = await read($, friends)
    const ranks = await read($, board)
    const which = await read($, view)
    const config = await read($, sync)
    const others = await read($, remote)
    const react = await read($, reaction)
    const now = await $.clock.now()
    const today = dayKey(now)
    const agentData = await read($, agents)
    const agentList = agentData.isOn ? agentRows(agentData, today) : []
    // Everything below reads your computers together (just this one without /pet-sync).
    const data = mergeDevices(await read($, pet), others, today)
    const info = streakInfo(data, today)
    const days = info.streak
    const earnedCount = ACHIEVEMENTS.filter(a => data.earned?.[a.id] !== undefined).length
    const computers = 1 + Object.keys(others).length
    const who = characterOf(data)
    const texts = textsOf(who)
    const doingText = react !== 'none' ? texts.reaction[react] : doing === 'idle' ? '' : ACTIVITY_TEXT[doing]

    if (me !== null) {
      pullIfStale($, ranks, now)
    }

    if (agentData.isOn) {
      scanAgentsSoon($)
    }

    if (config !== null) {
      pullSyncIfStale($, now)
    }

    const rows = (which === 'today' ? ranks?.today : ranks?.week) ?? []
    const myRank = (ranks?.today ?? []).findIndex(r => r.id === me?.id) + 1
    const tokensToday = dayTokens(data, today)
    const cacheToday = data.tokens?.[today]?.cache ?? 0
    const tokensText = `Dziś ${formatTokens(tokensToday)} tokenów · 7 dni ${formatTokens(weekTokens(data, today))}`
    const rowText = (r: { nick: string; tokens: number; streak: number; fives?: number }, i: number) =>
      `${i + 1}. ${r.nick} — ${formatTokens(r.tokens)} tok. · 🔥 ${r.streak} ${r.streak === 1 ? 'dzień' : 'dni'}${r.fives !== undefined ? ` · ⚡ ${r.fives}` : ''}`
    const fiveCount = fives(data)
    const feeling = mood(data, today)
    const skin = wornSkin(data)
    const upcoming = nextSkin(data)
    const todayMax = Math.round(data.limits[today] ?? 0)
    const nowText = live === null ? 'brak odczytu (limit widać tylko na subskrypcji)' : `${Math.round(live.percent)}%${resetTime(live.resetsAt)}`

    const wear = (id: string) => () => {
      void save($, own => ({ ...own, skin: id }))
    }
    const choose = (id: Character) => () => {
      void save($, own => ({ ...own, character: id }))
    }
    const recolor = (id: string | null) => () => {
      void save($, ({ color: _old, ...own }) => (id === null ? own : { ...own, color: id }))
    }

    // The terminal draws no SVG: the crab as animated pixel art, and the figures as text.
    if (e.surface === 'terminal') {
      const { Raster } = $.ui.resolve(e)
      const size = e.props as { bodyColumns?: unknown; scroll?: { bodyRows?: unknown } }
      // A column spare on the right, so the picture never wraps; rows left for the text under it.
      paneColumns = typeof size.bodyColumns === 'number' && size.bodyColumns > 0 ? size.bodyColumns - 1 : undefined
      const bodyRows = size.scroll?.bodyRows
      const limitLine = `Limit 5h teraz: ${nowText}. Dziś max ${todayMax}/${LIMIT_GOAL}%. ${texts.mood[feeling]}`
      // The lines of text under the picture (a long one wraps), and one row spare.
      const textRows =
        7 + (paneColumns !== undefined ? Math.ceil(limitLine.length / paneColumns) - 1 : 1) + (me !== null ? 1 + Math.min(5, ranks?.today.length ?? 0) : 0) + agentList.length
      paneRows = typeof bodyRows === 'number' && bodyRows > textRows + 10 ? bodyRows - textRows : undefined
      const picture = petRaster(skin, feeling, doing, frame, react, who, paneColumns, paneRows)
      animate($)

      return (
        <Box flexDirection="column">
          <Raster key={rasterKey(picture)} columns={picture.columns} rows={picture.rows} cells={picture.cells} />
          <Text bold>{texts.emoji} Claudy ({who === 'klaudia' ? `Klaudia, ${skin.name}` : skin.name}) {doingText}</Text>
          <Text>🔥 Seria dzienna: {days} dni (rekord {data.best}) · ❄️ {info.freezes}/{FREEZE_MAX} · ⚡ Okna 5h: {fiveCount}</Text>
          <Text dimColor>{limitLine}</Text>
          <Text dimColor>🪙 {tokensText}</Text>
          {agentList.map(a => <Text key={`agent-${a.id}`} dimColor>{agentText(a)}</Text>)}
          {me !== null && <Text bold>🏆 Ranking „{me.group}” (dziś)</Text>}
          {me !== null && (ranks?.today ?? []).slice(0, 5).map((r, i) => <Text key={r.id}>{rowText(r, i)}</Text>)}
          <Text dimColor>🏅 Osiągnięcia: {earnedCount}/{ACHIEVEMENTS.length}{config !== null ? ` · 💻 ${computers} komputery` : ''}</Text>
          <Text dimColor>/pet okno: postać w okienku na pulpicie · /pet poglaszcz · /pet postac krab|klaudia</Text>
        </Box>
      )
    }

    const { Svg } = $.ui.resolve(e)
    const alt = `${texts.name} ${skin.name}${doingText === '' ? `, ${feeling}` : `: ${doingText}`}`

    // The small widget form: the crab at work, the streak and today's limit.
    if (e.props.placement === 'widget') {
      return (
        <Box flexDirection="row" alignItems="center" gap={1}>
          <Svg source={petSvg(skin, feeling, 92, false, doing, react, who)} alt={alt} width={92} isInteractive />
          <Box flexDirection="column">
            <Text bold>🔥 {days} {days === 1 ? 'dzień' : 'dni'}{info.freezes > 0 ? ` · ❄️ ${info.freezes}` : ''} · ⚡ {fiveCount}</Text>
            <Text dimColor>{doingText === '' ? `Limit 5h: ${live === null ? '–' : `${Math.round(live.percent)}%`}` : doingText}</Text>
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
          <Svg source={petSvg(skin, feeling, 230, false, doing, react, who)} alt={alt} width={230} isInteractive />
          <Text bold>🔥 Seria dzienna: {days} {days === 1 ? 'dzień' : 'dni'} · ⚡ Okna 5h: {fiveCount}</Text>
          <Text dimColor>⚡ każde okno 5h wyciśnięte na {LIMIT_GOAL}% to punkt (kilka dziennie); licznik nigdy nie spada</Text>
          <Text dimColor>{doingText === '' ? texts.mood[feeling] : doingText}</Text>
          <Text dimColor>
            ❄️ Mrożenia: {info.freezes}/{FREEZE_MAX} (1 za każde 7 dni serii; ratuje jeden opuszczony dzień)
          </Text>
          <Button key="pet-crab" variant="secondary" onPress={() => void petCrab($).catch(() => undefined)}>
            {texts.pet}{(data.pets ?? 0) > 0 ? ` (${data.pets})` : ''}
          </Button>
        </Box>

        {bar('Limit 5h teraz', live?.percent ?? 0, 100, nowText, LIMIT_GOAL)}
        {bar('Dzisiejszy rekord', todayMax, 100, `${todayMax}% (cel ${LIMIT_GOAL}%)`, LIMIT_GOAL)}
        <Box flexDirection="column" gap={0}>
          <Text>🪙 {tokensText}</Text>
          <Text dimColor>input + output; cache dziś osobno: {formatTokens(cacheToday)}</Text>
        </Box>

        {agentList.length > 0 && (
          <Box flexDirection="column" gap={0}>
            <Text bold>Inni agenci</Text>
            {agentList.map(a => <Text key={`agent-${a.id}`}>{agentText(a)}</Text>)}
            <Text dimColor>Tylko podgląd: do serii i rankingu liczy się Claude.</Text>
          </Box>
        )}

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
          <Text bold>🏅 Osiągnięcia {earnedCount}/{ACHIEVEMENTS.length}</Text>
          <Box flexDirection="row" gap={2} flexWrap="wrap">
            {ACHIEVEMENTS.map(a => {
              const day = data.earned?.[a.id]

              return (
                <Box key={`ach-${a.id}`} flexDirection="column" alignItems="center" gap={0}>
                  <Text dimColor={day === undefined}>{day === undefined ? '🔒' : a.emoji} {a.name}</Text>
                  <Text dimColor>{day === undefined ? a.hint : day}</Text>
                </Box>
              )
            })}
          </Box>
        </Box>

        <Box flexDirection="column" gap={1}>
          <Text bold>Postać</Text>
          <Box flexDirection="row" gap={2} flexWrap="wrap">
            {CHARACTERS.map(ch => (
              <Box key={`char-${ch.id}`} flexDirection="column" alignItems="center" gap={1}>
                <Svg source={petSvg(skin, 'happy', 64, false, undefined, 'none', ch.id)} alt={ch.name} width={64} />
                <Text>{ch.emoji} {ch.name}</Text>
                {ch.id === who ? (
                  <Text color="success">Wybrana</Text>
                ) : (
                  <Button key={`choose-${ch.id}`} variant="secondary" onPress={choose(ch.id)}>Wybierz</Button>
                )}
              </Box>
            ))}
          </Box>
        </Box>

        <Box flexDirection="column" gap={1}>
          <Text bold>Garderoba</Text>
          <Box flexDirection="row" gap={2} flexWrap="wrap">
            {SKINS.map(s => {
              const isOpen = isUnlocked(data, s)

              return (
                <Box key={s.id} flexDirection="column" alignItems="center" gap={1}>
                  <Svg source={petSvg(paint(s, data.color), 'happy', 64, !isOpen, undefined, 'none', who)} alt={isOpen ? s.name : `${s.name} (zablokowany)`} width={64} isInteractive={isOpen} />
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

        <Box flexDirection="column" gap={1}>
          <Text bold>Kolor pancerza</Text>
          {who === 'klaudia' && <Text dimColor>Kolor zmienia kraba; Klaudia zostaje w swoich kolorach.</Text>}
          <Box flexDirection="row" gap={2} flexWrap="wrap">
            {[null, ...COLORS].map(c => {
              const id = c === null ? null : c.id
              const name = c === null ? 'Kolor skina' : c.name
              const isOn = (data.color ?? null) === id
              const base = SKINS.find(s => s.id === data.skin) ?? SKINS[0]!

              return (
                <Box key={`color-${id ?? 'own'}`} flexDirection="column" alignItems="center" gap={1}>
                  <Svg source={petSvg(paint(base, id ?? undefined), 'happy', 48)} alt={name} width={48} />
                  {isOn ? (
                    <Text color="success">{name}</Text>
                  ) : (
                    <Button key={`recolor-${id ?? 'own'}`} variant="secondary" onPress={recolor(id)}>{name}</Button>
                  )}
                </Box>
              )
            })}
          </Box>
        </Box>

        <Text dimColor>
          Rekord: {data.best} dni · dzień liczy się, gdy zużyjesz {LIMIT_GOAL}% limitu 5h · {me === null ? 'ranking wyłączony' : 'do rankingu idą tylko nick, losowe id, tokeny i seria'}
        </Text>
        <Text dimColor>
          {config === null
            ? '💻 Seria tylko z tego komputera. Inny komputer? /pet-sync kod'
            : `💻 Wspólna seria z ${computers} ${computers === 1 ? 'komputera' : 'komputerów'} · kod dla kolejnego: /pet-sync kod`}
        </Text>
        {data.test === true && <Text color="warning">🧪 Tryb testowy: wszystkie skiny odblokowane (/pet-test wyłącza)</Text>}
      </Box>
    )
  })
}
