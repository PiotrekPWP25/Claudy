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
