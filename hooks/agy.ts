// Claudy as a plugin of the AntiGravity terminal (`agy`), which needs no Claude Code: plugin.json and hooks.json
// at the root, the scripts in agy/. Here is the pure part: the picture, the texts, the limits, agy's settings.
// No `$`, no Node.

import type { Activity, Board, DeviceData, PetData, Reaction, TokenDay } from '../types'
import {
  ACHIEVEMENTS,
  ACTIVITY_TEXT,
  LIMIT_GOAL,
  characterOf,
  clean,
  cleanFives,
  colorCommand,
  dayKey,
  dayTokens,
  fives,
  formatTokens,
  mergeDevices,
  mood,
  parseCharacter,
  recordLimit,
  recordWindow,
  skinCommand,
  streakInfo,
  weekTokens,
  windowKey,
  wornSkin,
} from './pet.js'
import { WIDTH, crabPixels, klaudiaPixels, klaudiaPlacement } from './pixel.js'

/** Where agy installs the plugin, and where Claudy keeps its files for agy. */
export const agyPlugin = (home: string): string => `${home}/.gemini/config/plugins/claudy`
export const agyFolder = (home: string): string => `${home}/.claudy`
export const agySettings = (home: string): string => `${home}/.gemini/antigravity-cli/settings.json`

export const AGY_INSTALL = 'agy plugin install https://github.com/PiotrekPWP25/Claudy'

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

// ---- agy's settings ----

/** Our status line, wherever the plugin is installed. */
const OURS = /claudy.*[\\/]agy[\\/]statusline\.mjs/i

export function agyCommand(script: string): string {
  const path = script.replace(/\\/g, '/')

  return /\s/.test(path) ? `node "${path}"` : `node ${path}`
}

export type SettingsEdit = { text?: string; error?: string }

function parseSettings(text: string): Record<string, unknown> | undefined {
  try {
    const json: unknown = text.trim() === '' ? {} : JSON.parse(text)

    return typeof json === 'object' && json !== null && !Array.isArray(json) ? (json as Record<string, unknown>) : undefined
  } catch {
    return undefined
  }
}

const commandOf = (settings: Record<string, unknown>): string => {
  const line = settings.statusLine as { command?: unknown } | null | undefined

  return typeof line?.command === 'string' ? line.command : ''
}

const UNREADABLE = 'Nie umiem odczytać ustawień agy (settings.json), więc niczego w nich nie zmieniam.'

/** The settings with the crab's status line; no text when it is there already. Someone else's is never replaced. */
export function addStatusLine(text: string, command: string): SettingsEdit {
  const settings = parseSettings(text)

  if (settings === undefined) {
    return { error: UNREADABLE }
  }

  const present = commandOf(settings)

  if (present === command) {
    return {}
  }

  if (present !== '' && !OURS.test(present)) {
    return { error: 'agy ma już własny pasek statusu, więc go nie nadpisuję. Usuń go w agy (/statusline delete) i spróbuj ponownie.' }
  }

  return { text: `${JSON.stringify({ ...settings, statusLine: { type: 'command', command, stack_with_default: true } }, null, 2)}\n` }
}

/** The settings without the crab's status line; no text when there is nothing of ours in them. */
export function removeStatusLine(text: string): SettingsEdit {
  const settings = parseSettings(text)

  if (settings === undefined) {
    return { error: UNREADABLE }
  }

  if (!OURS.test(commandOf(settings))) {
    return {}
  }

  const { statusLine: _ours, ...rest } = settings

  return { text: `${JSON.stringify(rest, null, 2)}\n` }
}

// ---- the files both sides read ----

/** The looks in a file and when they were picked: of agy's and Claude's, the later one is worn. */
export type Looks = { data: PetData; lookAt: number }

const readJson = (text: string): Record<string, unknown> => {
  try {
    const json: unknown = JSON.parse(text)

    return typeof json === 'object' && json !== null && !Array.isArray(json) ? (json as Record<string, unknown>) : {}
  } catch {
    // Missing or damaged: as good as empty.
    return {}
  }
}

export function parseLooks(text: string): Looks {
  const raw = readJson(text)

  // Whether the skin is unlocked is up to the reader, who knows the whole record.
  return { data: clean({ ...raw, best: Number.MAX_SAFE_INTEGER }), lookAt: isNumber(raw.lookAt) ? raw.lookAt : 0 }
}

export const isSameLook = (a: PetData, b: PetData): boolean => a.skin === b.skin && a.color === b.color && characterOf(a) === characterOf(b)

/** `data` wearing what `look` wears. */
export function wearLook(data: PetData, look: PetData): PetData {
  const { color: _color, character: _character, ...rest } = data
  const worn = clean({ ...rest, skin: look.skin, color: look.color, character: look.character })

  // A skin unlocked only where it was picked: the color and the character come over, the skin worn here stays.
  return worn.skin === look.skin ? worn : clean({ ...worn, skin: data.skin })
}

/** `claude.json`: what Claude Code on this computer shares with agy (`/pet-agy wlacz` there). */
export const claudeFile = (data: PetData, lookAt: number): string => {
  const { limits, skin, best, color, character, test, tokens } = data

  return JSON.stringify({ limits, skin, best, color, character, test, tokens, lookAt })
}

// ---- the limits agy reports ----

/** The part of agy's status line input Claudy looks at. The rest (the account's email, paths, titles) is not read. */
export type AgyStatus = {
  agent_state?: unknown
  cycle_mode?: unknown
  tool_confirmation_pending?: unknown
  terminal_width?: unknown
  context_window?: { used_percentage?: unknown } | null
  quota?: Record<string, { remaining_fraction?: unknown; reset_time?: unknown; reset_in_seconds?: unknown; disabled?: unknown } | null> | null
}

/** One long limit: how much of it was used when `day` began, and the most seen since, 0-100; `reset` in ms. */
type LongLimit = { day: string; start: number; last: number; reset?: number }

/** `limits.json`: agy's part of the crab's life, and what it is counted from. */
export type AgyLimits = { data: PetData; kind?: 'five' | 'week'; long: Record<string, LongLimit> }

export function parseAgyLimits(text: string): AgyLimits {
  const raw = readJson(text)
  const long: AgyLimits['long'] = {}

  for (const [id, value] of Object.entries(typeof raw.long === 'object' && raw.long !== null ? raw.long : {})) {
    const { day, start, last, reset } = (value ?? {}) as Partial<LongLimit>

    if (typeof day === 'string' && isNumber(start) && isNumber(last)) {
      long[id] = { day, start, last, ...(isNumber(reset) ? { reset } : {}) }
    }
  }

  const { limits, best } = clean(raw)

  return { data: { limits, best, skin: 'classic', ...cleanFives(raw) }, long, ...(raw.kind === 'five' || raw.kind === 'week' ? { kind: raw.kind } : {}) }
}

export const agyLimitsFile = ({ data, kind, long }: AgyLimits): string => {
  const { limits, best, maxed, fivesOld, foldedUntil } = data

  return JSON.stringify({ limits, best, maxed, fivesOld, foldedUntil, kind, long })
}

const SHORT_S = 6 * 3600
/** An even share of a weekly limit for one day, in percent of the week. */
const DAY_SHARE = 100 / 7
const HOUR_MS = 3_600_000

/**
 * A long limit after a reading. Several agy sessions report at once, some with an old reading, so less used
 * means nothing by itself: a limit was renewed only when its reset moved on by a whole period.
 */
function nextLong(id: string, was: LongLimit | undefined, used: number, reset: number | undefined, today: string): LongLimit {
  const at = reset ?? was?.reset
  const more = at !== undefined ? { reset: at } : {}
  const moved = reset !== undefined && was?.reset !== undefined ? reset - was.reset : 0

  if (moved > (/week/i.test(id) ? 6 * 24 : 12) * HOUR_MS) {
    return { day: today, start: 0, last: used, ...more }
  }

  // The first look, or another account's limit: what today used of it is not known.
  if (was === undefined || Math.abs(moved) > HOUR_MS) {
    return { day: today, start: used, last: used, ...more }
  }

  return { day: today, start: was.day === today ? was.start : was.last, last: Math.max(was.last, used), ...more }
}

/**
 * A reading of agy's limits. A 5-hour limit counts as Claude's does. An account with a weekly limit alone
 * could never use 80% of it each day, so there the day's goal is its even share, a seventh of the week.
 * The same object when nothing changed.
 */
export function measureAgy(before: AgyLimits, status: AgyStatus, now: number): AgyLimits {
  const today = dayKey(now)
  const quotas = Object.entries(status.quota ?? {}).flatMap(([id, q]) => {
    if (q === null || q.disabled === true || !isNumber(q.remaining_fraction)) {
      return []
    }

    const resetAt = typeof q.reset_time === 'string' ? q.reset_time : undefined
    const ms = Date.parse(resetAt ?? '')
    const reset = Number.isFinite(ms) ? ms : undefined

    // Past its reset, a reading tells of a window that is over: an idle session's, perhaps yesterday's.
    return reset !== undefined && reset <= now
      ? []
      : [{ id, used: Math.min(100, Math.max(0, (1 - q.remaining_fraction) * 100)), reset, resetAt, isShort: !/week/i.test(id) && isNumber(q.reset_in_seconds) && q.reset_in_seconds <= SHORT_S }]
  })

  if (quotas.length === 0) {
    return before
  }

  const short = quotas.filter(q => q.isShort)

  if (short.length > 0) {
    let data = before.data

    for (const { used, resetAt } of short) {
      data = recordWindow(recordLimit(data, today, Math.floor(used + 1e-6)), windowKey(resetAt), used)
    }

    return data === before.data && before.kind === 'five' ? before : { ...before, data, kind: 'five' }
  }

  const long = { ...before.long }
  let percent = 0
  let isNew = before.kind !== 'week'

  for (const { id, used, reset } of quotas) {
    const was = long[id]
    const next = nextLong(id, was, used, reset, today)

    // The reset jitters by seconds: that alone is not worth a write.
    if (was === undefined || was.day !== today || was.start !== next.start || Math.abs(was.last - next.last) > 0.01 || Math.abs((was.reset ?? 0) - (next.reset ?? 0)) > 60_000) {
      long[id] = next
      isNew = true
    }

    percent = Math.max(percent, ((next.last - next.start) / DAY_SHARE) * 100)
  }

  return isNew ? { data: recordLimit(before.data, today, Math.floor(percent + 1e-6)), kind: 'week', long } : before
}

// ---- everything together ----

const NO_DEVICE = 'claude'

/** What the scripts read from `~/.claudy`. */
export type AgyFiles = { pet: string; limits: string; claude: string; tokens: Record<string, TokenDay>; remote: Record<string, DeviceData> }

export type AgyCrab = {
  /** agy on this computer alone: what the sync sends. */
  own: PetData
  /** With your other computers (`/pet-sync`). */
  shared: PetData
  /** What the leaderboard gets: `shared` without agy's tokens, which weigh differently than Claude's. */
  ranked: PetData
  /** With Claude Code on this computer too, wearing the looks picked last: what is drawn. */
  shown: PetData
  /** Claude Code's tokens here, when it shares its crab. */
  claudeTokens?: PetData
  kind?: 'five' | 'week'
}

export function agyCrab(files: AgyFiles, today: string): AgyCrab {
  const pet = parseLooks(files.pet)
  const { data: counted, kind } = parseAgyLimits(files.limits)
  const own: PetData = { ...pet.data, ...counted, skin: pet.data.skin, tokens: files.tokens }
  const shared = mergeDevices(own, files.remote, today)
  const ranked = mergeDevices({ ...own, tokens: {} }, files.remote, today)

  if (files.claude === '') {
    return { own, shared, ranked, shown: clean(shared), ...(kind !== undefined ? { kind } : {}) }
  }

  const claude = parseLooks(files.claude)
  const theirs = clean({ ...readJson(files.claude), skin: 'classic' })
  const device: DeviceData = { personId: '', limits: theirs.limits, best: theirs.best, tokens: {}, earned: {} }
  const both = mergeDevices(shared, { [NO_DEVICE]: device }, today)
  const isTest = own.test === true || theirs.test === true

  return {
    own,
    shared,
    ranked,
    shown: wearLook(isTest ? { ...both, test: true } : both, claude.lookAt > pet.lookAt ? claude.data : pet.data),
    claudeTokens: theirs,
    ...(kind !== undefined ? { kind } : {}),
  }
}

// ---- the commands in agy ----

/**
 * The commands in agy's `/` menu, each a file in skills/: from any other folder agy puts its path in the name.
 * They have no `name:`: with one, Claude Code refuses the mod's own `/pet`; agy names them after their folders.
 * `user-invocable: false` there keeps them out of Claude Code, which has its own; agy shows them all the same. The menu completes names alone, not the words
 * after them, so what is picked most has a name of its own; `does` is the same thing said as `/pet …`.
 */
export const AGY_COMMANDS: readonly { name: string; does: string; hint: string }[] = [
  { name: 'pet', does: '', hint: 'Krab: seria, tokeny, ranking i lista komend' },
  { name: 'pet-okno', does: 'okno', hint: 'Krab w okienku na pulpicie' },
  { name: 'pet-zamknij', does: 'zamknij', hint: 'Zamknij okienko kraba' },
  { name: 'pet-skin', does: 'skin', hint: 'Skiny kraba: lista, a z nazwą zmiana' },
  { name: 'pet-kolor', does: 'kolor', hint: 'Kolory kraba: lista, a z nazwą zmiana' },
  { name: 'pet-klaudia', does: 'postac klaudia', hint: 'Klaudia zamiast kraba' },
  { name: 'pet-krab', does: 'postac krab', hint: 'Krab zamiast Klaudii' },
  { name: 'pet-poglaszcz', does: 'poglaszcz', hint: 'Pogłaszcz kraba' },
  { name: 'pet-osiagniecia', does: 'osiagniecia', hint: 'Osiągnięcia: zdobyte i do zdobycia' },
  { name: 'pet-znajomi', does: 'znajomi', hint: 'Ranking znajomych (dolacz <serwer>#<grupa> <nick> · zaproszenie · odswiez · wyjdz)' },
  { name: 'pet-sync', does: 'sync', hint: 'Ta sama seria na kilku komputerach (kod · dolacz <kod> · wyjdz)' },
  { name: 'pet-agenci', does: 'agenci', hint: 'Tokeny: agy i Claude Code' },
  { name: 'pet-test', does: 'test', hint: 'Tryb testowy: wszystkie skiny odblokowane' },
  { name: 'pet-agy', does: 'agy', hint: 'Krab pod polem wpisywania (wlacz · wylacz)' },
]

const HELP = '/pet skin · kolor · postac krab|klaudia · poglaszcz · okno · zamknij · osiagniecia · znajomi · sync · agenci · test · agy wlacz|wylacz'

/** What a command leaves for the script to do: change `pet.json`, or something outside it. */
export type AgyAnswer = {
  text: string
  look?: Partial<Pick<PetData, 'skin' | 'color' | 'character'>>
  isPetted?: boolean
  test?: boolean
  run?: { kind: 'open' | 'close' | 'friends' | 'sync' | 'agy'; args: string }
}

const plain = (word: string): string => word.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l')

const tokensText = (name: string, data: PetData, today: string): string => `${name}: dziś ${formatTokens(dayTokens(data, today))} · 7 dni ${formatTokens(weekTokens(data, today))}`

/** The board while it is still of `today`: yesterday's ranks are not today's. */
export const boardOf = (board: Board | undefined, today: string): Board => (board != null && dayKey(board.at) === today ? board : null)

export const boardText = (board: Board, me: string): string =>
  board === null
    ? 'jeszcze niepobrany dziś (/pet-znajomi odswiez)'
    : board.today.length === 0
      ? (board.error ?? 'jeszcze nikogo dziś')
      : board.today.slice(0, 10).map((r, i) => `${i + 1}. ${r.nick}${r.id === me ? ' (Ty)' : ''}: ${formatTokens(r.tokens)} · 🔥 ${r.streak}`).join('\n')

/** Today's part of the goal, in the limit this account has. */
const goalText = ({ shared, kind }: AgyCrab, today: string): string =>
  `${Math.round(shared.limits[today] ?? 0)}/${LIMIT_GOAL}% ${kind === 'five' ? 'limitu 5h' : 'dziennej porcji limitu'}`

function panel(crab: AgyCrab, today: string, group: { name: string; id: string; board: Board } | undefined): string {
  const { own, shown, shared, claudeTokens } = crab
  const { streak, freezes } = streakInfo(shown, today)
  const lines = [
    `${characterOf(shown) === 'klaudia' ? '🎀 Klaudia' : '🦀 Krab'}, skin ${wornSkin(shown).name}`,
    `🔥 Seria: ${streak} (rekord ${shown.best}) · ❄️ ${freezes}${fives(shared) > 0 ? ` · ⚡ ${fives(shared)}` : ''}`,
    `🎯 Dziś: ${goalText(crab, today)}`,
    `🪙 ${tokensText('Tokeny agy', own, today)}`,
    ...(claudeTokens !== undefined ? [`🪙 ${tokensText('Claude Code', claudeTokens, today)}`] : []),
    `🏅 Osiągnięcia: ${Object.keys(shared.earned ?? {}).length}/${ACHIEVEMENTS.length}`,
    ...(group !== undefined ? [`🏆 Ranking „${group.name}” (dziś)`, boardText(group.board, group.id)] : []),
    HELP,
  ]

  return lines.join('\n')
}

/** The command and its words when a message is ours: `/pet …`, `/pet-skin …`, or as agy's menu writes it, `/claudy:pet …`. */
export function agyWords(input: string): { verb: string; args: string } | undefined {
  const [, name = '', rest = ''] = /^\s*\/(?:claudy:)?(pet(?:-[a-z]+)?)(?:\s+([\s\S]*))?$/i.exec(input) ?? []
  const known = AGY_COMMANDS.find(c => c.name === name.toLowerCase())

  if (known === undefined) {
    return undefined
  }

  const [, verb = '', args = ''] = /^(\S*)\s*([\s\S]*)$/.exec(`${known.does} ${rest}`.trim()) ?? []

  // Only the verb is lowered: a group's name and a nick keep their letters.
  return { verb: plain(verb), args: args.trim() }
}

/** Answers a command typed in agy, or says what the script has to do for it. */
export function agyPet(crab: AgyCrab, { verb, args }: { verb: string; args: string }, today: string, group?: { name: string; id: string; board: Board }): AgyAnswer {
  const { own, shown, shared, claudeTokens } = crab
  const isKlaudia = characterOf(shown) === 'klaudia'

  switch (verb) {
    case '':
      return { text: panel(crab, today, group) }
    case 'skin':
    case 'skiny':
    case 'skins':
    case 'garderoba': {
      const { text, wear } = skinCommand(shown, args.toLowerCase())

      return wear === undefined ? { text } : { text, look: { skin: wear } }
    }
    case 'kolor':
    case 'kolory':
    case 'color':
    case 'colour': {
      const { text, set } = colorCommand(shown, args.toLowerCase())

      return set === undefined ? { text } : { text, look: { color: set ?? undefined } }
    }
    case 'postac':
    case 'character': {
      const who = parseCharacter(args.toLowerCase())

      return who === undefined ? { text: 'Postać: /pet postac krab · /pet postac klaudia' } : { text: who === 'klaudia' ? '🎀 Klaudia przejmuje terminal.' : '🦀 Krab wraca.', look: { character: who } }
    }
    case 'poglaszcz':
    case 'glaskaj':
      return { text: isKlaudia ? '🎀 „N-nie głaszcz mnie po głowie!”' : '🦀🥰 Krab mruczy z zadowolenia.', isPetted: true }
    case 'osiagniecia':
      return { text: ['🏅 Osiągnięcia', ...ACHIEVEMENTS.map(a => `${shared.earned?.[a.id] !== undefined ? '✅' : '🔒'} ${a.emoji} ${a.name}: ${a.hint}`)].join('\n') }
    case 'agenci':
      return {
        text: [
          `🛸 ${tokensText('AntiGravity', own, today)}`,
          claudeTokens !== undefined ? `🦀 ${tokensText('Claude Code', claudeTokens, today)}` : 'Tokeny Claude Code: wpisz w nim /pet-agy wlacz',
        ].join('\n'),
      }
    case 'test': {
      const isOn = shown.test !== true

      return { text: isOn ? '🧪 Tryb testowy włączony: wszystkie skiny odblokowane. Wyłącz ponownie /pet-test.' : 'Tryb testowy wyłączony: skiny znów odblokowuje seria.', test: isOn }
    }
    case 'okno':
    case 'window':
      return { text: '', run: { kind: 'open', args } }
    case 'zamknij':
    case 'close':
      return { text: '', run: { kind: 'close', args } }
    case 'znajomi':
      return { text: '', run: { kind: 'friends', args } }
    case 'sync':
      return { text: '', run: { kind: 'sync', args } }
    case 'agy':
      return { text: '', run: { kind: 'agy', args } }
    default:
      return { text: `Nie znam „${verb}”. ${HELP}` }
  }
}

/**
 * The hook's answer, for the conversation; the turn ends there. An `errorMessage`, though it is no error:
 * of what a hook may add, agy's terminal (1.6.4) draws only this and `userMessage`, which would go to the model.
 */
export const agyAnswer = (text: string): string =>
  JSON.stringify({ injectSteps: [{ errorMessage: { userMessage: text.replace(/\n/g, '  \n') } }], terminationBehavior: 'terminate' })

/** The same said by the crab: a list stays in the conversation, so the status line keeps its height. */
export const crabSays = (text: string): string => (text.includes('\n') ? '👆 Odpowiedź jest w rozmowie' : text)

// ---- what agy says ----

export function agyDoing(status: AgyStatus): { activity: Activity; reaction: Reaction; text: string } {
  const isPlan = status.cycle_mode === 'plan'

  if (status.tool_confirmation_pending === true) {
    return { activity: 'idle', reaction: 'none', text: '✋ Czeka na Twoją zgodę' }
  }

  switch (status.agent_state) {
    case 'working':
      return isPlan ? { activity: 'planning', reaction: 'none', text: ACTIVITY_TEXT.planning } : { activity: 'thinking', reaction: 'none', text: ACTIVITY_TEXT.thinking }
    case 'tool_use':
      return { activity: 'coding', reaction: 'none', text: '💻 Używa narzędzia…' }
    case 'reviewing':
      return { activity: 'planning', reaction: 'none', text: '📋 Sprawdza…' }
    case 'error':
      return { activity: 'idle', reaction: 'oops', text: '💢 Coś nie wyszło' }
    default:
      return { activity: 'idle', reaction: 'none', text: '💤 Odpoczywa' }
  }
}

/** The share left of the tightest limit, 0-100. */
export function quotaLeft(status: AgyStatus): number | undefined {
  const left = Object.values(status.quota ?? {})
    .filter(q => q?.disabled !== true)
    .map(q => q?.remaining_fraction)
    .filter(isNumber)

  return left.length > 0 ? Math.round(Math.min(...left) * 100) : undefined
}

// ---- the picture ----

type Picture = { px: Int32Array; width: number; height: number }

const NONE = -1

const firstRow = ({ px, width }: Picture): number => {
  const at = px.findIndex(c => c !== NONE)

  return at < 0 ? 0 : Math.floor(at / width / 2) * 2
}

function cut({ px, width, height }: Picture, from: number, to = height): Picture {
  return { px: px.slice(from * width, to * width), width, height: to - from }
}

const KLAUDIA_COLUMNS = 40
/** Klaudia is drawn down to here, in her own units: the whole of her would fill the terminal. */
const KLAUDIA_CUT = 6.4

/** The character without the empty rows above; as tall whatever it is doing, so the prompt does not jump. */
export function agyPicture(data: PetData, today: string, activity: Activity, reaction: Reaction, frame: number): Picture {
  const skin = wornSkin(data)
  const feeling = mood(data, today)

  if (characterOf(data) === 'klaudia') {
    const at = klaudiaPlacement(skin, KLAUDIA_COLUMNS, 1)
    const { px, width, height } = klaudiaPixels(skin, feeling, activity, frame, reaction, KLAUDIA_COLUMNS, 1)

    return cut({ px, width, height }, 0, Math.ceil((at.oy + KLAUDIA_CUT * at.scale) / 2) * 2)
  }

  // Thinking has a bubble high above the crab: the text says it instead.
  // The top is the hat's or the eyes' highest frame; a taller whiteboard loses its edge.
  const crab = (doing: Activity, react: Reaction, at = frame): Picture => {
    const px = crabPixels(skin, feeling, doing, at, react)

    return { px, width: WIDTH, height: px.length / WIDTH }
  }
  const top = Math.min(...[0, 1].map(at => firstRow(crab('idle', 'none', at))), firstRow(crab('coding', 'none', 0)))

  return cut(crab(activity === 'thinking' ? 'idle' : activity, reaction), top)
}

const RESET = '\u001b[0m'
const color = (layer: 38 | 48, c: number) => `\u001b[${layer};2;${(c >> 16) & 255};${(c >> 8) & 255};${c & 255}m`

/** Two pixels to a character, as lines of terminal colors. */
export function toAnsi({ px, width, height }: Picture): string[] {
  const lines: string[] = []

  for (let y = 0; y < height; y += 2) {
    // The reset in front keeps the line's leading spaces from being trimmed.
    let line = RESET

    for (let x = 0; x < width; x += 1) {
      const top = px[y * width + x] ?? NONE
      const bottom = px[(y + 1) * width + x] ?? NONE

      if (top === NONE && bottom === NONE) {
        line += `${RESET} `
      } else if (top === NONE) {
        line += `${RESET}${color(38, bottom)}▄`
      } else {
        line += `${RESET}${color(38, top)}${bottom === NONE ? '' : color(48, bottom)}▀`
      }
    }

    lines.push(line + RESET)
  }

  return lines
}

/** How long the hearts stay after `/pet poglaszcz`. */
const LOVE_MS = 8000

/** An answer goes with the first redraw after this; until agy redraws, it stays. */
const SAY_MS = 30_000

/** Breaks lines at spaces to fit `width`. */
function wrap(text: string, width: number): string[] {
  return text.split('\n').flatMap(line => {
    const out: string[] = []
    let row = ''

    for (const word of line.split(' ')) {
      if (row !== '' && row.length + 1 + word.length > width) {
        out.push(row)
        row = word
      } else {
        row = row === '' ? word : `${row} ${word}`
      }
    }

    return row === '' ? out : [...out, row]
  })
}

/** When the crab was last petted, and what it says about the last command. */
export type Marks = { lovedAt: number; say: string; saidAt: number }

export function parseMarks(text: string): Marks {
  const raw = readJson(text)

  return {
    lovedAt: isNumber(raw.lovedAt) ? raw.lovedAt : 0,
    say: typeof raw.say === 'string' ? raw.say : '',
    saidAt: isNumber(raw.saidAt) ? raw.saidAt : 0,
  }
}

/** The whole status line: the character with the text beside it, or the text alone in a narrow terminal. */
export function agyLines(crab: AgyCrab, { lovedAt, say, saidAt }: Marks, status: AgyStatus, now: number): string[] {
  const today = dayKey(now)
  const data = crab.shown
  const { activity, reaction: seen, text } = agyDoing(status)
  const isSaying = say !== '' && now - saidAt < SAY_MS && activity === 'idle' && status.tool_confirmation_pending !== true
  // The answer to `/pet` ends its turn as an error for agy; to the crab it is none.
  const calm = isSaying ? 'none' : seen
  const reaction: Reaction = calm === 'none' && now - lovedAt < LOVE_MS ? 'love' : calm
  const { streak, freezes } = streakInfo(data, today)
  const used = status.context_window?.used_percentage
  const left = quotaLeft(status)
  const picture = agyPicture(data, today, activity, reaction, Math.floor(now / 350))
  const columns = isNumber(status.terminal_width) ? status.terminal_width : 80
  const words = [
    ...(isSaying ? wrap(say, Math.max(26, columns - picture.width - 4)) : [text]),
    `🔥 Seria: ${streak} ${streak === 1 ? 'dzień' : 'dni'}${freezes > 0 ? ` · ❄️ ${freezes}` : ''}`,
    ...(crab.kind !== undefined ? [`🎯 Dziś: ${goalText(crab, today)}`] : []),
    ...(isNumber(used) ? [`Kontekst: ${Math.round(used)}%`] : []),
    ...(left !== undefined ? [`Limit agy: zostało ${left}%`] : []),
  ]

  if (columns < picture.width + 30) {
    return isSaying ? wrap(say, Math.max(20, columns - 2)) : [words.slice(0, 2).join(' · ')]
  }

  const rows = toAnsi(picture)
  const from = Math.max(0, Math.floor((rows.length - words.length) / 2))

  return rows.map((row, i) => (words[i - from] === undefined ? row : `${row}  ${words[i - from]}`))
}
