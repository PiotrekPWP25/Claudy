import { expect, test } from 'claude-code/testing'

import {
  EMPTY,
  activityFor,
  addTokens,
  baseFor,
  clean,
  dayTokens,
  formatTokens,
  isUnlocked,
  mood,
  parseBoard,
  parseFriends,
  petSvg,
  recentTokens,
  recordLimit,
  shiftDay,
  SKINS,
  streak,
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

const desktopPane = {
  plugin: 'crab-pet',
  component: 'Pane',
  requestId: 'crab-pet',
  surface: 'desktop',
  props: { title: 'Claude Pet', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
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

  expect((await ui.find({ type: 'Text', text: /Seria limitów: 0 dni/ }))?.text).toContain('0 dni')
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
  expect(Object.keys(post).sort()).toEqual(['best', 'days', 'group', 'id', 'nick', 'streak', 'today'])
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
  expect(fileUrl(String.raw`C:\mods\crab-pet/../crab-pet-data/window/crab.html`)).toBe('file:///C:/mods/crab-pet-data/window/crab.html')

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
  expect(page && files.get(page)).toContain('<title>Claude Pet</title>')
  expect([...files.entries()].find(([k]) => unix(k).endsWith('/window/state.js'))?.[1]).toContain('window.crabState')
  // Whatever system runs the test: the first command opens the page, as an app window or in the browser.
  expect(spawned.length).toBe(1)
  expect(spawned[0]?.some(a => a.includes('file:///') && a.endsWith('/window/crab.html'))).toBe(true)
})
