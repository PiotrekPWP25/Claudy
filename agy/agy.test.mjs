import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { makeServer, openDb } from '../server/server.mjs'

const repo = path.join(import.meta.dirname, '..')
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date())

/** One computer: an empty home (with a space) and the plugin's scripts, run as agy runs them. */
function computer(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'claudy agy '))
  t.after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }))
  const at = name => path.join(home, '.claudy', name)
  const put = (name, value) => {
    fs.mkdirSync(path.dirname(at(name)), { recursive: true })
    fs.writeFileSync(at(name), typeof value === 'string' ? value : JSON.stringify(value))
  }
  const json = name => JSON.parse(fs.readFileSync(at(name), 'utf8'))
  const run = (script, input, ...args) =>
    new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [`agy/${script}`, ...args], { cwd: repo, env: { ...process.env, HOME: home, USERPROFILE: home } })
      let out = ''
      let err = ''
      child.stdout.on('data', d => (out += d))
      child.stderr.on('data', d => (err += d))
      child.on('close', code => (code === 0 ? resolve(out) : reject(new Error(err))))
      child.stdin.end(typeof input === 'string' ? input : JSON.stringify(input))
    })
  const line = async status => {
    const raw = await run('statusline.mjs', typeof status === 'string' ? status : { terminal_width: 120, ...status })
    const text = raw.replace(/\x1b\[[0-9;]*m/g, '')
    return { raw, text, height: text.trimEnd().split('\n').length }
  }
  const hook = async (lastUserInput, invocationNum = 0) => JSON.parse(await run('pet.mjs', { lastUserInput, invocationNum }))
  const pet = async input => (await hook(input)).injectSteps[0].errorMessage.userMessage
  const settings = path.join(home, '.gemini/antigravity-cli/settings.json')
  fs.mkdirSync(path.dirname(settings), { recursive: true })
  fs.writeFileSync(settings, '{"model":"x"}')
  return { home, at, put, json, run, line, hook, pet, settings: () => JSON.parse(fs.readFileSync(settings, 'utf8')) }
}

test('the crab is as tall in every state; the e-mail is not shown or kept', async t => {
  const c = computer(t)
  const shown = await Promise.all(['idle', 'working', 'tool_use', 'reviewing', 'error', 'nowy-stan'].map(agent_state => c.line({ agent_state })))
  assert.equal(new Set(shown.map(s => s.height)).size, 1)
  assert.ok(shown[0].height <= 9)
  const out = await c.line({ agent_state: 'tool_use', email: 'ktos@example.com', context_window: { used_percentage: 14.24 }, quota: { a: { remaining_fraction: 0.9 }, b: { remaining_fraction: 0.42 } } })
  assert.match(out.text, /Używa narzędzia[\s\S]*Kontekst: 14%[\s\S]*zostało 42%/)
  assert.doesNotMatch(out.raw + fs.readFileSync(c.at('limits.json'), 'utf8'), /example\.com/)
})

test('a narrow terminal gets one line, and broken input still a crab', async t => {
  const c = computer(t)
  assert.equal((await c.line({ terminal_width: 50 })).height, 1)
  for (const bad of ['', 'nie json', 'null', '{"quota":null,"context_window":null}']) assert.match((await c.line(bad)).text, /Odpoczywa/)
  c.put('limits.json', 'nie json')
  c.put('pet.json', '[')
  assert.match((await c.line({})).text, /Odpoczywa/)
})

test('without Claude Code: the limit makes a streak, the log makes tokens, both an achievement', async t => {
  const c = computer(t)
  const quota = left => ({ quota: { 'gemini-weekly': { remaining_fraction: left, reset_in_seconds: 300000 } } })
  await c.line(quota(0.9))
  assert.match((await c.line(quota(0.77))).text, /Seria: 1 dzień[\s\S]*Dziś: 91\/80%/)

  const log = path.join(c.home, 'log.jsonl')
  const row = (step_index, input_tokens) => JSON.stringify({ step_index, created_at: new Date().toISOString(), input_tokens, output_tokens: 5, content: 'tajne' })
  const stop = () => c.run('stop.mjs', { conversationId: 'abc-1', transcriptPath: log })
  fs.writeFileSync(log, `${row(1, 100_000)}\n${row(1, 100_000)}\n`)
  assert.equal(await stop(), '{}')
  assert.deepEqual(c.json('tokens/abc-1.json').days, { [today]: 100_005 })
  // agy may shorten the log: what is new still counts, once.
  fs.writeFileSync(log, `${row(9, 10)}\n`)
  await stop()
  await stop()
  assert.deepEqual(c.json('tokens/abc-1.json').days, { [today]: 100_020 })
  assert.deepEqual(Object.keys(c.json('pet.json').earned).sort(), ['pierwszy-dzien', 'tokeny-100k'])
  assert.match((await c.line({})).text, /Nowe osiągnięcie/)

  const panel = await c.pet('/pet')
  assert.match(panel, /Seria: 1[\s\S]*Dziś: 91\/80%[\s\S]*dziś 100 tys\.[\s\S]*Osiągnięcia: 2\/13/)
  assert.doesNotMatch(panel, /Claude Code/)
  for (const f of fs.readdirSync(c.at(''), { recursive: true }).filter(f => f.endsWith('.json'))) assert.doesNotMatch(fs.readFileSync(c.at(f), 'utf8'), /tajne/)
})

test('/pet answers, ends the turn, and moves the crab in once', async t => {
  const c = computer(t)
  const out = await c.hook('/claudy:pet')
  assert.equal(out.terminationBehavior, 'terminate')
  assert.match(out.injectSteps[0].errorMessage.userMessage, /zamieszkał[\s\S]*Seria: 0/)
  assert.match(c.settings().statusLine.command, /claudy.*\/agy\/statusline\.mjs/i)
  assert.equal(c.settings().model, 'x')
  assert.doesNotMatch(await c.pet('/pet'), /zamieszkał/)
  assert.match(await c.pet('/pet-agy wylacz'), /schowany/)
  assert.deepEqual(c.settings(), { model: 'x' })
  // Once put away, it does not come back by itself.
  await c.pet('/pet')
  assert.deepEqual(c.settings(), { model: 'x' })
  await c.pet('/pet-agy wlacz')
  assert.ok(c.settings().statusLine)
})

test('looks, petting and test mode', async t => {
  const c = computer(t)
  await c.pet('/claudy:pet-kolor niebieski')
  await c.pet('/pet-klaudia')
  assert.equal(c.json('pet.json').color, 'blue')
  assert.equal(c.json('pet.json').character, 'klaudia')
  const klaudia = await c.line({})
  assert.ok(klaudia.height <= 14, String(klaudia.height))
  await c.pet('/pet postać krab')
  assert.equal(c.json('pet.json').character, 'crab')

  // A skin the record has not unlocked stays locked, except in test mode.
  await c.pet('/pet skin wizard')
  assert.match(await c.pet('/pet'), /skin Zielony/)
  await c.pet('/pet-test')
  await c.pet('/pet-skin wizard')
  assert.match(await c.pet('/pet'), /skin Mag/)
  await c.pet('/pet-test')
  assert.match(await c.pet('/pet'), /skin Zielony/)

  await c.pet('/pet poglaszcz')
  assert.equal(c.json('pet.json').pets, 1)
  assert.match((await c.line({})).text, /mruczy/)
})

test('a list is in the conversation; the crab points there and is not upset', async t => {
  const c = computer(t)
  const { height } = await c.line({ agent_state: 'working' })
  assert.match(await c.pet('/pet kolor'), /Szary/)
  for (const agent_state of ['idle', 'error']) {
    const s = await c.line({ agent_state })
    assert.match(s.text, /w rozmowie/)
    assert.doesNotMatch(s.text, /Szary|nie wyszło/)
    assert.equal(s.height, height)
  }
  assert.doesNotMatch((await c.line({ agent_state: 'working' })).text, /w rozmowie/)
  c.put('pet.json', { ...c.json('pet.json'), saidAt: Date.now() - 60_000 })
  assert.match((await c.line({ agent_state: 'error' })).text, /nie wyszło/)
})

test('the plugin brings a command for every name, and the hook answers each', async t => {
  const c = computer(t)
  const source = fs.readFileSync(path.join(repo, 'hooks/agy.ts'), 'utf8')
  const known = [...source.matchAll(/\{ name: '(pet[a-z-]*)', does: '[^']*', hint: '([^']*)'/g)].map(m => [m[1], m[2]])
  const manifest = JSON.parse(fs.readFileSync(path.join(repo, 'plugin.json'), 'utf8'))
  // Only the default folder gives clean names in agy's menu.
  assert.equal(manifest.skills, undefined)
  const skills = path.join(repo, 'skills')
  assert.deepEqual(fs.readdirSync(skills).sort(), known.map(k => k[0]).sort())
  for (const [name, hint] of known) {
    const text = fs.readFileSync(path.join(skills, name, 'SKILL.md'), 'utf8')
    assert.ok(text.startsWith(`---\ndescription: ${JSON.stringify(hint)}\n`), name)
    // With a name Claude Code takes `/pet` for the skill and refuses the mod's own command: none of the mod then starts.
    assert.doesNotMatch(text, /^name:/m, name)
    assert.match(text, /^user-invocable: false$/m, 'hidden in Claude Code')
    // The window opens a browser: tried by hand.
    if (name !== 'pet-okno') assert.doesNotMatch(await c.pet(`/claudy:${name}`), /Nie znam|nie udało/, name)
  }
  assert.equal(manifest.version, JSON.parse(fs.readFileSync(path.join(repo, '.claude-plugin/plugin.json'), 'utf8')).version)
  const hooks = JSON.parse(fs.readFileSync(path.join(repo, 'hooks.json'), 'utf8')).claudy
  for (const [h] of Object.values(hooks)) assert.ok(fs.existsSync(path.join(repo, h.command.replace('node ', ''))))
})

test('any other message goes to the model untouched', async t => {
  const c = computer(t)
  for (const input of ['napraw test', '/pet-inne', '/petycja', '/inny:pet', 'co robi /pet skin?', undefined]) assert.deepEqual(await c.hook(input), {})
  assert.deepEqual(await c.hook('/pet', 1), {})
  assert.equal(await c.run('pet.mjs', 'nie json'), '{}')
  assert.equal(fs.existsSync(c.at('')), false)
})

test('an open window gets the crab when it changes, and is told to close', async t => {
  const c = computer(t)
  await c.line({})
  assert.equal(fs.existsSync(c.at('window')), false)
  c.put('window/open.json', { isOpen: true })
  await c.line({})
  const first = fs.readFileSync(c.at('window/state.js'), 'utf8')
  assert.match(first, /crabState = .*svg/)
  await c.line({})
  assert.equal(fs.readFileSync(c.at('window/state.js'), 'utf8'), first)
  await c.line({ agent_state: 'working' })
  assert.notEqual(fs.readFileSync(c.at('window/state.js'), 'utf8'), first)
  assert.match(await c.pet('/pet zamknij'), /zamknięte/)
  assert.match(fs.readFileSync(c.at('window/state.js'), 'utf8'), /"closed":true/)
})

/** Makes a file unreadable, yet free to be deleted or replaced: as one held by another program for a moment. */
function lock(name) {
  if (process.platform !== 'win32') return fs.chmodSync(name, 0)
  execFileSync('icacls', [name, '/deny', '*S-1-1-0:(RD)'], { stdio: 'ignore' })
}

test('a file that cannot be read is not deleted or written over', { skip: process.getuid?.() === 0 }, async t => {
  const c = computer(t)
  c.put('tokens/x.json', { days: { [today]: 500 } })
  c.put('net.json', { sync: { url: 'http://127.0.0.1:9', key: 'k', device: 'd', personId: 'p' } })
  c.put('pet.json', { color: 'blue', pets: 4 })
  const names = ['tokens/x.json', 'net.json', 'pet.json']
  const before = names.map(name => {
    const { size, mtimeMs } = fs.statSync(c.at(name))
    lock(c.at(name))
    return { size, mtimeMs }
  })
  assert.throws(() => fs.readFileSync(c.at('net.json')))
  assert.match((await c.line({})).text, /Odpoczywa/)
  assert.match(await c.pet('/pet poglaszcz'), /nie udało się/)
  assert.match(await c.pet('/pet-znajomi dolacz http://127.0.0.1:9#g Ola'), /nie udało się/)
  await c.run('stop.mjs', {})
  assert.deepEqual(names.map(name => (({ size, mtimeMs }) => ({ size, mtimeMs }))(fs.statSync(c.at(name)))), before)
})

test('leaving the sync while an answer is on its way: the data stay gone', async t => {
  const c = computer(t)
  const device = { personId: 'p', limits: { [today]: 100 }, best: 9, tokens: {}, earned: {} }
  const server = createServer(async (req, res) => {
    if (req.method === 'GET') await c.pet('/pet-sync wyjdz')
    res.end(JSON.stringify({ devices: { inny: device } }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  c.put('net.json', { sync: { url: `http://127.0.0.1:${server.address().port}`, key: 'k', device: 'd', personId: 'p' } })
  await c.run('net.mjs', '', 'send')
  assert.deepEqual(c.json('net.json').remote, {})
  assert.equal(c.json('net.json').sync, null)
  // Left behind by an earlier version: not counted without the sync.
  c.put('net.json', { sync: null, remote: { inny: device } })
  assert.match(await c.pet('/pet'), /Seria: 0 \(rekord 0\)/)
})

test('friends and sync, against the real server', async t => {
  const server = makeServer({ db: openDb(':memory:'), token: 'sekret' })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const url = `http://127.0.0.1:${server.address().port}`
  const [a, b] = [computer(t), computer(t)]
  a.put('tokens/x.json', { days: { [today]: 12_000 } })
  a.put('limits.json', { limits: { [today]: 85 }, best: 4 })
  a.put('claude.json', { limits: {}, best: 0, tokens: { [today]: { used: 900_000, cache: 0 } }, lookAt: 1 })
  b.put('tokens/y.json', { days: { [today]: 3_000 } })

  // The nick and the group keep their letters; agy's tokens are not sent, nor Claude Code's by agy.
  assert.match(await a.pet(`/pet-znajomi dolacz ${url}#Moja-Grupa#sekret Ola`), /Ola \(Ty\): 0 · 🔥 1/)
  assert.match(await a.pet('/pet-znajomi zaproszenie'), /#Moja-Grupa#sekret/)
  assert.match(await a.pet('/pet'), /Ranking „Moja-Grupa”[\s\S]*Ola \(Ty\)/)

  // Yesterday's board is not today's.
  a.put('net.json', { ...a.json('net.json'), board: { ...a.json('net.json').board, at: Date.now() - 86_400_000 } })
  assert.match(await a.pet('/pet'), /Ranking „Moja-Grupa”[^\n]*\n *jeszcze niepobrany/)

  const code = /dolacz (\S+)/.exec(await a.pet('/pet-sync kod'))[1]
  // The key is a secret: not in the status line, and not in the file its words are kept in.
  assert.match(await a.pet('/pet-sync'), /włączona/)
  const { key } = a.json('net.json').sync
  assert.ok(!(await a.line({})).raw.includes(key) && !fs.readFileSync(a.at('pet.json'), 'utf8').includes(key))
  if (process.platform !== 'win32') assert.equal(fs.statSync(a.at('net.json')).mode & 0o777, 0o600)
  assert.match(await b.pet(`/pet-sync dolacz ${code}`), /Wspólna seria: 1 \(rekord 4\)/)
  assert.match(await b.pet(`/pet-znajomi dolacz ${url}#Moja-Grupa#sekret Ola`), /^[^\n]*\n1\. Ola \(Ty\): 0 [^\n]*$/)
  // Nor do agy's tokens reach the sync: Claude Code would add them to the leaderboard.
  assert.deepEqual(Object.values(b.json('net.json').remote).map(d => d.tokens), [{}])
  // What Claude Code sends there itself does count.
  const { sync } = b.json('net.json')
  await fetch(`${url}/sync/${key}/00000000000000cc`, { method: 'PUT', headers: { 'content-type': 'application/json', authorization: 'Bearer sekret' }, body: JSON.stringify({ personId: sync.personId, limits: {}, tokens: { [today]: { used: 20_000, cache: 0 } }, best: 0, earned: {}, maxed: [] }) })

  // After a turn it goes out by itself, and the turn does not wait for it.
  b.put('net.json', { ...b.json('net.json'), sentAt: 0 })
  await b.run('stop.mjs', {})
  for (let i = 0; i < 50 && b.json('net.json').board.today[0].tokens !== 20_000; i += 1) await new Promise(r => setTimeout(r, 100))
  assert.equal(b.json('net.json').board.today[0].tokens, 20_000)

  assert.match(await b.pet('/pet-znajomi wyjdz'), /Wyszedłeś/)
  assert.match(await b.pet('/pet-sync wyjdz'), /wyłączona/)
  assert.match(await b.pet('/pet-znajomi dolacz http://127.0.0.1:9#g Ola'), /brak połączenia/)
})
