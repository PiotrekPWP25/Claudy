import { expect, test } from 'claude-code/testing'

import {
  ACHIEVEMENTS,
  EMPTY,
  activityFor,
  addTokens,
  baseFor,
  characterOf,
  clean,
  cleanDevice,
  dayTokens,
  findSkin,
  colorCommand,
  paint,
  wornSkin,
  fives,
  formatTokens,
  MAXED_KEEP,
  recordWindow,
  skinCommand,
  windowKey,
  isUnlocked,
  mergeDevices,
  mood,
  newAchievements,
  parseBoard,
  parseCharacter,
  parseDevices,
  parseFriends,
  parseSync,
  petSvg,
  reactionFor,
  recentTokens,
  recordLimit,
  shiftDay,
  SKINS,
  streak,
  streakInfo,
  weekTokens,
} from '../hooks/pet.js'
import { COLUMNS, ROWS, crabCells } from '../hooks/pixel.js'
import { fileUrl, launchers, stateJs, windowHtml } from '../hooks/window.js'

const usage = (input: number, output: number, read = 0, write = 0) => ({
  input_tokens: input,
  output_tokens: output,
  cache_read_input_tokens: read,
  cache_creation_input_tokens: write,
})

test('tokens count input + output per day, the cache aside, and survive clean()', async () => {
  const today = '2026-12-01'
  let data = addTokens(EMPTY, today, usage(100, 50, 9000, 300))
  data = addTokens(data, today, usage(10, 5))
  data = addTokens(data, shiftDay(today, 3), usage(1000, 0))
  data = addTokens(data, shiftDay(today, 8), usage(7, 0))

  expect(dayTokens(data, today)).toBe(165)
  expect(data.tokens?.[today]?.cache).toBe(9300)
  expect(weekTokens(data, today)).toBe(1165)
  expect(recentTokens(data, today)[shiftDay(today, 3)]).toBe(1000)
  expect(Object.keys(recentTokens(data, today)).length).toBe(7)
  expect(addTokens(data, today, usage(0, 0))).toBe(data)

  // Old v2 data without tokens still loads, and token counts round-trip.
  expect(clean({ limits: {}, skin: 'classic', best: 2 }).tokens).toBe(undefined)
  expect(dayTokens(clean(JSON.parse(JSON.stringify(data))), today)).toBe(165)
  expect(clean({ ...data, tokens: { bad: { used: 5 }, [today]: { used: -3, cache: 'x' } } }).tokens?.[today]).toEqual({ used: 0, cache: 0 })
})

test('every 5-hour window at the goal counts once, several a day, and the count never drops', async () => {
  expect(windowKey('2026-12-05T14:00:07.123Z')).toBe('2026-12-05T14:00')
  expect(windowKey('2026-12-05T13:56:00Z')).toBe('2026-12-05T14:00')
  expect(windowKey(undefined)).toBe(undefined)
  expect(windowKey('nonsense')).toBe(undefined)

  let data = EMPTY
  data = recordWindow(data, '2026-12-05T09:00', 79)
  expect(fives(data)).toBe(0)
  data = recordWindow(data, '2026-12-05T09:00', 80)
  data = recordWindow(data, '2026-12-05T09:00', 95)
  data = recordWindow(data, '2026-12-05T14:00', 88)
  data = recordWindow(data, '2026-12-05T19:00', 100)
  data = recordWindow(data, '2026-12-06T00:00', 81)
  expect(fives(data)).toBe(4)
  expect(recordWindow(data, undefined, 100)).toBe(data)

  // A missed day breaks the daily streak but not the count.
  expect(fives(clean(JSON.parse(JSON.stringify(data))))).toBe(4)

  // Past MAXED_KEEP the oldest fold into a number; the count stays exact and folded windows don't count again.
  let many = EMPTY
  for (let i = 0; i < MAXED_KEEP + 5; i += 1) {
    many = recordWindow(many, new Date(Date.UTC(2026, 0, 1) + i * 5 * 3600_000).toISOString().slice(0, 16), 90)
  }
  expect(fives(many)).toBe(MAXED_KEEP + 5)
  expect(many.maxed?.length).toBe(MAXED_KEEP)
  expect(fives(recordWindow(many, '2026-01-01T00:00', 90))).toBe(MAXED_KEEP + 5)
})

test('two computers that saw the same 5-hour window count it once', async () => {
  const today = '2026-12-05'
  const own = recordWindow(recordWindow(EMPTY, '2026-12-05T09:00', 90), '2026-12-05T14:00', 90)
  const other = recordWindow(recordWindow(EMPTY, '2026-12-05T14:00', 85), '2026-12-05T19:00', 85)
  const remote = { d1: cleanDevice({ personId: 'abcdef12', limits: {}, tokens: {}, best: 0, earned: {}, maxed: other.maxed })! }

  expect(fives(mergeDevices(own, remote, today))).toBe(3)
  expect(fives(mergeDevices(own, {}, today))).toBe(2)
})

test('/pet skin finds skins by number, id or name and only wears unlocked ones', async () => {
  expect(findSkin('2')?.id).toBe('neon')
  expect(findSkin('Czapka śmigło')?.id).toBe('propeller')
  expect(findSkin('czapkasmiglo')?.id).toBe('propeller')
  expect(findSkin('MAG')?.id).toBe('wizard')
  expect(findSkin('9')).toBe(undefined)
  expect(findSkin('')).toBe(undefined)

  const data = clean({ limits: {}, skin: 'classic', best: 4 })
  expect(skinCommand(data, '').text).toContain('1. Zielony (classic) — ✅ założony')
  expect(skinCommand(data, '').text).toContain('🔒 5 dni serii (masz 4)')
  expect(skinCommand(data, 'neon')).toEqual({ text: '🦀 Założono skin: Neon.', wear: 'neon' })
  expect(skinCommand(data, 'zielony').wear).toBe(undefined)
  expect(skinCommand(data, 'mag').wear).toBe(undefined)
  expect(skinCommand(data, 'mag').text).toContain('14 dniach')
  expect(skinCommand(data, 'smok').text).toContain('Nie ma skina „smok”')
  expect(skinCommand({ ...data, test: true }, 'mag').wear).toBe('wizard')
})

test('/pet kolor repaints any skin, free for everyone, and survives clean()', async () => {
  const data = clean({ limits: {}, skin: 'wizard', best: 0, test: true })
  expect(colorCommand(data, '').text).toContain('0. Kolor skina (własny) ✅')
  expect(colorCommand(data, 'niebieski')).toEqual({ text: '🎨 Nowy kolor pancerza: Niebieski.', set: 'blue' })
  expect(colorCommand(data, 'Różowy').set).toBe('pink')
  expect(colorCommand(data, '1').set).toBe('green')
  expect(colorCommand(data, 'tęczowy').text).toContain('Nie ma koloru')
  expect(colorCommand({ ...data, color: 'blue' }, '0')).toEqual({ text: '🎨 Wrócił kolor skina.', set: null })
  expect(colorCommand({ ...data, color: 'blue' }, 'blue').set).toBe(undefined)

  const blue = clean({ limits: {}, skin: 'wizard', best: 0, test: true, color: 'blue' })
  expect(blue.color).toBe('blue')
  expect(clean({ limits: {}, skin: 'classic', best: 0, color: 'tecza' }).color).toBe(undefined)
  expect(wornSkin(blue)).toMatchObject({ id: 'wizard', body: '#3b82f6' })
  expect(wornSkin(clean({ limits: {}, skin: 'classic', best: 0 })).body).toBe('#22c55e')
  expect(petSvg(paint(SKINS[0]!, 'red'), 'happy', 64)).toContain('#ef4444')
})

test('token counts read short in Polish', async () => {
  expect(formatTokens(820)).toBe('820')
  expect(formatTokens(35_400)).toBe('35 tys.')
  expect(formatTokens(1_240_000)).toBe('1,2 mln')
  expect(formatTokens(3_400_000_000)).toBe('3,4 mld')
})

test('/pet-znajomi arguments', async () => {
  expect(parseFriends('dolacz https://crab.example.com#kraby Piotrek W')).toEqual({
    kind: 'join',
    url: 'https://crab.example.com',
    group: 'kraby',
    nick: 'Piotrek W',
  })
  expect(parseFriends('dołącz https://a.b/exec#g Ola').kind).toBe('join')
  expect(parseFriends('dolacz https://crab.example.com/#kraby#s3kret Ola')).toEqual({
    kind: 'join',
    url: 'https://crab.example.com',
    group: 'kraby',
    nick: 'Ola',
    token: 's3kret',
  })
  expect(parseFriends('dolacz http://localhost:8787#test Ola').kind).toBe('join')
  expect(parseFriends('dolacz https://a.b#g# Ola').kind).toBe('error')
  expect(parseFriends('dolacz http://a.b/exec#g Ola').kind).toBe('error')
  expect(parseFriends('dolacz https://a.b/exec Ola').kind).toBe('error')
  expect(parseFriends('dolacz https://a.b/exec#g').kind).toBe('error')
  expect(parseFriends('wyjdź').kind).toBe('leave')
  expect(parseFriends('zaproszenie').kind).toBe('invite')
  expect(parseFriends('').kind).toBe('status')
})

test('the board is cleaned and sorted by tokens', async () => {
  const board = parseBoard(
    JSON.stringify({
      today: [
        { id: 'a', nick: 'Ola', tokens: 10, streak: 2, best: 3 },
        { id: 'b', nick: 'Piotrek', tokens: 500, streak: 4, best: 4 },
        { nick: 'no id' },
      ],
      week: [],
    }),
    1,
  )

  expect(board.today.map(r => r.nick)).toEqual(['Piotrek', 'Ola'])
  expect(parseBoard('{"error":"brak pól"}', 1).error).toBe('brak pól')
})

test('the streak counts days with the 5-hour limit used, and survives an open today', async () => {
  const today = '2026-11-30'
  let data = recordLimit(EMPTY, shiftDay(today, 2), 95)
  data = recordLimit(data, shiftDay(today, 1), 81)

  expect(streak(data, today)).toBe(2)
  expect(mood(data, today)).toBe('hungry')

  data = recordLimit(data, today, 50)
  expect(streak(data, today)).toBe(2)

  data = recordLimit(data, today, 30)
  expect(data.limits[today]).toBe(50)

  data = recordLimit(data, today, 80)
  expect(streak(data, today)).toBe(3)
  expect(data.best).toBe(3)
  expect(mood(data, today)).toBe('happy')
})

test('a day under the goal breaks the streak', async () => {
  const today = '2026-11-30'
  let data = recordLimit(EMPTY, shiftDay(today, 2), 90)
  data = recordLimit(data, shiftDay(today, 1), 40)

  expect(streak(data, today)).toBe(0)
  expect(mood(data, today)).toBe('sad')
})

test('tools map to what the crab does', async () => {
  expect(activityFor('Edit', 'src/a.ts')).toBe('coding')
  expect(activityFor('Bash')).toBe('coding')
  expect(activityFor('Write', 'out/logo.png')).toBe('painting')
  expect(activityFor('mcp__picsart__picsart_generate')).toBe('painting')
  expect(activityFor('mcp__figma__generate_image')).toBe('painting')
  expect(activityFor('Read')).toBe('thinking')
  expect(activityFor('Write', 'deck/slides.html')).toBe('painting')
  expect(activityFor('Write', 'out/raport.pptx')).toBe('painting')
  expect(activityFor('Write', 'ui/mockup-home.html')).toBe('painting')
  expect(activityFor('Write', 'src/app.html')).toBe('coding')
  expect(activityFor('Skill', 'anthropic-skills:pptx')).toBe('painting')
  expect(activityFor('Skill', 'rolki')).toBe('thinking')
  expect(activityFor('Artifact')).toBe('painting')
  expect(activityFor('mcp__visualize__show_widget')).toBe('painting')
  expect(activityFor('mcp__891c37cf__generate-design')).toBe('painting')
  expect(activityFor('mcp__figma__use_figma')).toBe('painting')
  expect(activityFor('EnterPlanMode')).toBe('planning')
  // Plan mode: the whiteboard between tools and for reading tools; auto and others: thinking.
  expect(baseFor('plan')).toBe('planning')
  expect(baseFor('auto')).toBe('thinking')
  expect(baseFor(undefined)).toBe('thinking')
  expect(activityFor('Read', 'a.ts', baseFor('plan'))).toBe('planning')
  expect(activityFor('mcp__ccd_turn__update_plan', undefined, baseFor('auto'))).toBe('thinking')
  expect(activityFor('Write', 'mockup.html', baseFor('plan'))).toBe('painting')
})

test('each activity draws its props', async () => {
  const skin = SKINS[0]!
  expect(petSvg(skin, 'happy', 100, false, 'thinking')).toContain('class="glasses"')
  expect(petSvg(skin, 'happy', 100, false, 'thinking')).toContain('class="bubble"')
  expect(petSvg(skin, 'happy', 100, false, 'coding')).toContain('class="laptop"')
  expect(petSvg(skin, 'happy', 100, false, 'painting')).toContain('class="easel"')
  expect(petSvg(skin, 'happy', 100, false, 'painting')).toContain('class="beret"')
  expect(petSvg(skin, 'happy', 100, false, 'planning')).toContain('class="board"')
  expect(petSvg(skin, 'happy', 100, false, 'planning')).toContain('class="marker"')
  expect(petSvg(skin, 'happy', 100, false, 'idle')).not.toContain('class="laptop"')
})

test('test mode unlocks every skin and leaves the record alone', async () => {
  const wizard = SKINS.find(s => s.id === 'wizard')!
  const on = clean({ limits: {}, skin: 'wizard', best: 1, test: true })

  expect(isUnlocked(on, wizard)).toBe(true)
  expect(on.best).toBe(1)
  expect(on.skin).toBe('wizard')

  const off = clean({ ...on, test: false })
  expect(isUnlocked(off, wizard)).toBe(false)
  expect(off.skin).toBe('classic')
})

test('the propeller cap and the wizard draw their hats, and keep the beret off', async () => {
  const cap = SKINS.find(s => s.id === 'propeller')!
  const wizard = SKINS.find(s => s.id === 'wizard')!

  expect(petSvg(cap, 'happy', 100)).toContain('class="prop"')
  expect(petSvg(wizard, 'happy', 100)).toContain('class="beard"')
  expect(petSvg(wizard, 'happy', 100)).toContain('viewBox="-1 -6 14 16"')
  expect(petSvg(wizard, 'happy', 100, false, 'painting')).not.toContain('class="beret"')
  expect(petSvg(cap, 'happy', 64, true)).not.toContain('animation: spin 0.3s')
})

test('the Christmas skins: Santa and the reindeer, on the crab and on Klaudia', async () => {
  const santa = SKINS.find(s => s.id === 'santa')!
  const reindeer = SKINS.find(s => s.id === 'reindeer')!

  expect(findSkin('mikolaj')?.id).toBe('santa')
  expect(findSkin('Renifer')?.id).toBe('reindeer')
  expect(SKINS.map(s => s.unlockAt)).toEqual([...SKINS.map(s => s.unlockAt)].sort((a, b) => a - b))
  expect(petSvg(santa, 'happy', 100)).toContain('class="pompom"')
  expect(petSvg(santa, 'happy', 100)).toContain('class="beard"')
  expect(petSvg(santa, 'happy', 100)).toContain('viewBox="-1 -3.5 14 13.5"')
  expect(petSvg(reindeer, 'happy', 100)).toContain('class="nose"')
  expect(petSvg(santa, 'happy', 100, false, 'painting')).not.toContain('class="beret"')
  // Klaudia wears the hats, but keeps her own face: no beard, no red nose.
  expect(petSvg(santa, 'happy', 100, false, undefined, 'none', 'klaudia')).toContain('class="pompom"')
  expect(petSvg(santa, 'happy', 100, false, undefined, 'none', 'klaudia')).not.toContain('class="beard"')
  expect(petSvg(reindeer, 'happy', 100, false, undefined, 'none', 'klaudia')).not.toContain('class="nose"')
})

const desktopPane = {
  plugin: 'crab-pet',
  component: 'Pane',
  requestId: 'crab-pet',
  surface: 'desktop',
  props: { title: 'Claudy', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

test('the pane shows the limit streak and the live 5-hour window', async ($, on) => {
  on('command.register', () => ({ value: { command: 'pet' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('clock.now', () => ({ value: Date.UTC(2026, 10, 30, 12) }))
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      context: { window: 200000 },
      rateLimits: [{ kind: 'five_hour', percentUsed: 42, resetsAt: '2026-11-30T15:00:00Z' }],
    },
  }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount(desktopPane)

  expect((await ui.find({ type: 'Text', text: /Seria dzienna: 0 dni/ }))?.text).toContain('0 dni')
  expect((await ui.find({ type: 'Text', text: /Limit 5h teraz: 42%/ }))?.text).toContain('42%')
  expect(await ui.find({ type: 'Text', text: /Garderoba/ })).toBeTruthy()
  await ui.unmount()
})

test('joining a group sends only nick, id and numbers, and draws the board', async ($, on) => {
  const store = new Map<string, unknown>()
  const sent: { url: string; method?: string; body?: unknown }[] = []
  const now = Date.UTC(2026, 11, 1, 12)

  on('command.register', () => ({ value: { command: 'pet' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('store.get', (_, e) => ({ value: store.get(e.key) }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: undefined }
  })
  on('clock.now', () => ({ value: now }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000 }, rateLimits: [] } }))
  on('http.fetch', (_, e) => {
    sent.push({ url: e.url, method: e.init?.method, body: e.init?.body })
    const text =
      e.init?.method === 'POST'
        ? '{"ok":true}'
        : JSON.stringify({
            today: [
              { id: 'ffff0000ffff0000', nick: 'Ola', tokens: 9_000_000, streak: 5, best: 6 },
              { id: (JSON.parse(String(sent[0]?.body)) as { id: string }).id, nick: 'Piotrek', tokens: 165, streak: 0, best: 0 },
            ],
            week: [],
          })
    return { value: { status: 200, ok: true, headers: {}, text } }
  })

  store.set('pet-v2', addTokens(EMPTY, '2026-12-01', usage(100, 65, 5000)))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const reply = await $.command.run({ command: 'pet-znajomi', args: 'dolacz https://crab.example.com#kraby Piotrek' } as Parameters<typeof $.command.run>[0])
  expect(reply.text).toContain('Dołączono')

  const post = JSON.parse(String(sent[0]?.body)) as Record<string, unknown>
  expect(sent[0]?.method).toBe('POST')
  expect(Object.keys(post).sort()).toEqual(['best', 'days', 'fives', 'group', 'id', 'nick', 'streak', 'today'])
  expect((post.days as Record<string, number>)['2026-12-01']).toBe(165)
  expect(sent[0]?.url).toBe('https://crab.example.com/score')
  expect(sent[1]?.url).toBe('https://crab.example.com/board?group=kraby&today=2026-12-01')

  const invite = await $.command.run({ command: 'pet-znajomi', args: 'zaproszenie' } as Parameters<typeof $.command.run>[0])
  expect(invite.text).toContain('/pet-znajomi dolacz https://crab.example.com#kraby')

  const ui = await $.ui.mount(desktopPane)
  expect(await ui.find({ type: 'Text', text: /Ola — 9 mln tok/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /Piotrek — 165 tok.*\(Ty\)/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /Dziś 165 tokenów/ })).toBeTruthy()
  await ui.unmount()
})

test('the pixel crab packs two pixels to a cell and animates', async () => {
  const skin = SKINS[0]!
  const cells = crabCells(skin, 'happy', 'idle', 0)
  // Every cell is three u32 words, base64 padded.
  expect(cells.length).toBe((Math.ceil((COLUMNS * ROWS * 12) / 3) * 4))
  const words = new Uint32Array(Uint8Array.from(atob(cells), c => c.charCodeAt(0)).buffer)
  const glyphs = new Set(Array.from({ length: COLUMNS * ROWS }, (_, i) => words[i * 3]))
  expect([...glyphs].every(g => g === 0x20 || g === 0x2580 || g === 0x2584)).toBe(true)
  expect(glyphs.has(0x2580)).toBe(true)

  // Frames move; every mood and activity draws its own picture.
  expect(crabCells(skin, 'happy', 'idle', 1)).not.toBe(cells)
  const pictures = new Set(
    (['happy', 'hungry', 'sad'] as const).map(m => crabCells(skin, m, 'idle', 0)).concat(
      (['thinking', 'coding', 'painting', 'planning'] as const).map(a => crabCells(skin, 'happy', a, 3)),
    ),
  )
  expect(pictures.size).toBe(7)
  expect(new Set(SKINS.map(s => crabCells(s, 'happy', 'idle', 0))).size).toBe(SKINS.length)
})

test('the desktop window opens with the right command on each system', async () => {
  const page = '/data/window/crab.html'
  const win = String.raw`C:\Users\Ola\data\window\crab.html`
  const edge = String.raw`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`

  expect(fileUrl(win)).toBe('file:///C:/Users/Ola/data/window/crab.html')
  expect(fileUrl('/home/ola/my data/crab.html')).toBe('file:///home/ola/my%20data/crab.html')
  expect(fileUrl(String.raw`C:\mods\crab-pet/../claudy-data/window/crab.html`)).toBe('file:///C:/mods/claudy-data/window/crab.html')

  const onWindows = launchers('windows', win, 'C:\p', p => p === edge)
  expect(onWindows[0]?.[0]).toBe(edge)
  expect(onWindows[0]).toContain('--app=file:///C:/Users/Ola/data/window/crab.html')
  expect(onWindows.at(-1)?.[0]).toBe('cmd')
  expect(launchers('windows', win, 'C:\p', () => false).length).toBe(1)

  expect(launchers('macos', page, '/p', () => false)[0]?.slice(0, 3)).toEqual(['open', '-na', 'Google Chrome'])
  expect(launchers('macos', page, '/p', () => false).at(-1)).toEqual(['open', 'file:///data/window/crab.html'])
  expect(launchers('linux', page, '/p', () => false)[0]?.[0]).toBe('google-chrome')
  expect(launchers('linux', page, '/p', () => false).at(-1)?.[0]).toBe('xdg-open')

  expect(stateJs(3, { svg: '<svg></svg>', title: 't', text: 'x' })).toContain('"v":3')
  expect(stateJs(3, { svg: '<svg></svg>', title: 't', text: 'x' })).not.toContain('<svg')
  expect(windowHtml()).toContain("state.js?t=")
})

test('the terminal pane draws the pixel crab', async ($, on) => {
  on('command.register', () => ({ value: { command: 'pet' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('clock.now', () => ({ value: Date.UTC(2026, 11, 1, 12) }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000 }, rateLimits: [] } }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount({ ...desktopPane, surface: 'terminal' } as unknown as typeof desktopPane)
  const raster = await ui.find({ type: 'Raster' })
  expect(raster).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /\/pet okno/ })).toBeTruthy()
  await ui.unmount()
})

test('/pet okno writes the page and state and starts a browser window', async ($, on) => {
  const files = new Map<string, string>()
  const spawned: string[][] = []

  on('command.register', () => ({ value: { command: 'pet' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('clock.now', () => ({ value: Date.UTC(2026, 11, 1, 12) }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000 }, rateLimits: [] } }))
  on('fs.write', (_, e) => {
    files.set(e.path, e.text)
    return { value: undefined }
  })
  on('clock.sleep', () => ({ value: undefined }))
  on('process.spawn', async function* (_, e) {
    spawned.push([...e.argv])
    return { value: { code: 0, signal: null } }
  })

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const reply = await $.command.run({ command: 'pet', args: 'okno' } as Parameters<typeof $.command.run>[0])

  expect(reply.text).toContain('okienku')
  const unix = (k: string) => k.replace(/\\/g, '/')
  const page = [...files.keys()].find(k => unix(k).endsWith('/window/crab.html'))
  expect(page && files.get(page)).toContain('<title>Claudy</title>')
  expect([...files.entries()].find(([k]) => unix(k).endsWith('/window/state.js'))?.[1]).toContain('window.crabState')
  // Whatever system runs the test: the first command opens the page, as an app window or in the browser.
  expect(spawned.length).toBe(1)
  expect(spawned[0]?.some(a => a.includes('file:///') && a.endsWith('/window/crab.html'))).toBe(true)
})

/** A history with the limit used on each of the given days before `today` (0 = today). */
const history = (today: string, done: number[], missed: number[] = []) => {
  const limits: Record<string, number> = {}

  for (const n of done) {
    limits[shiftDay(today, n)] = 90
  }

  for (const n of missed) {
    limits[shiftDay(today, n)] = 10
  }

  return { ...EMPTY, limits }
}

test('a freeze earned by 7 days saves one missed day; two in a row end the streak', async () => {
  const today = '2026-12-10'
  // Days 10..4 done (7 days → 1 freeze), day 3 missed, days 2 and 1 done; today open.
  const saved = history(today, [10, 9, 8, 7, 6, 5, 4, 2, 1], [3])
  const info = streakInfo(saved, today)

  expect(info.streak).toBe(9)
  expect(info.frozen).toEqual([shiftDay(today, 3)])
  expect(info.freezes).toBe(0)
  expect(mood(saved, today)).toBe('hungry')

  // Only 6 days before the miss: no freeze, the streak starts again after it.
  expect(streak(history(today, [9, 8, 7, 6, 5, 4, 2, 1], [3]), today)).toBe(2)

  // Two missed days in a row break even with a freeze in hand.
  expect(streak(history(today, [10, 9, 8, 7, 6, 5, 4, 1]), today)).toBe(1)

  // At most two freezes, however long the streak.
  const long = history(today, Array.from({ length: 30 }, (_, i) => i + 1))
  expect(streakInfo(long, today).freezes).toBe(2)
  expect(streakInfo(long, today).streak).toBe(30)

  // A missed yesterday is frozen at once; the open today does not break the streak.
  const yesterdayMissed = history(today, [9, 8, 7, 6, 5, 4, 3, 2])
  expect(streakInfo(yesterdayMissed, today).frozen).toEqual([shiftDay(today, 1)])
  expect(streak(yesterdayMissed, today)).toBe(8)
})

test('merging computers takes the highest limit, adds tokens and keeps one record', async () => {
  const today = '2026-12-10'
  const own = { ...addTokens(history(today, [2, 1]), today, usage(100, 0)), best: 2, skin: 'neon' }
  const laptop = {
    personId: 'cafecafecafecafe',
    limits: { [shiftDay(today, 3)]: 85, [shiftDay(today, 1)]: 50, [today]: 95 },
    tokens: { [today]: { used: 40, cache: 1 } },
    best: 1,
    earned: { 'seria-3': shiftDay(today, 5) },
  }
  const merged = mergeDevices(own, { aaaa1111: laptop }, today)

  expect(merged.limits[shiftDay(today, 1)]).toBe(90)
  expect(merged.limits[today]).toBe(95)
  expect(dayTokens(merged, today)).toBe(140)
  expect(streak(merged, today)).toBe(4)
  expect(merged.best).toBe(4)
  expect(merged.skin).toBe('neon')
  expect(merged.earned?.['seria-3']).toBe(shiftDay(today, 5))
  // Without other computers nothing changes.
  expect(mergeDevices(own, {}, today)).toBe(own)

  // The server's answer loses this computer's own entry and anything malformed.
  const remote = parseDevices(JSON.stringify({ devices: { self0000: laptop, aaaa1111: laptop, bad00000: { limits: {} } } }), 'self0000')
  expect(Object.keys(remote)).toEqual(['aaaa1111'])
})

test('/pet-sync arguments', async () => {
  const key = 'ab'.repeat(16)
  expect(parseSync('kod')).toEqual({ kind: 'code' })
  expect(parseSync('kod https://crab.example.com#tok')).toEqual({ kind: 'code', url: 'https://crab.example.com', token: 'tok' })
  expect(parseSync(`dołącz https://crab.example.com/#${key}`)).toEqual({ kind: 'join', url: 'https://crab.example.com', key })
  expect(parseSync(`dolacz https://crab.example.com#${key}#tok`).kind).toBe('join')
  expect(parseSync('dolacz https://crab.example.com#short').kind).toBe('error')
  expect(parseSync(`dolacz http://evil.example#${key}`).kind).toBe('error')
  expect(parseSync('wyjdź').kind).toBe('leave')
  expect(parseSync('').kind).toBe('status')
})

test('achievements are earned once, from the merged data', async () => {
  const today = '2026-12-10'
  const data = addTokens(history(today, [3, 2, 1, 0]), today, usage(150_000, 0))
  const context = { today, isFirstToday: false, devices: 1, pets: 0 }
  const ids = newAchievements({ ...data, best: 4 }, context).map(a => a.id)

  expect(ids).toEqual(['pierwszy-dzien', 'seria-3', 'tokeny-100k'])
  expect(newAchievements({ ...data, best: 4, earned: { 'seria-3': today } }, context).map(a => a.id)).not.toContain('seria-3')
  expect(newAchievements(EMPTY, { ...context, devices: 2, pets: 10, isFirstToday: true }).map(a => a.id)).toEqual([
    'krol-dnia',
    'dwa-komputery',
    'glaskanie',
  ])
  expect(new Set(ACHIEVEMENTS.map(a => a.id)).size).toBe(ACHIEVEMENTS.length)
  expect(clean({ ...EMPTY, earned: { 'seria-3': today, 'ZŁE': today, x: 'wczoraj' }, pets: 3 })).toEqual({
    ...EMPTY,
    earned: { 'seria-3': today },
    pets: 3,
  })
})

test('the crab reacts to errors, commits and passing tests, and draws each reaction', async () => {
  expect(reactionFor('Edit', undefined, true)).toBe('oops')
  expect(reactionFor('Bash', 'git commit -m "x"', false)).toBe('party')
  expect(reactionFor('PowerShell', 'git -C repo commit -m x', false)).toBe('party')
  expect(reactionFor('Bash', 'npx pytest -q', false)).toBe('party')
  expect(reactionFor('Bash', 'git status', false)).toBe('none')
  expect(reactionFor('Read', undefined, false)).toBe('none')

  const skin = SKINS[0]!
  expect(petSvg(skin, 'happy', 100, false, 'idle', 'oops')).toContain('class="sweat"')
  expect(petSvg(skin, 'happy', 100, false, 'coding', 'party')).toContain('class="confetti"')
  expect(petSvg(skin, 'happy', 100, false, 'idle', 'love')).toContain('class="hearts"')
  expect(petSvg(skin, 'happy', 100, true, 'idle', 'love')).not.toContain('class="hearts"')

  const pictures = new Set((['none', 'oops', 'party', 'love'] as const).map(r => crabCells(skin, 'happy', 'idle', 2, r)))
  expect(pictures.size).toBe(4)
})

test('/pet-sync joins another computer: one streak, one leaderboard row', async ($, on) => {
  const store = new Map<string, unknown>()
  const server = new Map<string, unknown>()
  const sent: { url: string; method?: string; body?: string }[] = []
  const now = Date.UTC(2026, 11, 10, 12)
  const today = '2026-12-10'
  const key = 'ab'.repeat(16)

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
  on('http.fetch', (_, e) => {
    const method = e.init?.method ?? 'GET'
    sent.push({ url: e.url, method, body: typeof e.init?.body === 'string' ? e.init.body : undefined })
    const sync = /\/sync\/([0-9a-f]+)(?:\/([0-9a-f]+))?$/.exec(e.url)
    let text = '{"ok":true}'

    if (sync && method === 'PUT') {
      server.set(sync[2]!, JSON.parse(String(e.init?.body)))
    } else if (sync) {
      text = JSON.stringify({ devices: Object.fromEntries(server) })
    } else if (e.url.includes('/board')) {
      text = JSON.stringify({ today: [], week: [] })
    }

    return { value: { status: 200, ok: true, headers: {}, text } }
  })

  // The PC already uploaded: 3 days in a row, and today's tokens.
  server.set('1111111111111111', {
    personId: 'cafecafecafecafe',
    nick: 'Piotrek',
    limits: { [shiftDay(today, 3)]: 90, [shiftDay(today, 2)]: 95, [shiftDay(today, 1)]: 88 },
    tokens: { [today]: { used: 1000, cache: 0 } },
    best: 3,
    earned: {},
  })
  // This laptop has its own leaderboard membership and today's limit done.
  store.set('pet-v2', { ...addTokens(EMPTY, today, usage(500, 0)), limits: { [today]: 85 } })
  store.set('friends-v1', { url: 'https://crab.example.com', group: 'kraby', nick: 'Piotrek', id: '0000aaaa0000aaaa' })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const reply = await $.command.run({ command: 'pet-sync', args: `dolacz https://crab.example.com#${key}` } as Parameters<typeof $.command.run>[0])

  expect(reply.text).toContain('Wspólna seria: 4 dni')
  expect((store.get('friends-v1') as { id: string }).id).toBe('cafecafecafecafe')
  expect((store.get('sync-v1') as { key: string }).key).toBe(key)

  // This laptop uploaded its own history under the shared person id…
  const later = (globalThis as unknown as { setTimeout: (f: () => void, ms: number) => void }).setTimeout
  await new Promise<void>(resolve => later(resolve, 50))
  const mine = [...server.entries()].find(([id]) => id !== '1111111111111111')
  expect((mine?.[1] as { personId: string }).personId).toBe('cafecafecafecafe')
  expect((mine?.[1] as { tokens: Record<string, { used: number }> }).tokens[today]?.used).toBe(500)

  // …and the leaderboard got the two computers' tokens as one row.
  const score = sent.find(r => r.url.endsWith('/score'))
  expect(JSON.parse(score?.body ?? '{}')).toMatchObject({ id: 'cafecafecafecafe', streak: 4 })
  expect((JSON.parse(score?.body ?? '{}') as { days: Record<string, number> }).days[today]).toBe(1500)

  const ui = await $.ui.mount(desktopPane)
  expect(await ui.find({ type: 'Text', text: /Seria dzienna: 4 dni/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /Wspólna seria z 2 komputerów/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /Osiągnięcia \d+\/\d+/ })).toBeTruthy()
  await ui.unmount()
})

test('Klaudia: chosen and kept, drawn with her faces, poses and the shared props', async () => {
  expect(characterOf(clean({ limits: {}, skin: 'classic', best: 0 }))).toBe('crab')
  expect(clean({ limits: {}, skin: 'classic', best: 0, character: 'klaudia' }).character).toBe('klaudia')
  expect(clean({ limits: {}, skin: 'classic', best: 0, character: 'nope' }).character).toBe(undefined)
  expect(parseCharacter('Klaudia')).toBe('klaudia')
  expect(parseCharacter('krab')).toBe('crab')
  expect(parseCharacter('kot')).toBe(undefined)

  const skin = SKINS[0]!
  const dere = petSvg(skin, 'happy', 100, false, undefined, 'none', 'klaudia')
  expect(dere).toContain('class="crab klaudia"')
  expect(dere).toContain('class="tail-l"')
  expect(dere).toContain('class="claw-l"')
  // Hungry is tsun: arms crossed and the anger mark.
  const tsun = petSvg(skin, 'hungry', 100, false, 'idle', 'none', 'klaudia')
  expect(tsun).toContain('class="arms-crossed"')
  expect(tsun).toContain('class="anger"')
  // No streak is no reason to cry: she smiles a little, no tear.
  expect(petSvg(skin, 'sad', 100, false, 'idle', 'none', 'klaudia')).not.toContain('class="tear"')
  expect(petSvg(skin, 'happy', 100, false, 'idle', 'oops', 'klaudia')).toContain('class="anger"')

  // The props and her own glasses; the crab's beard stays off her.
  expect(petSvg(skin, 'happy', 100, false, 'thinking', 'none', 'klaudia')).toContain('class="glasses"')
  expect(petSvg(skin, 'happy', 100, false, 'coding', 'none', 'klaudia')).toContain('class="laptop"')
  expect(petSvg(skin, 'happy', 100, false, 'painting', 'none', 'klaudia')).toContain('class="beret"')
  const wizard = SKINS.find(s => s.id === 'wizard')!
  expect(petSvg(wizard, 'happy', 100, false, undefined, 'none', 'klaudia')).toContain('class="hat"')
  expect(petSvg(wizard, 'happy', 100, false, undefined, 'none', 'klaudia')).not.toContain('class="beard"')
  expect(petSvg(skin, 'happy', 64, true, undefined, 'none', 'klaudia')).not.toContain('class="lids"')

  // In pixels: her own picture, animated, one per mood and activity.
  const cells = crabCells(skin, 'happy', 'idle', 0, 'none', 'klaudia')
  expect(cells).not.toBe(crabCells(skin, 'happy', 'idle', 0))
  expect(crabCells(skin, 'happy', 'idle', 1, 'none', 'klaudia')).not.toBe(cells)
  const pictures = new Set(
    (['happy', 'hungry', 'sad'] as const).map(m => crabCells(skin, m, 'idle', 0, 'none', 'klaudia')).concat(
      (['thinking', 'coding', 'painting', 'planning'] as const).map(a => crabCells(skin, 'happy', a, 3, 'none', 'klaudia')),
    ),
  )
  expect(pictures.size).toBe(7)
  expect(new Set(SKINS.map(s => crabCells(s, 'happy', 'idle', 0, 'none', 'klaudia'))).size).toBe(SKINS.length)
})

test('/pet postac switches to Klaudia and the pane shows her', async ($, on) => {
  const store = new Map<string, unknown>()
  on('command.register', () => ({ value: { command: 'pet' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('store.get', (_, e) => ({ value: store.get(e.key) }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: undefined }
  })
  on('clock.now', () => ({ value: Date.UTC(2026, 11, 5, 12) }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000 }, rateLimits: [] } }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const bad = await $.command.run({ command: 'pet', args: 'postac kot' } as Parameters<typeof $.command.run>[0])
  expect(JSON.stringify(bad)).toContain('/pet postac klaudia')
  const reply = await $.command.run({ command: 'pet', args: 'postać Klaudia' } as Parameters<typeof $.command.run>[0])
  expect(JSON.stringify(reply)).toContain('Klaudia')

  const ui = await $.ui.mount(desktopPane)
  expect(await ui.find({ type: 'Text', text: /Zaczynamy nową serię/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /Wybrana/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /Postać/ })).toBeTruthy()
  await ui.unmount()
})
