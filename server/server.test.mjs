import assert from 'node:assert/strict'
import { test } from 'node:test'

import { makeServer, openDb, shift } from './server.mjs'

async function start(token) {
  const server = makeServer({ db: openDb(':memory:'), token })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  const auth = token ? { authorization: `Bearer ${token}` } : {}
  const post = body =>
    fetch(`${base}/score`, { method: 'POST', headers: { 'content-type': 'text/plain', ...auth }, body: JSON.stringify(body) })
  const get = (group, today) => fetch(`${base}/board?group=${group}&today=${today}`, { headers: auth }).then(r => r.json())
  return { server, base, post, get }
}

const today = '2026-12-01'
const score = (id, nick, days, streak = 0, best = 0) => ({ group: 'kraby', id, nick, today, days, streak, best })

test('scores upsert, never go down, and rank by tokens', async t => {
  const { server, post, get } = await start()
  t.after(() => server.close())

  assert.equal((await post(score('aaaaaaaa', 'Ola', { [today]: 100, [shift(today, 2)]: 50 }, 3, 4))).status, 200)
  assert.equal((await post(score('bbbbbbbb', 'Piotrek', { [today]: 500 }, 1, 1))).status, 200)
  // A smaller count for the same day is ignored.
  await post(score('aaaaaaaa', 'Ola', { [today]: 20 }, 3, 4))
  // Another group is separate.
  await post({ ...score('cccccccc', 'Obcy', { [today]: 9999 }), group: 'inna' })

  const board = await get('kraby', today)
  assert.deepEqual(board.today.map(r => [r.nick, r.tokens]), [['Piotrek', 500], ['Ola', 100]])
  assert.deepEqual(board.week.map(r => [r.nick, r.tokens]), [['Piotrek', 500], ['Ola', 150]])
  assert.equal(board.today.find(r => r.nick === 'Ola').streak, 3)
})

test('the 5-hour count is stored on today, never goes down, and an old client sends none', async t => {
  const { server, post, get } = await start()
  t.after(() => server.close())

  await post({ ...score('aaaaaaaa', 'Ola', { [today]: 10 }), fives: 7 })
  await post({ ...score('aaaaaaaa', 'Ola', { [today]: 10 }), fives: 3 })
  await post(score('bbbbbbbb', 'Stary', { [today]: 5 }))

  const board = await get('kraby', today)
  assert.equal(board.today.find(r => r.nick === 'Ola').fives, 7)
  assert.equal(board.week.find(r => r.nick === 'Ola').fives, 7)
  assert.equal(board.today.find(r => r.nick === 'Stary').fives, 0)
})

test('a database made before the 5-hour count gets its column', async () => {
  const { DatabaseSync } = await import('node:sqlite')
  const { mkdtempSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const dir = mkdtempSync(join(tmpdir(), 'claudy-'))
  const file = join(dir, 'old.db')

  try {
    const old = new DatabaseSync(file)
    old.exec(`CREATE TABLE scores (grp TEXT NOT NULL, id TEXT NOT NULL, nick TEXT NOT NULL, day TEXT NOT NULL,
      tokens INTEGER NOT NULL DEFAULT 0, streak INTEGER, best INTEGER, updated_at TEXT NOT NULL, PRIMARY KEY (grp, id, day))`)
    old.close()
    const db = openDb(file)
    assert.ok(db.prepare('PRAGMA table_info(scores)').all().some(c => c.name === 'fives'))
    db.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a streak not updated since before yesterday reads as broken', async t => {
  const { server, post, get } = await start()
  t.after(() => server.close())

  await post({ ...score('aaaaaaaa', 'Ola', { [shift(today, 3)]: 10 }, 5, 5), today: shift(today, 3) })
  const board = await get('kraby', today)
  assert.equal(board.week[0].streak, 0)
  assert.equal(board.week[0].best, 5)
  assert.equal(board.today.length, 0)
})

test('bad input and a wrong token are refused', async t => {
  const { server, base, post } = await start('sekret')
  t.after(() => server.close())

  assert.equal((await fetch(`${base}/board?group=kraby&today=${today}`)).status, 401)
  assert.equal((await post(score('NOT-HEX', 'Ola', {}))).status, 400)
  assert.equal((await post({ ...score('aaaaaaaa', '', {}) })).status, 400)
  assert.equal((await post(score('aaaaaaaa', 'Ola', { [today]: 1 }))).status, 200)
  assert.equal((await fetch(`${base}/health`)).status, 200)
})

test('schema.sql is the schema the server creates', async () => {
  const { readFileSync } = await import('node:fs')
  const { SCHEMA } = await import('./server.mjs')
  assert.equal(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8').replace(/\r\n/g, '\n'), SCHEMA)
})

test('sync keeps each device of one person and cleans what it stores', async t => {
  const { server, base } = await start('sekret')
  t.after(() => server.close())
  const key = 'a'.repeat(32)
  const headers = { authorization: 'Bearer sekret', 'content-type': 'text/plain' }
  const put = (device, body) => fetch(`${base}/sync/${key}/${device}`, { method: 'PUT', headers, body: JSON.stringify(body) })

  const pc = { personId: 'cafecafe', nick: 'Piotrek', limits: { [today]: 85, bad: 5 }, tokens: { [today]: { used: 10, cache: 2 } }, best: 4, earned: { 'seria-3': today, 'ZŁE ID': today } }
  assert.equal((await put('11111111', pc)).status, 200)
  assert.equal((await put('22222222', { ...pc, limits: { [shift(today, 1)]: 90 }, tokens: {} })).status, 200)
  assert.equal((await put('NOT-HEX', pc)).status, 400)
  assert.equal((await put('33333333', { limits: {} })).status, 400)
  assert.equal((await fetch(`${base}/sync/${key}`)).status, 401)

  const got = await fetch(`${base}/sync/${key}`, { headers }).then(r => r.json())
  assert.deepEqual(Object.keys(got.devices).sort(), ['11111111', '22222222'])
  assert.deepEqual(got.devices['11111111'].limits, { [today]: 85 })
  assert.deepEqual(got.devices['11111111'].earned, { 'seria-3': today })
  assert.equal(got.devices['22222222'].limits[shift(today, 1)], 90)

  // Another key sees nothing.
  const other = await fetch(`${base}/sync/${'b'.repeat(32)}`, { headers }).then(r => r.json())
  assert.deepEqual(other.devices, {})

  // A body over 64 KB is refused.
  const big = await put('44444444', { ...pc, nick: 'x'.repeat(70 * 1024) }).catch(() => ({ status: 413 }))
  assert.equal(big.status, 413)
})

test('history lists every day newest first, CSV exports it, and the page is served', async t => {
  const { server, base, post } = await start()
  t.after(() => server.close())

  await post(score('aaaaaaaa', 'Ola', { [today]: 100, [shift(today, 1)]: 300 }, 2, 2))
  await post(score('bbbbbbbb', '=Piotrek, "P"', { [today]: 500, [shift(today, 1)]: 10 }, 1, 1))

  const q = `group=kraby&from=${shift(today, 6)}&to=${today}`
  const got = await fetch(`${base}/history?${q}`).then(r => r.json())
  assert.deepEqual(got.days.map(d => d.day), [today, shift(today, 1)])
  assert.deepEqual(got.days[0].rows.map(r => r.tokens), [500, 100])
  assert.equal(got.days[1].rows[0].nick, 'Ola')

  const csv = await fetch(`${base}/export.csv?${q}`)
  assert.match(csv.headers.get('content-type'), /text\/csv/)
  const text = await csv.text()
  const lines = text.replace(/^\uFEFF/, '').trim().split('\r\n')
  assert.equal(lines[0], 'dzien,miejsce,nick,tokeny,seria')
  // A nick that starts a formula is defused and quoted.
  assert.equal(lines[1], `${today},1,"'=Piotrek, ""P""",500,1`)
  assert.equal(lines.length, 5)

  assert.equal((await fetch(`${base}/history?group=kraby&from=${shift(today, 100)}&to=${today}`)).status, 400)
  assert.equal((await fetch(`${base}/history?group=kraby&from=${today}&to=${shift(today, 1)}`)).status, 400)

  const page = await fetch(`${base}/`)
  assert.equal(page.status, 200)
  assert.match(page.headers.get('content-type'), /text\/html/)
  assert.match(await page.text(), /Claudy/)
})

test('history and export need the token when the server has one', async t => {
  const { server, base } = await start('sekret')
  t.after(() => server.close())
  const q = `group=kraby&from=${today}&to=${today}`

  assert.equal((await fetch(`${base}/history?${q}`)).status, 401)
  assert.equal((await fetch(`${base}/export.csv?${q}`)).status, 401)
  assert.equal((await fetch(`${base}/history?${q}`, { headers: { authorization: 'Bearer sekret' } })).status, 200)
  // The page itself holds no data, so it needs no token.
  assert.equal((await fetch(`${base}/`)).status, 200)
})

test('rows of one nick from several ids are one person: the highest count, not the sum', async t => {
  const { server, base, post, get } = await start()
  t.after(() => server.close())

  // The laptop from before /pet-sync, then the shared id that already holds both computers' tokens.
  await post(score('aaaaaaaa', 'piotrekpwp', { [today]: 300, [shift(today, 1)]: 50 }, 1, 2))
  await post(score('bbbbbbbb', 'PiotrekPWP ', { [today]: 800 }, 2, 2))
  await post(score('cccccccc', 'Ola', { [today]: 500 }, 1, 1))

  const b = await get('kraby', today)
  assert.deepEqual(b.today.map(r => [r.nick, r.tokens, r.streak]), [['PiotrekPWP', 800, 2], ['Ola', 500, 1]])
  assert.deepEqual(b.week.map(r => [r.nick.trim(), r.tokens]), [['PiotrekPWP', 850], ['Ola', 500]])

  const h = await fetch(`${base}/history?group=kraby&from=${shift(today, 6)}&to=${today}`).then(r => r.json())
  assert.deepEqual(h.days[0].rows.map(r => r.tokens), [800, 500])
  assert.deepEqual(h.days[1].rows.map(r => [r.nick, r.tokens]), [['piotrekpwp', 50]])
})
