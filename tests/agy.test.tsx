import { expect, test } from 'claude-code/testing'

import { addStatusLine, agyCommand, agyCrab, measureAgy, parseAgyLimits, parseLooks, removeStatusLine, wearLook } from '../hooks/agy.js'
import { COLORS } from '../hooks/pet.js'

test('agy settings: only our status line is added and removed', async () => {
  const command = agyCommand('C:\\Users\\Jan\\.gemini\\config\\plugins\\claudy\\agy\\statusline.mjs')
  expect(command).toBe('node C:/Users/Jan/.gemini/config/plugins/claudy/agy/statusline.mjs')
  expect(agyCommand('/home/jan k/claudy/agy/statusline.mjs')).toBe('node "/home/jan k/claudy/agy/statusline.mjs"')

  const before = { model: 'x', trustedWorkspaces: ['/a'] }
  const added = addStatusLine(JSON.stringify(before), command).text ?? ''
  expect(JSON.parse(added)).toEqual({ ...before, statusLine: { type: 'command', command, stack_with_default: true } })
  expect(addStatusLine(added, command)).toEqual({})
  expect(JSON.parse(removeStatusLine(added).text ?? '')).toEqual(before)

  const theirs = JSON.stringify({ statusLine: { command: '~/moj.sh' } })
  expect(addStatusLine(theirs, command).text).toBe(undefined)
  expect(removeStatusLine(theirs)).toEqual({})
  expect(addStatusLine('{ // komentarz\n}', command).text).toBe(undefined)
})

const NO_LIMITS = parseAgyLimits('')
const at = (day: string, hour = 12) => Date.parse(`${day}T${String(hour).padStart(2, '0')}:00:00Z`)
const quota = (left: number, more = {}) => ({ quota: { a: { remaining_fraction: left, ...more } } })

test('a 5-hour limit in agy counts as Claude does', async () => {
  const five = (left: number, reset_time: string) => quota(left, { reset_time, reset_in_seconds: 9000 })
  const a = measureAgy(NO_LIMITS, five(0.5, '2026-12-10T15:00:00Z'), at('2026-12-10'))
  expect(a.data.limits).toEqual({ '2026-12-10': 50 })
  const b = measureAgy(a, five(0.1, '2026-12-10T15:00:00Z'), at('2026-12-10'))
  expect(b.data.best).toBe(1)
  expect(b.data.maxed).toEqual(['2026-12-10T15:00'])
  expect(measureAgy(b, five(0.1, '2026-12-10T15:00:00Z'), at('2026-12-10'))).toBe(b)
  // A fresh window does not take the day back.
  expect(measureAgy(b, five(1, '2026-12-10T20:00:00Z'), at('2026-12-10', 16)).data.limits).toEqual({ '2026-12-10': 90 })
  // An idle session still shows yesterday's window: it is not today's use.
  expect(measureAgy(b, five(0.1, '2026-12-10T15:00:00Z'), at('2026-12-11'))).toBe(b)
})

test('with a weekly limit alone, the goal is each day\'s even share', async () => {
  const week = (used: number, reset_time = '2026-12-11T18:00:00Z') => ({ quota: { 'gemini-weekly': { remaining_fraction: 1 - used / 100, reset_in_seconds: 300000, reset_time } } })
  // What was used before the first look is not today's.
  let state = measureAgy(NO_LIMITS, week(30), at('2026-12-10'))
  expect(state.data.limits['2026-12-10']).toBe(0)
  state = measureAgy(state, week(42), at('2026-12-10'))
  expect(state.data.limits['2026-12-10']).toBe(84)
  expect(state.data.maxed).toBe(undefined)
  // Another session with an older reading: nothing was renewed, and what it says is not counted again.
  expect(measureAgy(state, week(40), at('2026-12-10'))).toBe(state)
  // The reset jitters by seconds; another account's is days away, and its use is not today's either.
  expect(measureAgy(state, week(40, '2026-12-11T18:00:09Z'), at('2026-12-10'))).toBe(state)
  expect(measureAgy(state, week(60, '2026-12-14T09:00:00Z'), at('2026-12-10')).data.limits['2026-12-10']).toBe(84)
  state = measureAgy(state, week(43), at('2026-12-11'))
  expect(state.data.limits['2026-12-11']).toBe(7)
  // Renewed in the middle of the day: all that is used is new.
  state = measureAgy(state, week(12, '2026-12-18T18:00:00Z'), at('2026-12-11', 19))
  expect(state.data.limits['2026-12-11']).toBe(84)
  expect(state.data.best).toBe(2)
  // Kept between redraws in the file.
  expect(parseAgyLimits(JSON.stringify({ ...state.data, long: state.long, kind: state.kind })).long).toEqual(state.long)
  expect(measureAgy(state, {}, at('2026-12-11', 20))).toBe(state)
  // The week that is over, from a session left open.
  expect(measureAgy(state, week(95), at('2026-12-11', 20))).toBe(state)
})

test('agy with Claude Code: later looks win, the streak is common, the leaderboard gets agy alone', async () => {
  const limits = JSON.stringify({ limits: { '2026-12-09': 90 }, best: 1 })
  const claude = JSON.stringify({ limits: { '2026-12-08': 95, '2026-12-10': 85 }, best: 3, skin: 'neon', tokens: { '2026-12-10': { used: 500, cache: 0 } }, lookAt: 5 })
  const files = { limits, claude, tokens: { '2026-12-10': { used: 20, cache: 0 } }, remote: {} }
  const crab = agyCrab({ ...files, pet: JSON.stringify({ color: 'blue', lookAt: 4 }) }, '2026-12-10')
  expect(crab.shown.skin).toBe('neon')
  expect(crab.shown.best).toBe(3)
  expect(Object.keys(crab.shown.limits)).toHaveLength(3)
  expect(crab.shared.best).toBe(1)
  expect(crab.shared.tokens).toEqual({ '2026-12-10': { used: 20, cache: 0 } })
  expect(agyCrab({ ...files, pet: JSON.stringify({ color: 'blue', lookAt: 6 }) }, '2026-12-10').shown).toMatchObject({ color: 'blue', skin: 'classic' })
  // The leaderboard gets no tokens of agy's, only the other computers'.
  const device = { personId: 'p', limits: {}, best: 0, tokens: { '2026-12-10': { used: 7, cache: 0 } }, earned: {} }
  const synced = agyCrab({ ...files, remote: { d: device }, pet: '' }, '2026-12-10')
  expect(synced.shared.tokens).toEqual({ '2026-12-10': { used: 27, cache: 0 } })
  expect(synced.ranked.tokens).toEqual({ '2026-12-10': { used: 7, cache: 0 } })
  expect(synced.ranked.limits).toEqual(synced.shared.limits)
  // A skin beyond the common record is not worn.
  expect(agyCrab({ ...files, claude: '', pet: JSON.stringify({ skin: 'neon', lookAt: 6 }) }, '2026-12-10').shown.skin).toBe('classic')
})

test('a skin unlocked only in agy leaves the one worn here', async () => {
  const mine = { limits: {}, skin: 'neon', best: 3 }
  expect(wearLook(mine, parseLooks('{"skin":"wizard","color":"blue","character":"klaudia"}').data)).toMatchObject({ skin: 'neon', color: 'blue', character: 'klaudia' })
  expect(wearLook(mine, parseLooks('{"skin":"classic"}').data).skin).toBe('classic')
})

test('/pet-agy shares the crab with agy, both ways, and stops', async ($, on) => {
  const store = new Map<string, unknown>()
  const files = new Map<string, string>()
  let now = Date.UTC(2026, 11, 10, 12)
  const later = (globalThis as unknown as { setTimeout: (f: () => void, ms: number) => void }).setTimeout
  const plain = (path: unknown) => String(path).replace(/\\/g, '/').replace(/^[A-Za-z]:(?=\/h\/)/, '')

  on('command.register', () => ({ value: { command: 'pet' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.toast', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('store.get', (_, e) => ({ value: store.get(e.key) }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: undefined }
  })
  on('clock.now', () => ({ value: now }))
  on('clock.sleep', () => ({ value: undefined }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000 }, rateLimits: [] } }))
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/h' : undefined }))
  on('fs.exists', (_, e) => ({ value: files.has(plain(e.path)) }))
  on('fs.read', (_, e) => ({ value: files.get(plain(e.path)) ?? '' }))
  on('fs.write', async (_, e) => {
    await new Promise<void>(resolve => later(resolve, 1))
    files.set(plain(e.path), e.text)
    return { value: undefined }
  })

  const run = async (command: string, args: string) => (await $.command.run({ command, args } as Parameters<typeof $.command.run>[0])).text

  const settled = () => new Promise<void>(resolve => later(resolve, 50))
  const own = () => store.get('pet-v2') as { character?: string; color?: string; pets?: number }
  const path = '/h/.claudy/claude.json'
  const shared = () => JSON.parse(files.get(path)!)

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await settled()
  expect(files.size).toBe(0)
  expect(await run('pet-agy', '')).toContain('agy plugin install')

  // Nothing to disconnect yet: no file is made for it.
  expect(await run('pet-agy', 'wylacz')).toContain('osobno')
  expect(files.size).toBe(0)
  expect(await run('pet-agy', 'wlacz')).toContain('agy plugin install')
  expect([...files.keys()]).toEqual([path])
  files.set('/h/.gemini/config/plugins/claudy/plugin.json', '{}')
  expect(await run('pet-agy', 'wlacz')).not.toContain('agy plugin install')

  now += 1000
  await run('pet', 'postac klaudia')
  await settled()
  expect(shared()).toMatchObject({ character: 'klaudia', skin: 'classic', lookAt: now })

  // Looks picked in agy later come here with the next save; older ones do not.
  files.set('/h/.claudy/pet.json', JSON.stringify({ color: COLORS[1]!.id, lookAt: now + 1 }))
  await run('pet', 'poglaszcz')
  await settled()
  expect(own().character).toBe(undefined)
  expect(own().color).toBe(COLORS[1]!.id)
  expect(shared()).toMatchObject({ color: COLORS[1]!.id, lookAt: now + 1 })

  now += 1000
  await run('pet', 'postac klaudia')
  await settled()
  expect(own().character).toBe('klaudia')

  // Changes that come together all count.
  const { pets = 0 } = own()
  await Promise.all([run('pet', 'poglaszcz'), run('pet', `kolor ${COLORS[2]!.id}`), run('pet', 'poglaszcz')])
  await settled()
  expect(own()).toMatchObject({ pets: pets + 2, color: COLORS[2]!.id, character: 'klaudia' })

  // Stopped while a write is still running: the file stays empty, and agy's own files as they were.
  void run('pet', 'poglaszcz')
  expect(await run('pet-agy', 'wylacz')).toContain('osobno')
  await settled()
  expect(files.get(path)).toBe('')
  expect([...files.keys()].sort()).toEqual([path, '/h/.claudy/pet.json', '/h/.gemini/config/plugins/claudy/plugin.json'])
})
