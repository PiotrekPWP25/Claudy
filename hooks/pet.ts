import type { Activity, Board, BoardRow, PetData, TokenDay } from '../types'

/** Share of the 5-hour limit (in %) that makes a day count toward the streak. */
export const LIMIT_GOAL = 80

export const EMPTY: PetData = { limits: {}, skin: 'classic', best: 0 }

export type Skin = {
  id: string
  name: string
  unlockAt: number
  body: string
  shade: string
  extra: 'none' | 'glow' | 'rotors' | 'propeller' | 'wizard'
}

export const SKINS: readonly Skin[] = [
  { id: 'classic', name: 'Zielony', unlockAt: 0, body: '#22c55e', shade: '#15803d', extra: 'none' },
  { id: 'neon', name: 'Neon', unlockAt: 3, body: '#39ff6a', shade: '#00c13a', extra: 'glow' },
  { id: 'propeller', name: 'Czapka śmigło', unlockAt: 5, body: '#22c55e', shade: '#15803d', extra: 'propeller' },
  { id: 'drone', name: 'Dron SwarmHub', unlockAt: 7, body: '#22c55e', shade: '#166534', extra: 'rotors' },
  { id: 'wizard', name: 'Mag', unlockAt: 14, body: '#22c55e', shade: '#15803d', extra: 'wizard' },
]

/** A skin with its own hat: the painter's beret stays off it. */
export const hasHat = (skin: Skin): boolean => skin.extra === 'propeller' || skin.extra === 'wizard'

export type Mood = 'happy' | 'hungry' | 'sad'

// ---- days ---------------------------------------------------------------

/** The calendar day of `ms` in Poland, as YYYY-MM-DD. */
export function dayKey(ms: number): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Warsaw',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(ms))
  } catch {
    return new Date(ms).toISOString().slice(0, 10)
  }
}

/** The key `n` days before `key` (date math on the key alone, in UTC). */
export function shiftDay(key: string, n: number): string {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) - n)).toISOString().slice(0, 10)
}

export const isDone = (data: PetData, key: string): boolean => (data.limits[key] ?? 0) >= LIMIT_GOAL

/** Days in a row with the 5-hour limit used, ending today, or yesterday while today is still open. */
export function streak(data: PetData, today: string): number {
  let key = isDone(data, today) ? today : shiftDay(today, 1)
  let count = 0

  while (isDone(data, key)) {
    count += 1
    key = shiftDay(key, 1)
  }

  return count
}

export function mood(data: PetData, today: string): Mood {
  if (isDone(data, today)) {
    return 'happy'
  }

  return streak(data, today) > 0 ? 'hungry' : 'sad'
}

/** A reading of the 5-hour window today; keeps the day's highest, and only the last 400 days. */
export function recordLimit(data: PetData, today: string, percent: number): PetData {
  const value = Math.max(data.limits[today] ?? 0, Math.min(100, Math.max(0, percent)))

  if (value === (data.limits[today] ?? 0) && today in data.limits) {
    return data
  }

  const limits = Object.fromEntries(
    Object.entries({ ...data.limits, [today]: value })
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .slice(-400),
  )
  const next = { ...data, limits }

  return { ...next, best: Math.max(data.best, streak(next, today)) }
}

/** Skins open to the longest streak reached, or all of them in test mode. */
export const isUnlocked = (data: PetData, skin: Skin): boolean => data.test === true || data.best >= skin.unlockAt

export function nextSkin(data: PetData): Skin | undefined {
  return SKINS.find(skin => !isUnlocked(data, skin))
}

/** What the store held, made safe to read. The old turn counts (`days`) are dropped. */
export function clean(value: unknown): PetData {
  if (typeof value !== 'object' || value === null) {
    return EMPTY
  }

  const raw = value as Partial<PetData>
  const limits: Record<string, number> = {}

  for (const [key, percent] of Object.entries(raw.limits ?? {})) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(key) && typeof percent === 'number') {
      limits[key] = percent
    }
  }

  const skin = SKINS.some(s => s.id === raw.skin) ? (raw.skin as string) : 'classic'

  const test = raw.test === true
  // A skin worn in test mode falls back to one the record has unlocked once test mode is off.
  const worn = SKINS.find(s => s.id === skin)!
  const best = typeof raw.best === 'number' ? raw.best : 0
  const wearable = test || best >= worn.unlockAt ? skin : 'classic'

  const tokens: Record<string, TokenDay> = {}

  for (const [key, day] of Object.entries(raw.tokens ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)).slice(-TOKEN_DAYS)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(key) && typeof day === 'object' && day !== null) {
      tokens[key] = { used: count(day.used), cache: count(day.cache) }
    }
  }

  const base: PetData = test ? { limits, skin: wearable, best, test } : { limits, skin: wearable, best }

  return Object.keys(tokens).length > 0 ? { ...base, tokens } : base
}

// ---- tokens -------------------------------------------------------------

/** How many days of token counts are kept. */
const TOKEN_DAYS = 30

const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0)

/** The four token counts a turn reports, as the API spells them. */
export type TokenUsage = {
  input_tokens: number
  output_tokens: number
  cache_read_input_tokens: number
  cache_creation_input_tokens: number
}

/** Adds one turn's tokens to today: input + output count as burned, the cache goes aside. */
export function addTokens(data: PetData, today: string, usage: TokenUsage): PetData {
  const used = count(usage.input_tokens) + count(usage.output_tokens)
  const cache = count(usage.cache_read_input_tokens) + count(usage.cache_creation_input_tokens)

  if (used === 0 && cache === 0) {
    return data
  }

  const before = data.tokens?.[today] ?? { used: 0, cache: 0 }
  const tokens = Object.fromEntries(
    Object.entries({ ...data.tokens, [today]: { used: before.used + used, cache: before.cache + cache } })
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .slice(-TOKEN_DAYS),
  )

  return { ...data, tokens }
}

/** The tokens burned on `key`. */
export const dayTokens = (data: PetData, key: string): number => data.tokens?.[key]?.used ?? 0

/** The tokens burned over the 7 days ending `today`. */
export function weekTokens(data: PetData, today: string): number {
  let sum = 0

  for (let i = 0; i < 7; i += 1) {
    sum += dayTokens(data, shiftDay(today, i))
  }

  return sum
}

/** The 7 days ending `today` with their burned tokens, as sent to the leaderboard. */
export function recentTokens(data: PetData, today: string): Record<string, number> {
  const days: Record<string, number> = {}

  for (let i = 0; i < 7; i += 1) {
    const key = shiftDay(today, i)
    days[key] = dayTokens(data, key)
  }

  return days
}

/** A token count in Polish short form: 820, 35 tys., 1,2 mln, 3,4 mld. */
export function formatTokens(n: number): string {
  const one = (x: number) => (Math.round(x * 10) / 10).toString().replace('.', ',')

  if (n >= 1e9) {
    return `${one(n / 1e9)} mld`
  }

  if (n >= 1e6) {
    return `${one(n / 1e6)} mln`
  }

  if (n >= 1e4) {
    return `${Math.round(n / 1e3)} tys.`
  }

  return String(Math.round(n))
}

// ---- friends ------------------------------------------------------------

/** What `/pet-znajomi <args>` asks for. */
export type FriendsCommand =
  | { kind: 'join'; url: string; group: string; nick: string; token?: string }
  | { kind: 'invite' }
  | { kind: 'leave' }
  | { kind: 'refresh' }
  | { kind: 'status' }
  | { kind: 'error'; text: string }

const NICK_MAX = 20
const GROUP_MAX = 40

/** The invite of a group: `<server>#<group>`, or `<server>#<group>#<token>` for a server with a token. */
export const inviteOf = (f: { url: string; group: string; token?: string }): string =>
  `${f.url}#${f.group}${f.token !== undefined ? `#${f.token}` : ''}`

/** https anywhere; plain http only to this computer. */
const SERVER_URL = /^(https:\/\/[^\s#]+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/[^\s#]*)?)$/

/** Reads `/pet-znajomi` arguments: `dolacz <server>#<grupa>[#token] <nick>`, `zaproszenie`, `wyjdz`, `odswiez`. */
export function parseFriends(args: string): FriendsCommand {
  const [verb = '', ...rest] = args.trim().split(/\s+/)
  const word = verb.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace('ł', 'l')

  if (word === '') {
    return { kind: 'status' }
  }

  if (word === 'zaproszenie' || word === 'invite') {
    return { kind: 'invite' }
  }

  if (word === 'wyjdz' || word === 'leave') {
    return { kind: 'leave' }
  }

  if (word === 'odswiez' || word === 'refresh') {
    return { kind: 'refresh' }
  }

  if (word !== 'dolacz' && word !== 'join') {
    return { kind: 'error', text: `Nie znam „${verb}”. Użyj: dolacz, zaproszenie, odswiez, wyjdz.` }
  }

  const [invite = '', ...nickWords] = rest
  const [rawUrl = '', group = '', token, ...extra] = invite.split('#')
  const url = rawUrl.replace(/\/+$/, '')
  const nick = nickWords.join(' ').trim()

  if (!SERVER_URL.test(url) || group === '' || token === '' || extra.length > 0) {
    return { kind: 'error', text: 'Zaproszenie ma postać https://serwer#kod-grupy (albo …#kod-grupy#token)' }
  }

  if (group.length > GROUP_MAX) {
    return { kind: 'error', text: `Kod grupy może mieć najwyżej ${GROUP_MAX} znaków.` }
  }

  if (nick === '' || nick.length > NICK_MAX) {
    return { kind: 'error', text: `Podaj nick (1–${NICK_MAX} znaków) po zaproszeniu.` }
  }

  return token === undefined ? { kind: 'join', url, group, nick } : { kind: 'join', url, group, nick, token }
}

/** A leaderboard row as the server sent it, made safe to draw; undefined when unusable. */
export function cleanRow(value: unknown): BoardRow | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined
  }

  const raw = value as Record<string, unknown>

  if (typeof raw.id !== 'string' || typeof raw.nick !== 'string') {
    return undefined
  }

  return { id: raw.id, nick: raw.nick.slice(0, NICK_MAX), tokens: count(raw.tokens), streak: count(raw.streak), best: count(raw.best) }
}

/** The server's `{ today, week }` answer as two leaderboards, most tokens first. */
export function parseBoard(text: string, at: number): NonNullable<Board> {
  const json = JSON.parse(text) as { today?: unknown; week?: unknown; error?: unknown }

  if (typeof json.error === 'string') {
    return { today: [], week: [], at, error: json.error }
  }

  const rows = (list: unknown) =>
    (Array.isArray(list) ? list : [])
      .map(cleanRow)
      .filter((row): row is BoardRow => row !== undefined)
      .sort((a, b) => b.tokens - a.tokens)

  return { today: rows(json.today), week: rows(json.week), at }
}

/** A random id for this computer on the leaderboard: 16 hex digits. */
export const newId = (): string =>
  Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join('')

// ---- activity -----------------------------------------------------------

/** Tools that make pictures, slides or mockups (built-in, Picsart, Figma, Canva, widgets, artifacts). */
const PAINT_TOOL =
  /(^Artifact$|image|picsart_generate|illustration|vector|paint|draw|shader|remove[-_]bg|change[-_]bg|enhance|canva|figma|figjam|diagram|show_widget|(generate|create|edit|copy|resize|merge|autofill)[-_]design|brand[-_]template|slides?|deck|presentation|mockup|scene_|comic_)/i
/** Skills that make slides, mockups or graphics. */
const PAINT_SKILL = /(pptx|prezka|slides?|deck|presentation|mockup|design|grafik|canva|figma|ui-ux|anti-ai-slop|component-reference)/i
const CODE_TOOL = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Bash', 'PowerShell'])
/** Entering or leaving plan mode; the rest of plan mode draws the whiteboard through `base`. */
const PLAN_TOOL = /^(Enter|Exit)PlanMode$/
/** Pictures, decks and design files, or a file named like a mockup or a deck. */
const PICTURE_FILE = /(\.(png|jpe?g|gif|webp|svg|pptx|potx|key|odp|fig|sketch)$|(mockup|wireframe|slides?|deck|prezentacj|prezka|presentation)[^/\\]*$)/i

/** The pose between tools: the whiteboard in plan mode, thinking in every other mode. */
export const baseFor = (permissionMode: string | undefined): Activity => (permissionMode === 'plan' ? 'planning' : 'thinking')

/**
 * What the crab does while `tool` runs. `hint` is the file a Write or Edit touches,
 * or the skill a Skill call loads; `base` is the pose for tools that only read.
 */
export function activityFor(tool: string, hint?: string, base: Activity = 'thinking'): Activity {
  if (PLAN_TOOL.test(tool)) {
    return 'planning'
  }

  if (PAINT_TOOL.test(tool)) {
    return 'painting'
  }

  if (hint !== undefined && (tool === 'Skill' ? PAINT_SKILL.test(hint) : PICTURE_FILE.test(hint))) {
    return 'painting'
  }

  return CODE_TOOL.has(tool) ? 'coding' : base
}

export const ACTIVITY_TEXT: Record<Activity, string> = {
  idle: '',
  thinking: '🤔 Myśli…',
  coding: '💻 Pisze kod…',
  painting: '🎨 Maluje…',
  planning: '📋 Planuje…',
}

// ---- drawing ------------------------------------------------------------

function crabParts(skin: Skin, mood: Mood, isLocked: boolean, activity: Activity): string {
  const body = isLocked ? '#1f2a1f' : skin.body
  const shade = isLocked ? '#161d16' : skin.shade
  const eye = isLocked ? '#161d16' : '#ffffff'
  // Sad claws hang low; the others are raised. At work they reach forward.
  const atWork = activity === 'coding' || activity === 'painting' || activity === 'planning'
  const clawY = atWork ? 2 : mood === 'sad' ? 3 : 1
  const pupilY = activity === 'thinking' || activity === 'planning' ? 3 : mood === 'hungry' ? 5 : 4
  // Looking at the laptop, the easel or the whiteboard, on the right.
  const pupilX = atWork ? 0.4 : 0
  const rotors =
    skin.extra === 'rotors' && !isLocked
      ? `<g class="rotor"><rect x="-1" y="-1" width="4" height="0.6" fill="#d4dcd4"/></g>
         <g class="rotor"><rect x="9" y="-1" width="4" height="0.6" fill="#d4dcd4"/></g>
         <rect x="0.5" y="-0.6" width="1" height="1.6" fill="#9aa59a"/><rect x="10.5" y="-0.6" width="1" height="1.6" fill="#9aa59a"/>`
      : ''

  return `${rotors}
  <g class="claw-l"><rect x="0" y="${clawY}" width="2" height="2" fill="${body}"/><rect x="1" y="${clawY + 2}" width="1" height="${4 - clawY - 1}" fill="${shade}"/></g>
  <g class="claw-r"><rect x="10" y="${clawY}" width="2" height="2" fill="${body}"/><rect x="10" y="${clawY + 2}" width="1" height="${4 - clawY - 1}" fill="${shade}"/></g>
  <rect x="2" y="3" width="8" height="4" fill="${body}"/>
  <rect x="4" y="2" width="1" height="1" fill="${body}"/><rect x="7" y="2" width="1" height="1" fill="${body}"/>
  <rect x="${4 + pupilX}" y="${pupilY}" width="1" height="1" fill="${eye}"/><rect x="${7 + pupilX}" y="${pupilY}" width="1" height="1" fill="${eye}"/>
  <rect x="3" y="6" width="6" height="1" fill="${shade}"/>
  <g class="legs-a"><rect x="2" y="7" width="1" height="2" fill="${shade}"/><rect x="6" y="7" width="1" height="2" fill="${shade}"/></g>
  <g class="legs-b"><rect x="4" y="7" width="1" height="2" fill="${shade}"/><rect x="9" y="7" width="1" height="2" fill="${shade}"/></g>`
}

/** The skin's hat (and the wizard's beard), drawn on the crab; a locked skin draws it dark. */
function hatParts(skin: Skin, isLocked: boolean): string {
  const c = (color: string, dark = '#161d16') => (isLocked ? dark : color)

  if (skin.extra === 'propeller') {
    // Red, yellow, blue and green panels, a green peak to the right, a spinning propeller on top.
    // The green panel and peak are darker than the crab, so they stand apart from its body.
    const panels = [c('#ef4444'), c('#facc15'), c('#3b82f6'), c('#166534', '#1b241b')]
    const row = (y: number, h: number, x0: number, w: number) =>
      panels.map((fill, i) => `<rect x="${x0 + i * w}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`).join('')

    return `<g class="hat">
    ${row(-1, 1, 4.2, 0.9)}${row(0, 1.2, 3.2, 1.4)}${row(1.2, 1.4, 2.4, 1.8)}
    <rect x="8.6" y="2.3" width="3.6" height="0.7" fill="${c('#14532d')}"/>
    <rect x="5.85" y="-2.6" width="0.3" height="1.7" fill="${c('#94a3b8')}"/>
    <rect x="5.55" y="-1.5" width="0.9" height="0.6" fill="${c('#facc15')}"/>
    <g class="prop"><rect x="3.4" y="-3.1" width="2.6" height="0.55" fill="${c('#ef4444')}"/><rect x="6" y="-3.1" width="2.6" height="0.55" fill="${c('#3b82f6')}"/></g>
  </g>`
  }

  if (skin.extra === 'wizard') {
    // A tall purple hat with a gold band and stars, and a long white beard.
    return `<g class="beard">
    <path d="M3 5.4 H9 L8.3 7.6 L6 9.6 L3.7 7.6 Z" fill="${c('#f8fafc', '#1b241b')}" shape-rendering="geometricPrecision"/>
    <path d="M4.6 6.4 L6 8.6 L7.4 6.4" fill="none" stroke="${c('#cbd5e1', '#161d16')}" stroke-width="0.3" shape-rendering="geometricPrecision"/>
  </g>
  <g class="hat">
    <path d="M6.6 -5.6 Q6.2 -3.4 9.3 2.2 H2.7 Q5 -1.6 6.6 -5.6 Z" fill="${c('#7c3aed')}" shape-rendering="geometricPrecision"/>
    <rect x="1.4" y="2" width="9.2" height="0.8" fill="${c('#5b21b6')}"/>
    <rect x="3.4" y="1.1" width="5.4" height="0.6" fill="${c('#facc15')}"/>
    <rect class="star" x="5.6" y="-1.6" width="0.6" height="0.6" fill="${c('#fde047')}"/>
    <rect class="star s-b" x="6.6" y="-0.2" width="0.5" height="0.5" fill="${c('#fde047')}"/>
    <rect class="star s-c" x="4.6" y="0.2" width="0.4" height="0.4" fill="${c('#fde047')}"/>
  </g>`
  }

  return ''
}

/** Glasses on the eyes; they move with the crab. */
const GLASSES = `
  <g class="glasses">
    <rect x="3.3" y="2.3" width="2.4" height="2.4" rx="0.4" fill="#ffffff" fill-opacity="0.15" stroke="#1e293b" stroke-width="0.45"/>
    <rect x="6.3" y="2.3" width="2.4" height="2.4" rx="0.4" fill="#ffffff" fill-opacity="0.15" stroke="#1e293b" stroke-width="0.45"/>
    <rect x="5.7" y="3.2" width="0.6" height="0.4" fill="#1e293b"/>
  </g>`

/** A thought bubble with dots that light up in turn. */
const BUBBLE = `
  <circle cx="11.6" cy="0.6" r="0.45" fill="#e2e8f0"/>
  <circle cx="12.8" cy="-0.9" r="0.7" fill="#e2e8f0"/>
  <g class="bubble">
    <ellipse cx="16" cy="-3.6" rx="3.6" ry="2.2" fill="#e2e8f0"/>
    <circle class="dot d1" cx="14.6" cy="-3.6" r="0.5" fill="#334155"/>
    <circle class="dot d2" cx="16" cy="-3.6" r="0.5" fill="#334155"/>
    <circle class="dot d3" cx="17.4" cy="-3.6" r="0.5" fill="#334155"/>
  </g>`

/** A laptop on the right with lines of code typing themselves out. */
const LAPTOP = `
  <g class="laptop">
    <rect x="12.2" y="1.6" width="6.4" height="4.6" rx="0.4" fill="#475569"/>
    <rect x="12.7" y="2.1" width="5.4" height="3.6" fill="#0f172a"/>
    <rect class="code c1" x="13.1" y="2.6" width="3.2" height="0.45" fill="#22c55e"/>
    <rect class="code c2" x="13.6" y="3.4" width="3.8" height="0.45" fill="#38bdf8"/>
    <rect class="code c3" x="13.6" y="4.2" width="2.4" height="0.45" fill="#f472b6"/>
    <rect class="code c4" x="13.1" y="5.0" width="3.0" height="0.45" fill="#22c55e"/>
    <rect x="11.6" y="6.2" width="7.6" height="0.8" rx="0.3" fill="#94a3b8"/>
  </g>`

/** A painter's beret on the head. */
const BERET = `
  <g class="beret">
    <ellipse cx="6" cy="1.7" rx="3.2" ry="0.9" fill="#dc2626"/>
    <rect x="5.8" y="0.4" width="0.4" height="0.7" fill="#dc2626"/>
  </g>`

/** An easel on the right and a brush painting strokes onto it. */
const EASEL = `
  <g class="easel">
    <rect x="13.4" y="5.5" width="0.5" height="3.6" fill="#92400e" transform="rotate(10 13.6 5.5)"/>
    <rect x="18.1" y="5.5" width="0.5" height="3.6" fill="#92400e" transform="rotate(-10 18.3 5.5)"/>
    <rect x="12.6" y="-1.2" width="6.8" height="6.4" fill="#f8fafc" stroke="#92400e" stroke-width="0.4"/>
    <path class="stroke s1" d="M13.6 3.8 Q15 1 16.4 3 T19 0.6" fill="none" stroke="#f59e0b" stroke-width="0.7" stroke-linecap="round" pathLength="10"/>
    <path class="stroke s2" d="M13.8 0.4 Q15.6 -0.6 17 1.2" fill="none" stroke="#3b82f6" stroke-width="0.7" stroke-linecap="round" pathLength="10"/>
    <circle class="stroke s3" cx="17.6" cy="3.2" r="0.9" fill="none" stroke="#22c55e" stroke-width="0.7" pathLength="10"/>
  </g>
  <g class="brush">
    <rect x="11" y="1.4" width="2.6" height="0.4" fill="#a16207" transform="rotate(-25 11 1.6)"/>
    <rect x="13.2" y="0.2" width="0.8" height="0.6" fill="#f59e0b" transform="rotate(-25 13.2 0.5)"/>
  </g>`

/** A whiteboard with a checklist the marker writes line by line, ticking each box. */
const WHITEBOARD = `
  <g class="board">
    <rect x="13.3" y="4.6" width="0.45" height="4.5" fill="#64748b"/>
    <rect x="18.7" y="4.6" width="0.45" height="4.5" fill="#64748b"/>
    <rect x="12.4" y="-4.2" width="7.6" height="9" rx="0.3" fill="#f8fafc" stroke="#94a3b8" stroke-width="0.4"/>
    <rect x="12.6" y="4.8" width="7.2" height="0.4" fill="#94a3b8"/>
    <g fill="none" stroke-width="0.35" stroke-linecap="round" stroke-linejoin="round">
      <rect x="13.2" y="-3.3" width="1" height="1" stroke="#334155"/>
      <path class="ink i1" d="M14.8 -2.8 H18.8" stroke="#1d4ed8" pathLength="10"/>
      <path class="ink t1" d="M13.35 -2.85 L13.7 -2.45 L14.4 -3.5" stroke="#16a34a" pathLength="10"/>
      <rect x="13.2" y="-1.1" width="1" height="1" stroke="#334155"/>
      <path class="ink i2" d="M14.8 -0.6 H18" stroke="#1d4ed8" pathLength="10"/>
      <path class="ink t2" d="M13.35 -0.65 L13.7 -0.25 L14.4 -1.3" stroke="#16a34a" pathLength="10"/>
      <rect x="13.2" y="1.1" width="1" height="1" stroke="#334155"/>
      <path class="ink i3" d="M14.8 1.6 H18.4" stroke="#1d4ed8" pathLength="10"/>
      <path class="ink i4" d="M13.3 3.6 Q15 2.9 16.4 3.6 T19.2 3.4" stroke="#dc2626" pathLength="10"/>
    </g>
  </g>
  <g class="marker">
    <rect x="11.2" y="0.6" width="2.6" height="0.55" rx="0.2" fill="#1d4ed8" transform="rotate(-35 11.2 0.9)"/>
    <rect x="13.3" y="-0.95" width="0.6" height="0.45" fill="#0f172a" transform="rotate(-35 13.3 -0.7)"/>
  </g>`

/** Props the crab wears (drawn inside it) and props beside it. */
const WORN: Record<Activity, string> = { idle: '', thinking: GLASSES, coding: '', painting: BERET, planning: '' }
const STAGE: Record<Activity, string> = { idle: '', thinking: BUBBLE, coding: LAPTOP, painting: EASEL, planning: WHITEBOARD }

const MOTION: Record<Mood, string> = {
  happy: `
  .claw-l { animation: wave-l 1.2s ease-in-out infinite; }
  .claw-r { animation: wave-r 1.2s ease-in-out infinite; }
  .legs-a { animation: step 0.6s steps(1) infinite; }
  .legs-b { animation: step 0.6s steps(1) infinite 0.3s; }
  .crab { animation: hop 1.2s ease-in-out infinite; }`,
  hungry: `
  .crab { animation: bob 2.4s ease-in-out infinite; }`,
  sad: '',
}

const ACTIVITY_MOTION: Record<Exclude<Activity, 'idle'>, string> = {
  thinking: `
  .crab { animation: ponder 3s ease-in-out infinite; transform-box: fill-box; transform-origin: 50% 100%; }
  .claw-r { transform: rotate(-30deg); }
  .bubble { animation: float 3s ease-in-out infinite; }
  .dot { opacity: 0.25; animation: blink 1.5s ease-in-out infinite; }
  .d2 { animation-delay: 0.3s; } .d3 { animation-delay: 0.6s; }`,
  coding: `
  .claw-l { animation: tap 0.3s steps(1) infinite; }
  .claw-r { animation: tap 0.3s steps(1) infinite 0.15s; }
  .code { transform-box: fill-box; transform-origin: 0 50%; animation: type 2.4s steps(6) infinite; }
  .c2 { animation-delay: 0.6s; } .c3 { animation-delay: 1.2s; } .c4 { animation-delay: 1.8s; }`,
  painting: `
  .brush, .claw-r { transform-box: view-box; transform-origin: 11px 3px; animation: dab 0.9s ease-in-out infinite; }
  .stroke { stroke-dasharray: 10; stroke-dashoffset: 10; animation: draw 3.6s ease-in-out infinite; }
  .s2 { animation-delay: 1.2s; } .s3 { animation-delay: 2.4s; }
  .beret { transform-box: fill-box; transform-origin: 50% 100%; animation: tilt 1.8s ease-in-out infinite; }`,
  planning: `
  .marker, .claw-r { transform-box: view-box; transform-origin: 11px 3px; animation: scribble 0.5s ease-in-out infinite; }
  .ink { stroke-dasharray: 10; stroke-dashoffset: 10; animation: write 6s linear infinite; }
  .t1 { animation-delay: 0.9s; } .i2 { animation-delay: 1.6s; } .t2 { animation-delay: 2.5s; }
  .i3 { animation-delay: 3.2s; } .i4 { animation-delay: 4s; }
  .crab { animation: bob 2s ease-in-out infinite; }`,
}

/**
 * The pet, `size` pixels wide. A locked skin draws as a dark shape, still.
 * With an `activity` the picture widens to hold its props (bubble, laptop, easel).
 */
export function petSvg(skin: Skin, mood: Mood, size: number, isLocked = false, activity?: Activity): string {
  const glow =
    skin.extra === 'glow' && !isLocked
      ? `<defs><filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="0" stdDeviation="0.5" flood-color="${skin.body}"/></filter></defs>`
      : ''
  const doing = isLocked ? 'idle' : (activity ?? 'idle')
  // The stage view keeps one size for every activity, so the crab does not jump.
  // A wardrobe picture of a hat skin grows upward to fit the hat.
  const [vx, vy, vw, vh] =
    activity !== undefined ? [-2, -6.5, 23, 16] : skin.extra === 'wizard' ? [-1, -6, 14, 16] : skin.extra === 'propeller' ? [-1, -3.5, 14, 13.5] : [-1, -2, 14, 12]
  const worn = doing === 'painting' && hasHat(skin) ? '' : WORN[doing]
  const hatMotion = isLocked
    ? ''
    : `.prop { transform-box: fill-box; transform-origin: 50% 50%; animation: spin 0.3s linear infinite; }
  .star { animation: twinkle 1.6s ease-in-out infinite; } .s-b { animation-delay: 0.5s; } .s-c { animation-delay: 1s; }
  .beard { transform-box: fill-box; transform-origin: 50% 0%; animation: sway 2.4s ease-in-out infinite; }`
  const height = Math.round((size * vh) / vw)
  const motion = isLocked ? '' : doing === 'idle' ? MOTION[mood] : ACTIVITY_MOTION[doing]

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${size}" height="${height}" shape-rendering="crispEdges">
${glow}
<style>
  .claw-l, .claw-r, .rotor { transform-box: fill-box; transform-origin: 50% 100%; }
  .rotor { transform-origin: 50% 50%; animation: spin 0.25s linear infinite; }
  ellipse, circle, path, .glasses rect { shape-rendering: geometricPrecision; }
  @keyframes spin { 0% { transform: scaleX(1); } 50% { transform: scaleX(0.2); } 100% { transform: scaleX(1); } }
  @keyframes wave-l { 0%, 100% { transform: rotate(0deg); } 50% { transform: rotate(-20deg); } }
  @keyframes wave-r { 0%, 100% { transform: rotate(0deg); } 50% { transform: rotate(20deg); } }
  @keyframes step { 0% { transform: translateY(0); } 50% { transform: translateY(-0.5px); } }
  @keyframes hop { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-0.8px); } }
  @keyframes bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(0.4px); } }
  @keyframes ponder { 0%, 100% { transform: rotate(0deg); } 30% { transform: rotate(-4deg); } 70% { transform: rotate(3deg); } }
  @keyframes float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-0.5px); } }
  @keyframes blink { 0%, 100% { opacity: 0.25; } 40% { opacity: 1; } }
  @keyframes tap { 0% { transform: translateY(0); } 50% { transform: translateY(0.6px); } }
  @keyframes type { 0% { transform: scaleX(0); } 70%, 100% { transform: scaleX(1); } }
  @keyframes dab { 0%, 100% { transform: rotate(0deg); } 50% { transform: rotate(-14deg); } }
  @keyframes draw { 0% { stroke-dashoffset: 10; } 40%, 85% { stroke-dashoffset: 0; } 100% { stroke-dashoffset: 10; } }
  @keyframes scribble { 0%, 100% { transform: rotate(0deg) translate(0, 0); } 50% { transform: rotate(-8deg) translate(0.3px, -0.2px); } }
  @keyframes write { 0% { stroke-dashoffset: 10; } 12%, 90% { stroke-dashoffset: 0; } 100% { stroke-dashoffset: 10; } }
  @keyframes tilt { 0%, 100% { transform: rotate(-6deg); } 50% { transform: rotate(6deg); } }
  @keyframes twinkle { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }
  @keyframes sway { 0%, 100% { transform: rotate(-3deg); } 50% { transform: rotate(3deg); } }
  ${hatMotion}
  ${motion}
</style>
<g class="crab"${glow ? ' filter="url(#glow)"' : ''}>${crabParts(skin, mood, isLocked, doing)}${hatParts(skin, isLocked)}${worn}</g>
${STAGE[doing]}
</svg>`
}

/** The last 30 days as two rows of squares; today has a white edge. */
export function calendarSvg(data: PetData, today: string): string {
  const cells: string[] = []

  for (let i = 0; i < 30; i += 1) {
    const key = shiftDay(today, 29 - i)
    const percent = data.limits[key] ?? 0
    const fill = percent >= LIMIT_GOAL ? '#22c55e' : percent >= 40 ? '#15803d' : percent > 0 ? '#14532d' : '#1a1f1a'
    const x = (i % 15) * 18
    const y = Math.floor(i / 15) * 18
    const edge = key === today ? ' stroke="#ffffff" stroke-width="1.5"' : ''
    cells.push(`<rect x="${x + 1}" y="${y + 1}" width="14" height="14" rx="2" fill="${fill}"${edge}/>`)
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 270 36" width="270" height="36">${cells.join('')}</svg>`
}

/** A thin green bar, `value` of `max`, with an optional goal mark. */
export function barSvg(value: number, max: number, goal?: number): string {
  const width = max > 0 ? Math.round((Math.min(value, max) / max) * 270) : 0
  const mark = goal !== undefined && max > 0 ? `<rect x="${Math.round((goal / max) * 270) - 1}" y="0" width="2" height="8" fill="#ffffff" fill-opacity="0.7"/>` : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 270 8" width="270" height="8"><rect width="270" height="8" rx="4" fill="#1a1f1a"/><rect width="${width}" height="8" rx="4" fill="#22c55e"/>${mark}</svg>`
}
