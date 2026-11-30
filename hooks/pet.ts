import type { PetData } from '../types'

/** Finished turns that make a day count toward the streak. */
export const TURNS_PER_DAY = 3

export const EMPTY: PetData = { days: {}, skin: 'classic', best: 0 }

export type Skin = { id: string; name: string; unlockAt: number; body: string; shade: string; extra: 'none' | 'glow' | 'rotors' }

export const SKINS: readonly Skin[] = [
  { id: 'classic', name: 'Zielony', unlockAt: 0, body: '#22c55e', shade: '#15803d', extra: 'none' },
  { id: 'neon', name: 'Neon', unlockAt: 3, body: '#39ff6a', shade: '#00c13a', extra: 'glow' },
  { id: 'drone', name: 'Dron SwarmHub', unlockAt: 7, body: '#22c55e', shade: '#166534', extra: 'rotors' },
]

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

export const isDone = (data: PetData, key: string): boolean => (data.days[key] ?? 0) >= TURNS_PER_DAY

/** Days in a row that count, ending today, or yesterday while today is still open. */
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

/** One more finished turn today; keeps only the last 400 days. */
export function addTurn(data: PetData, today: string): PetData {
  const days = { ...data.days, [today]: (data.days[today] ?? 0) + 1 }
  const kept = Object.fromEntries(
    Object.entries(days)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .slice(-400),
  )
  const next = { ...data, days: kept }

  return { ...next, best: Math.max(data.best, streak(next, today)) }
}

/** Skins open to the longest streak reached. */
export const isUnlocked = (data: PetData, skin: Skin): boolean => data.best >= skin.unlockAt

export function nextSkin(data: PetData): Skin | undefined {
  return SKINS.find(skin => !isUnlocked(data, skin))
}

/** What the store held, made safe to read. */
export function clean(value: unknown): PetData {
  if (typeof value !== 'object' || value === null) {
    return EMPTY
  }

  const raw = value as Partial<PetData>
  const days: Record<string, number> = {}

  for (const [key, count] of Object.entries(raw.days ?? {})) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(key) && typeof count === 'number') {
      days[key] = count
    }
  }

  const skin = SKINS.some(s => s.id === raw.skin) ? (raw.skin as string) : 'classic'

  return { days, skin, best: typeof raw.best === 'number' ? raw.best : 0 }
}

// ---- drawing ------------------------------------------------------------

function crabParts(skin: Skin, mood: Mood, isLocked: boolean): string {
  const body = isLocked ? '#1f2a1f' : skin.body
  const shade = isLocked ? '#161d16' : skin.shade
  const eye = isLocked ? '#161d16' : '#ffffff'
  // Sad claws hang low; the others are raised.
  const clawY = mood === 'sad' ? 3 : 1
  const pupilY = mood === 'hungry' ? 5 : 4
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
  <rect x="4" y="${pupilY}" width="1" height="1" fill="${eye}"/><rect x="7" y="${pupilY}" width="1" height="1" fill="${eye}"/>
  <rect x="3" y="6" width="6" height="1" fill="${shade}"/>
  <g class="legs-a"><rect x="2" y="7" width="1" height="2" fill="${shade}"/><rect x="6" y="7" width="1" height="2" fill="${shade}"/></g>
  <g class="legs-b"><rect x="4" y="7" width="1" height="2" fill="${shade}"/><rect x="9" y="7" width="1" height="2" fill="${shade}"/></g>`
}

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

/** The pet, `size` pixels wide. A locked skin draws as a dark shape, still. */
export function petSvg(skin: Skin, mood: Mood, size: number, isLocked = false): string {
  const glow =
    skin.extra === 'glow' && !isLocked
      ? `<defs><filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="0" stdDeviation="0.5" flood-color="${skin.body}"/></filter></defs>`
      : ''
  const height = Math.round((size * 12) / 14)

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -2 14 12" width="${size}" height="${height}" shape-rendering="crispEdges">
${glow}
<style>
  .claw-l, .claw-r, .rotor { transform-box: fill-box; transform-origin: 50% 100%; }
  .rotor { transform-origin: 50% 50%; animation: spin 0.25s linear infinite; }
  @keyframes spin { 0% { transform: scaleX(1); } 50% { transform: scaleX(0.2); } 100% { transform: scaleX(1); } }
  @keyframes wave-l { 0%, 100% { transform: rotate(0deg); } 50% { transform: rotate(-20deg); } }
  @keyframes wave-r { 0%, 100% { transform: rotate(0deg); } 50% { transform: rotate(20deg); } }
  @keyframes step { 0% { transform: translateY(0); } 50% { transform: translateY(-0.5px); } }
  @keyframes hop { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-0.8px); } }
  @keyframes bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(0.4px); } }
  ${isLocked ? '' : MOTION[mood]}
</style>
<g class="crab"${glow ? ' filter="url(#glow)"' : ''}>${crabParts(skin, mood, isLocked)}</g>
</svg>`
}

/** The last 30 days as two rows of squares; today has a white edge. */
export function calendarSvg(data: PetData, today: string): string {
  const cells: string[] = []

  for (let i = 0; i < 30; i += 1) {
    const key = shiftDay(today, 29 - i)
    const count = data.days[key] ?? 0
    const fill = count >= TURNS_PER_DAY ? '#22c55e' : count > 0 ? '#14532d' : '#1a1f1a'
    const x = (i % 15) * 18
    const y = Math.floor(i / 15) * 18
    const edge = key === today ? ' stroke="#ffffff" stroke-width="1.5"' : ''
    cells.push(`<rect x="${x + 1}" y="${y + 1}" width="14" height="14" rx="2" fill="${fill}"${edge}/>`)
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 270 36" width="270" height="36">${cells.join('')}</svg>`
}

/** A thin green bar, `value` of `max`. */
export function barSvg(value: number, max: number): string {
  const width = max > 0 ? Math.round((Math.min(value, max) / max) * 270) : 0

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 270 8" width="270" height="8"><rect width="270" height="8" rx="4" fill="#1a1f1a"/><rect width="${width}" height="8" rx="4" fill="#22c55e"/></svg>`
}
