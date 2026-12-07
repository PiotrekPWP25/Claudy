// Claudy: serwer rankingu znajomych. Node 22.13+ (wbudowane node:http i node:sqlite), zero zależności.
//
//   POST /score  { group, id, nick, today, days: { "YYYY-MM-DD": tokeny }, streak, best, fives? }
//   GET  /board?group=X&today=YYYY-MM-DD  →  { today: [...], week: [...] }  (wiersz: { id, nick, tokens, streak, best, fives })
//   PUT  /sync/<klucz>/<urządzenie>  { limits, tokens, best, personId, nick?, earned?, maxed?, fivesOld?, foldedUntil? }  (seria jednej osoby na wielu komputerach)
//   GET  /sync/<klucz>  →  { devices: { <urządzenie>: dane } }
//   GET  /health →  { ok: true }
//   GET  /       →  strona z rankingiem (public/index.html); grupa i token z adresu: https://serwer/#grupa#token
//   GET  /history?group=X&from=YYYY-MM-DD&to=YYYY-MM-DD  →  { days: [{ day, rows: [...] }] }  (max 93 dni, najnowszy pierwszy)
//   GET  /export.csv?group=X&from=…&to=…  →  ranking każdego dnia jako CSV (dzień, miejsce, nick, tokeny, seria)
//
// Zmienne: PORT (8787), CLAUDY_DB (./claudy.db, ":memory:" w testach), CLAUDY_TOKEN (opcjonalny: wymagany Bearer).

import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'

const DAY = /^\d{4}-\d{2}-\d{2}$/
const ID = /^[0-9a-f]{8,32}$/
const MAX_BODY = 8 * 1024
const MAX_SYNC_BODY = 64 * 1024
const SYNC_KEY = /^[0-9a-f]{32}$/
const MAX_SYNC_DAYS = 400
const RATE_PER_MIN = 30
const MAX_HISTORY_DAYS = 93

const count = value => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.min(Math.round(value), 1e12) : 0)

/** The key `n` days before `key`. */
export function shift(key, n) {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10)
}

/** The database's one table; the same text is in schema.sql. */
export const SCHEMA = `CREATE TABLE IF NOT EXISTS scores (
  grp        TEXT    NOT NULL,           -- kod grupy
  id         TEXT    NOT NULL,           -- losowe id komputera (hex)
  nick       TEXT    NOT NULL,
  day        TEXT    NOT NULL,           -- YYYY-MM-DD (Europe/Warsaw)
  tokens     INTEGER NOT NULL DEFAULT 0, -- input + output tego dnia
  streak     INTEGER,                    -- seria limitów 5h (tylko w wierszu z dzisiejszym dniem)
  best       INTEGER,                    -- rekord serii
  updated_at TEXT    NOT NULL,
  fives      INTEGER,                    -- licznik okien 5h wyciśniętych na 80% (tylko w wierszu z dzisiejszym dniem)
  PRIMARY KEY (grp, id, day)
);

CREATE TABLE IF NOT EXISTS devices (
  key        TEXT NOT NULL,              -- osobisty klucz synchronizacji (32 znaki hex)
  device     TEXT NOT NULL,              -- losowe id komputera (hex)
  data       TEXT NOT NULL,              -- JSON: limity, tokeny, rekord, osiągnięcia tego komputera
  updated_at TEXT NOT NULL,
  PRIMARY KEY (key, device)
);
`

/** Opens the database file, creating it and the table when they are missing. */
export function openDb(file) {
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA journal_mode = WAL;\n${SCHEMA}`)

  // A database made before the 5-hour count gets its column here.
  if (!db.prepare('PRAGMA table_info(scores)').all().some(c => c.name === 'fives')) {
    db.exec('ALTER TABLE scores ADD COLUMN fives INTEGER')
  }

  return db
}

/** Stores one upload; returns an error text or undefined. */
export function saveScore(db, body) {
  if (typeof body !== 'object' || body === null) {
    return 'zły JSON'
  }

  const group = typeof body.group === 'string' ? body.group.slice(0, 40) : ''
  const id = typeof body.id === 'string' ? body.id : ''
  const nick = typeof body.nick === 'string' ? body.nick.trim().slice(0, 20) : ''
  const today = typeof body.today === 'string' ? body.today : ''

  if (!group || !ID.test(id) || !nick || !DAY.test(today) || typeof body.days !== 'object' || body.days === null) {
    return 'brak pól'
  }

  const now = new Date().toISOString()
  // Never lower a day's tokens; the streak and record are only current on today's row.
  const upsert = db.prepare(`
    INSERT INTO scores (grp, id, nick, day, tokens, streak, best, updated_at, fives) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (grp, id, day) DO UPDATE SET
      nick = excluded.nick,
      tokens = MAX(scores.tokens, excluded.tokens),
      streak = COALESCE(excluded.streak, scores.streak),
      best = COALESCE(excluded.best, scores.best),
      fives = MAX(COALESCE(scores.fives, 0), COALESCE(excluded.fives, scores.fives, 0)),
      updated_at = excluded.updated_at`)
  // The 5-hour count only grows; an older client sends none.
  const fives = typeof body.fives === 'number' ? count(body.fives) : null

  db.exec('BEGIN')
  try {
    // Only the 7 days ending the sender's today.
    for (let i = 0; i < 7; i += 1) {
      const day = shift(today, i)
      const isToday = i === 0

      if (!(day in body.days) && !isToday) {
        continue
      }

      const tokens = count(body.days[day])

      if (tokens === 0 && !isToday) {
        continue
      }

      upsert.run(group, id, nick, day, tokens, isToday ? count(body.streak) : null, isToday ? count(body.best) : null, now, isToday ? fives : null)
    }
    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }

  return undefined
}

/** Keeps only well-formed days from a { "YYYY-MM-DD": value } map, newest MAX_SYNC_DAYS. */
function days(map, value) {
  if (typeof map !== 'object' || map === null || Array.isArray(map)) {
    return {}
  }

  const out = {}
  const keys = Object.keys(map).filter(k => DAY.test(k)).sort().slice(-MAX_SYNC_DAYS)

  for (const k of keys) {
    const v = value(map[k])

    if (v !== undefined) {
      out[k] = v
    }
  }

  return out
}

/** The cleaned copy of one device's upload, or an error text. */
export function cleanDevice(body) {
  if (typeof body !== 'object' || body === null) {
    return 'zły JSON'
  }

  const personId = typeof body.personId === 'string' && ID.test(body.personId) ? body.personId : ''

  if (!personId) {
    return 'brak personId'
  }

  const data = {
    personId,
    limits: days(body.limits, v => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : undefined)),
    tokens: days(body.tokens, v =>
      typeof v === 'object' && v !== null ? { used: count(v.used), cache: count(v.cache) } : undefined,
    ),
    earned: Object.fromEntries(
      Object.entries(typeof body.earned === 'object' && body.earned !== null ? body.earned : {})
        .filter(([id, day]) => /^[a-z0-9-]{1,30}$/.test(id) && typeof day === 'string' && DAY.test(day))
        .slice(0, 100),
    ),
    best: count(body.best),
  }

  // The 5-hour count: maxed windows by id (at most 400), plus the old ones already folded into a number.
  const WINDOW = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/

  if (Array.isArray(body.maxed)) {
    data.maxed = [...new Set(body.maxed.filter(k => typeof k === 'string' && WINDOW.test(k)))].sort().slice(-400)
  }

  if (count(body.fivesOld) > 0) {
    data.fivesOld = count(body.fivesOld)
  }

  if (typeof body.foldedUntil === 'string' && WINDOW.test(body.foldedUntil)) {
    data.foldedUntil = body.foldedUntil
  }

  if (typeof body.nick === 'string' && body.nick.trim()) {
    data.nick = body.nick.trim().slice(0, 20)
  }

  return data
}

/** Stores one device's data under a sync key. */
export function saveDevice(db, key, device, body) {
  const data = cleanDevice(body)

  if (typeof data === 'string') {
    return data
  }

  db.prepare(
    `INSERT INTO devices (key, device, data, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (key, device) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
  ).run(key, device, JSON.stringify(data), new Date().toISOString())
  return undefined
}

/** Every device's data under a sync key. */
export function devices(db, key) {
  const out = {}

  for (const r of db.prepare('SELECT device, data FROM devices WHERE key = ?').all(key)) {
    out[r.device] = JSON.parse(r.data)
  }

  return out
}

/** One person in a group: the same nick, whatever its case or spaces. */
export const personOf = nick => nick.trim().toLocaleLowerCase('pl')

/**
 * One row per person and day: rows of one nick from several ids (a computer from before /pet-sync,
 * a second computer) are one person. A day's tokens are the highest of them, not the sum: a synced id
 * already sends every computer's tokens, and an id from before the sync holds a part of the same ones.
 * Streak, record and the 5-hour count are the highest too; the id and spelling are the biggest row's.
 */
export function mergeByNick(rows) {
  const merged = new Map()

  for (const r of rows) {
    const key = `${personOf(r.nick)}\n${r.day}`
    const m = merged.get(key)

    if (m === undefined) {
      merged.set(key, { ...r })
      continue
    }

    if (r.tokens > m.tokens) {
      m.id = r.id
      m.nick = r.nick
      m.tokens = r.tokens
    }

    for (const field of ['streak', 'best', 'fives']) {
      if (r[field] !== null && r[field] !== undefined) {
        m[field] = Math.max(m[field] ?? 0, r[field])
      }
    }
  }

  return [...merged.values()]
}

/** The group's leaderboards for `today` and the 7 days ending it, most tokens first. */
export function board(db, group, today) {
  const rows = mergeByNick(
    db
      .prepare('SELECT id, nick, day, tokens, streak, best, fives FROM scores WHERE grp = ? AND day BETWEEN ? AND ? ORDER BY day')
      .all(group, shift(today, 6), today),
  )
  const people = new Map()

  for (const r of rows) {
    const p = people.get(personOf(r.nick)) ?? { id: r.id, nick: r.nick, today: 0, week: 0, streak: 0, best: 0, fives: 0, lastDay: '' }
    // The 5-hour count never goes down, so the highest reported is the current one.
    p.fives = Math.max(p.fives, r.fives ?? 0)
    p.week += r.tokens

    if (r.day === today) {
      p.today = r.tokens
    }

    // Rows come oldest first: the newest day wins nick, streak and record.
    p.lastDay = r.day
    p.id = r.id
    p.nick = r.nick
    p.streak = r.streak ?? p.streak
    p.best = r.best ?? p.best
    people.set(personOf(r.nick), p)
  }

  const list = [...people.values()]
  // A streak whose newest day is older than yesterday has broken since.
  const row = (p, tokens) => ({ id: p.id, nick: p.nick, tokens, streak: p.lastDay >= shift(today, 1) ? p.streak : 0, best: p.best, fives: p.fives })
  const byTokens = (a, b) => b.tokens - a.tokens

  return {
    today: list.filter(p => p.lastDay === today).map(p => row(p, p.today)).sort(byTokens),
    week: list.map(p => row(p, p.week)).sort(byTokens),
  }
}

/** Days between `from` and `to`, both included; 0 when `to` is before `from`. */
function span(from, to) {
  const ms = Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)
  return ms < 0 ? 0 : Math.round(ms / 86400000) + 1
}

/** Each day's ranking in the group between `from` and `to`, newest day first, most tokens first. */
export function history(db, group, from, to) {
  const rows = mergeByNick(
    db
      .prepare(
        `SELECT id, nick, day, tokens, COALESCE(streak, 0) AS streak FROM scores
         WHERE grp = ? AND day BETWEEN ? AND ? AND tokens > 0`,
      )
      .all(group, from, to),
  ).sort((a, b) => (a.day === b.day ? b.tokens - a.tokens : a.day < b.day ? 1 : -1))
  const days = []

  for (const r of rows) {
    if (days.at(-1)?.day !== r.day) {
      days.push({ day: r.day, rows: [] })
    }

    days.at(-1).rows.push({ id: r.id, nick: r.nick, tokens: r.tokens, streak: r.streak })
  }

  return { days }
}

/** A CSV field: quoted when it holds a comma, quote or line break; a leading = + - @ is defused for spreadsheets. */
function csvField(value) {
  let text = String(value)

  if (/^[=+\-@]/.test(text)) {
    text = `'${text}`
  }

  return /[",\r\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** The history as CSV, one row per person per day; starts with a BOM so Excel reads Polish letters. */
export function historyCsv(result) {
  const lines = ['dzien,miejsce,nick,tokeny,seria']

  for (const { day, rows } of result.days) {
    rows.forEach((r, i) => lines.push([day, i + 1, r.nick, r.tokens, r.streak].map(csvField).join(',')))
  }

  return `﻿${lines.join('\r\n')}\r\n`
}

/** The leaderboard page, read once; the server still answers its API without it. */
function loadPage() {
  try {
    return readFileSync(new URL('./public/index.html', import.meta.url))
  } catch {
    return undefined
  }
}

export function makeServer({ db, token, page = loadPage() }) {
  const hits = new Map()

  const send = (res, status, value) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify(value))
  }

  return createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x')

    if (req.method === 'GET' && url.pathname === '/health') {
      return send(res, 200, { ok: true })
    }

    // The page holds no data: the group and token stay in the address's #fragment, read by the page.
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html') && page !== undefined) {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-cache',
        'content-security-policy':
          "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        'referrer-policy': 'no-referrer',
      })
      return res.end(page)
    }

    // At most RATE_PER_MIN requests a minute from one address.
    const ip = req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() || req.socket.remoteAddress || '?'
    const minute = Math.floor(Date.now() / 60000)
    const hit = hits.get(ip)
    const n = hit && hit.minute === minute ? hit.n + 1 : 1
    hits.set(ip, { minute, n })

    if (hits.size > 10000) {
      hits.clear()
    }

    if (n > RATE_PER_MIN) {
      return send(res, 429, { error: 'za dużo żądań' })
    }

    if (token && req.headers.authorization !== `Bearer ${token}`) {
      return send(res, 401, { error: 'zły token' })
    }

    if (req.method === 'GET' && url.pathname === '/board') {
      const group = url.searchParams.get('group') ?? ''
      const today = url.searchParams.get('today') ?? ''

      if (!group || !DAY.test(today)) {
        return send(res, 400, { error: 'brak group/today' })
      }

      return send(res, 200, board(db, group.slice(0, 40), today))
    }

    if (req.method === 'GET' && (url.pathname === '/history' || url.pathname === '/export.csv')) {
      const group = url.searchParams.get('group') ?? ''
      const from = url.searchParams.get('from') ?? ''
      const to = url.searchParams.get('to') ?? ''

      if (!group || !DAY.test(from) || !DAY.test(to)) {
        return send(res, 400, { error: 'brak group/from/to' })
      }

      const days = span(from, to)

      if (days === 0 || days > MAX_HISTORY_DAYS) {
        return send(res, 400, { error: `zakres od 1 do ${MAX_HISTORY_DAYS} dni` })
      }

      const result = history(db, group.slice(0, 40), from, to)

      if (url.pathname === '/history') {
        return send(res, 200, result)
      }

      const name = `claudy-${group.slice(0, 40).replace(/[^a-zA-Z0-9_-]/g, '_')}-${from}-${to}.csv`
      res.writeHead(200, {
        'content-type': 'text/csv; charset=utf-8',
        'cache-control': 'no-store',
        'content-disposition': `attachment; filename="${name}"`,
      })
      return res.end(historyCsv(result))
    }

    // Reads a JSON body of at most `limit` bytes, then calls `done` with it.
    const readJson = (limit, done) => {
      let size = 0
      const parts = []

      req.on('data', part => {
        size += part.length

        if (size > limit) {
          send(res, 413, { error: 'za duże' })
          req.destroy()
          return
        }

        parts.push(part)
      })
      req.on('end', () => {
        if (res.headersSent) {
          return
        }

        let body

        try {
          body = JSON.parse(Buffer.concat(parts).toString('utf8'))
        } catch {
          return send(res, 400, { error: 'zły JSON' })
        }

        const error = done(body)
        return error ? send(res, 400, { error }) : send(res, 200, { ok: true })
      })
    }

    if (req.method === 'POST' && url.pathname === '/score') {
      return readJson(MAX_BODY, body => saveScore(db, body))
    }

    const sync = /^\/sync\/([^/]+)(?:\/([^/]+))?$/.exec(url.pathname)

    if (sync) {
      const [, key, device] = sync

      if (!SYNC_KEY.test(key) || (device !== undefined && !ID.test(device))) {
        return send(res, 400, { error: 'zły klucz' })
      }

      if (req.method === 'GET' && device === undefined) {
        return send(res, 200, { devices: devices(db, key) })
      }

      if (req.method === 'PUT' && device !== undefined) {
        return readJson(MAX_SYNC_BODY, body => saveDevice(db, key, device, body))
      }
    }

    send(res, 404, { error: 'nie ma' })
  })
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href && process.argv.includes('--init')) {
  // `node server.mjs --init`: only create the database file and its table, then exit.
  const file = process.env.CLAUDY_DB ?? 'claudy.db'
  openDb(file).close()
  console.log(`🦀 baza gotowa: ${file}`)
} else if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.env.PORT ?? 8787)
  const server = makeServer({ db: openDb(process.env.CLAUDY_DB ?? 'claudy.db'), token: process.env.CLAUDY_TOKEN || undefined })
  server.listen(port, () => console.log(`🦀 Claudy ranking na :${port}${process.env.CLAUDY_TOKEN ? ' (z tokenem)' : ''}`))
}
