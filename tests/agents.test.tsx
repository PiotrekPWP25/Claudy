import { expect, test } from 'claude-code/testing'

import { NO_AGENTS, agentRows, antigravitySpends, cleanAgents, collect, countNew, mergeAgent, parseAgents, type Spend } from '../hooks/agents.js'
import { shiftDay } from '../hooks/pet.js'

const TODAY = '2026-12-10'
const NOW = Date.UTC(2026, 11, 10, 12)
const AT = '2026-12-10T09:00:00Z'

const reply = (step: number, input: number, output: number, at = AT) =>
  JSON.stringify({ step_index: step, type: 'PLANNER_RESPONSE', created_at: at, input_tokens: input, cache_read_tokens: 9000, output_tokens: output, content: 'zażółć SEKRET-Z-ROZMOWY' })

const totals = (...spends: Spend[][]) => {
  const seen = new Map<string, Spend>()
  spends.forEach(s => collect(seen, s))
  const days: Record<string, number> = {}
  for (const { day, used } of seen.values()) days[day] = (days[day] ?? 0) + used
  return days
}

test('AntiGravity: input + output of each response once, by the day in Warsaw', async () => {
  const text = [reply(1, 100, 20), 'nie json "output_tokens"', '{"step_index":2,"type":"USER_INPUT"}', reply(3, 5, 5, '2026-12-10T23:30:00Z')].join('\n')

  expect(totals(antigravitySpends('a', text), antigravitySpends('a', text))).toEqual({ [TODAY]: 120, '2026-12-11': 10 })
  expect(totals(antigravitySpends('a', text), antigravitySpends('b', text))[TODAY]).toBe(240)
})

const spend = (step: number, used: number, day = TODAY, file = 'a'): Spend => ({ id: `${file}#${step}`, file, step, day, used })

test('each response counts once, also after agy shortens the log', async () => {
  const first = countNew({}, undefined, [spend(3, 50), spend(1, 100)])
  expect(first).toEqual({ days: { [TODAY]: 150 }, mark: { step: 3, day: TODAY, used: 50 } })
  expect(countNew(first.days, first.mark, [spend(1, 100), spend(3, 50)])).toEqual(first)
  // The start of the log is gone; the last response has grown, and a new one came.
  expect(countNew(first.days, first.mark, [spend(3, 60), spend(5, 7)])).toEqual({ days: { [TODAY]: 167 }, mark: { step: 5, day: TODAY, used: 7 } })
})

test('every log has its own mark, 30 days are kept, and a bad store is made safe', async () => {
  const old = shiftDay(TODAY, 40)
  const data = mergeAgent(NO_AGENTS, 'antigravity', [spend(1, 50), spend(1, 5, shiftDay(TODAY, 6), 'b'), spend(1, 7, shiftDay(TODAY, 7), 'c'), spend(1, 9, old, 'd')], TODAY)

  expect(agentRows(data, TODAY)).toMatchObject([{ id: 'antigravity', today: 50, week: 55 }])
  expect(Object.keys(data.logs)).toEqual(['a', 'b', 'c'])
  expect(mergeAgent(data, 'antigravity', [spend(1, 50), spend(1, 9, old, 'd')], TODAY)).toBe(data)
  expect(mergeAgent(data, 'antigravity', [spend(2, 20)], TODAY).days.antigravity?.[TODAY]).toBe(70)
  expect(cleanAgents(JSON.parse(JSON.stringify(data)))).toEqual(data)
  const mark = { step: 1, day: TODAY, used: 5 }
  expect(cleanAgents({ isOn: 'tak', days: { antigravity: { [TODAY]: 5, zly: 1, '2026-12-09': -2 }, inny: {} }, logs: { a: mark, b: { step: 'x' }, c: null } })).toEqual({ isOn: false, days: { antigravity: { [TODAY]: 5 } }, logs: { a: mark } })
  expect(cleanAgents(undefined)).toEqual(NO_AGENTS)
})

test('/pet-agenci arguments', async () => {
  expect(parseAgents('')).toEqual({ kind: 'show' })
  expect(parseAgents(' Włącz ')).toEqual({ kind: 'on' })
  expect(parseAgents('wylacz')).toEqual({ kind: 'off' })
  expect(parseAgents('cokolwiek').kind).toBe('error')
})

const PANE = {
  plugin: 'crab-pet',
  component: 'Pane',
  requestId: 'crab-pet',
  props: { title: 'Claudy', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

test('/pet-agenci: nothing is read before it is on; then new lines are added, and the leaderboard stays Claude alone', async ($, on) => {
  const store = new Map<string, unknown>()
  // On Windows the engine hands the hooks `C:\\h\\...` for `/h/...`.
  const plain = (path: unknown) => String(path).replace(/\\/g, '/').replace(/^[A-Za-z]:/, '')
  const bytes = (text: string) => new TextEncoder().encode(text)
  const log = '/h/.gemini/antigravity-cli/brain/c1/.system_generated/logs/transcript.jsonl'
  const broken = '/h/.gemini/antigravity-cli/brain/c0/.system_generated/logs/transcript.jsonl'
  const files = new Map<string, string>([
    // Listed first, and it cannot be read: the next one still is.
    [broken, `${reply(1, 1000, 0)}\n`],
    [log, `${reply(1, 100, 20)}\n${reply(2, 30, 0).slice(0, 40)}`],
    // The sign-in sits beside the logs' folder: it must never be opened.
    ['/h/.gemini/oauth_creds.json', 'SEKRET-LOGOWANIA'],
  ])
  const touched: string[] = []
  const opened: string[] = []
  const sent: string[] = []

  on('command.register', () => ({ value: { command: 'pet' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.toast', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('store.get', (_, e) => ({ value: store.get(e.key) }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: undefined }
  })
  on('clock.now', () => ({ value: NOW }))
  on('clock.sleep', () => ({ value: undefined }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000 }, rateLimits: [] } }))
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/h' : undefined }))
  on('http.fetch', (_, e) => {
    sent.push(String(e.init?.body ?? ''))
    return { value: { status: 200, ok: true, headers: {}, text: '{"today":[],"week":[]}' } }
  })
  on('fs.list', (_, e) => {
    const path = plain(e.path)
    touched.push(path)
    const names = new Set([...files.keys()].filter(f => f.startsWith(`${path}/`)).map(f => f.slice(path.length + 1).split('/')[0]!))
    return { value: [...names].map(name => ({ name, kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false })) }
  })
  on('fs.stat', (_, e) => {
    const text = files.get(plain(e.path))
    if (text === undefined) {
      throw new Error('ENOENT')
    }
    return { value: { kind: 'file' as const, size: bytes(text).length, mtimeMs: NOW, isLink: false } }
  })
  on('fs.read', (_, e) => {
    opened.push(plain(e.path))
    if (plain(e.path) === broken) {
      throw new Error('EBUSY')
    }
    const text = files.get(plain(e.path)) ?? ''
    if (e.as !== 'bytes') {
      return { value: text }
    }
    const from = e.offset ?? 0
    const part = bytes(text).subarray(from, from + (e.length ?? 1e9))
    return { value: { base64: btoa(String.fromCharCode(...part)) } }
  })

  const run = async (command: string, args: string) => (await $.command.run({ command, args } as Parameters<typeof $.command.run>[0])).text

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await run('pet-agenci', '')).toContain('/pet-agenci wlacz')
  expect(touched).toEqual([])

  const first = await run('pet-agenci', 'wlacz')
  expect(first).toContain('AntiGravity: dziś 120')

  // The half-written line is finished and one more comes: neither is lost or counted twice.
  files.set(log, `${[reply(1, 100, 20), reply(2, 30, 0), reply(3, 7, 0)].join('\n')}\n`)
  expect(await run('pet-agenci', '')).toContain('AntiGravity: dziś 157')

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Text', text: /AntiGravity: dziś 157/ })).toBeTruthy()
    await ui.unmount()
  }

  await run('pet-znajomi', 'dolacz https://crab.example.com#kraby Ja')
  expect(sent.some(body => body.includes('"days"'))).toBe(true)
  expect(sent.every(body => !body.includes('157'))).toBe(true)

  // Only the log is opened, and no text of it is kept, shown or sent.
  expect([...new Set(opened)]).toEqual([broken, log])
  expect(store.get('agents-v1')).toMatchObject({ isOn: true, days: { antigravity: { [TODAY]: 157 } } })
  expect(JSON.stringify([...store.values(), sent, first])).not.toContain('SEKRET')

  // Turned off in another session: this one stops reading, too.
  const on1 = store.get('agents-v1') as object
  store.set('agents-v1', { ...on1, isOn: false })
  const reads = opened.length
  files.set(log, `${files.get(log)}${reply(4, 9, 0)}\n`)
  await run('pet-agenci', '')
  expect(opened.length).toBe(reads)
  expect(await run('pet-agenci', '')).toContain('/pet-agenci wlacz')

  await run('pet-agenci', 'wlacz')
  expect(await run('pet-agenci', 'wylacz')).toContain('wyłączone')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /AntiGravity/ })).toBeFalsy()
  await ui.unmount()
})
