// `/pet` in the AntiGravity terminal: a PreInvocation hook, run before every model call.
// Anything but one of Claudy's commands is let through at once, unread further and unsaved.
import fs from 'node:fs'
import path from 'node:path'

const PASS = '{}'
const MAYBE = /^\s*\/(claudy:)?pet(-[a-z]+)?(\s|$)/i

/** `/pet-agy wlacz | wylacz`: the crab under agy's prompt. */
async function statusLine(args) {
  const { addStatusLine, agyCommand, removeStatusLine, agySettings } = await import('../hooks/agy.ts')
  const { parseAgents } = await import('../hooks/agents.ts')
  const { HOME, change } = await import('./store.mjs')
  const settings = agySettings(HOME)
  const before = fs.existsSync(settings) ? fs.readFileSync(settings, 'utf8') : ''
  const { kind } = parseAgents(args)

  if (kind === 'off') {
    const { text, error } = removeStatusLine(before)
    if (text !== undefined) fs.writeFileSync(settings, text)
    change({ isLineOff: true })
    return error ?? 'Krab schowany. Wróci po /pet-agy wlacz. Odinstalowanie: agy plugin uninstall claudy'
  }

  if (kind !== 'on') return 'Krab pod polem wpisywania: /pet-agy wlacz · /pet-agy wylacz'

  const { text, error } = addStatusLine(before, agyCommand(path.join(import.meta.dirname, 'statusline.mjs')))
  if (text !== undefined) fs.writeFileSync(settings, text)
  if (error === undefined) change({ isLineOff: false })
  return error ?? (text === undefined ? 'Krab już tu mieszka.' : '🦀 Krab zamieszkał w agy. Uruchom agy od nowa, a pojawi się pod polem wpisywania.')
}

async function answer() {
  const event = JSON.parse(fs.readFileSync(0, 'utf8'))

  // Only the turn's first call: later ones carry the same message.
  if ((event.invocationNum ?? 0) !== 0 || !MAYBE.test(event.lastUserInput ?? '')) return PASS

  const { change, crabNow, readJson } = await import('./store.mjs')
  const { agyAnswer, agyPet, agyWords, boardOf, crabSays } = await import('../hooks/agy.ts')
  const { dayKey } = await import('../hooks/pet.ts')
  const words = agyWords(event.lastUserInput)

  if (words === undefined) return PASS

  const now = Date.now()
  const today = dayKey(now)

  try {
    const { friends, board } = readJson('net.json')
    const crab = crabNow(today)
    const said = agyPet(crab, words, today, friends ? { name: friends.group, id: friends.id, board: boardOf(board, today) } : undefined)
    const { kind, args = '' } = said.run ?? {}
    let { text } = said

    if (kind === 'agy') text = await statusLine(args)
    if (kind === 'friends') text = await (await import('./net.mjs')).friendsCommand(args)
    if (kind === 'sync') text = await (await import('./net.mjs')).syncCommand(args)
    if (kind === 'open') text = await (await import('./window.mjs')).openWindow(crab, today)
    if (kind === 'close') text = (await import('./window.mjs')).closeWindow()

    const { skin, color, character } = crab.shown

    change({
      ...(said.look !== undefined ? { skin, color, character, ...said.look, lookAt: now } : {}),
      ...(said.test !== undefined ? { test: said.test } : {}),
      ...(said.isPetted ? { pets: (readJson('pet.json').pets ?? 0) + 1, lovedAt: now } : {}),
      say: crabSays(text),
      saidAt: now,
    })

    // The first command after the installation also moves the crab in: a plugin cannot bring a status line itself.
    if (words.verb === '' && readJson('pet.json').isLineOff === undefined) text = `${await statusLine('wlacz')}\n${text}`

    return agyAnswer(text)
  } catch (error) {
    return agyAnswer(`Claudy: nie udało się (${error instanceof Error ? error.message : String(error)}).`)
  }
}

// A failure here must never stand in the way of the person's work.
process.stdout.write(await answer().catch(() => PASS))
