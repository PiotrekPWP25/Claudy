// The friends' leaderboard and the streak sync, for agy: the same server and codes as in Claude Code.
// Nothing is sent before the person joins a group or makes a sync code; then only what the README lists.
import { crabNow, readJson, write } from './store.mjs'

const { boardText } = await import('../hooks/agy.ts')
const pet = await import('../hooks/pet.ts')

/** Changes some fields of net.json; what came from a server only while `isStill` holds, as the person may have left meanwhile. */
function save(fields, isStill = () => true) {
  const now = readJson('net.json')
  if (isStill(now)) write('net.json', JSON.stringify({ ...now, ...fields }))
}

const auth = ({ token }) => (token === undefined ? {} : { authorization: `Bearer ${token}` })
const reason = error => (error instanceof Error && /^HTTP /.test(error.message) ? error.message : 'brak połączenia')

async function request(url, options = {}) {
  const reply = await fetch(url, { ...options, signal: AbortSignal.timeout(6000) })
  if (!reply.ok) throw new Error(`HTTP ${reply.status}`)
  return reply.text()
}

/** Sends the streak, the record and the tokens but agy's own; then fetches the board. */
async function push() {
  const { friends: me } = readJson('net.json')
  if (!me) return
  const today = pet.dayKey(Date.now())
  const { ranked } = crabNow(today)
  await request(`${me.url}/score`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...auth(me) },
    body: JSON.stringify({
      group: me.group,
      id: me.id,
      nick: me.nick,
      today,
      days: pet.recentTokens(ranked, today),
      streak: pet.streak(ranked, today),
      best: ranked.best,
      fives: pet.fives(ranked),
    }),
  })
  const text = await request(`${me.url}/board?group=${encodeURIComponent(me.group)}&today=${today}`, { headers: auth(me) })
  save({ board: pet.parseBoard(text, Date.now()) }, ({ friends }) => friends?.url === me.url && friends.group === me.group && friends.id === me.id)
}

/** Sends agy's own history under the personal key, then takes the other computers'. No tokens: Claude Code would pass them on to the leaderboard. */
async function exchange() {
  const { sync, friends } = readJson('net.json')
  if (!sync) return
  const { own } = crabNow(pet.dayKey(Date.now()))
  const { limits, best, earned = {}, maxed = [], fivesOld, foldedUntil } = own
  await request(`${sync.url}/sync/${sync.key}/${sync.device}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', ...auth(sync) },
    body: JSON.stringify({ personId: sync.personId, ...(friends ? { nick: friends.nick } : {}), limits, tokens: {}, best, earned, maxed, fivesOld, foldedUntil }),
  })
  const remote = pet.parseDevices(await request(`${sync.url}/sync/${sync.key}`, { headers: auth(sync) }), sync.device)
  save({ remote }, now => now.sync?.key === sync.key)
}

export async function friendsCommand(args) {
  const ask = pet.parseFriends(args)
  const { friends: me, sync } = readJson('net.json')

  switch (ask.kind) {
    case 'error':
      return ask.text
    case 'join': {
      // With /pet-sync, every computer of yours shares one id: one row on the leaderboard.
      const { kind: _kind, ...group } = ask
      save({ friends: { ...group, id: sync?.personId ?? me?.id ?? pet.newId() }, board: null })
      try {
        await push()
      } catch (error) {
        return `Zapisano grupę „${ask.group}”, ale serwer nie przyjął wyniku (${reason(error)}). Spróbuję po następnej turze.`
      }
      return `🦀 Dołączono do grupy „${ask.group}” jako ${ask.nick}. Wysyłane są tylko: nick, losowe id i seria. Tokeny z agy nie wchodzą do rankingu.\n${boardText(readJson('net.json').board ?? null, readJson('net.json').friends.id)}`
    }
    case 'leave':
      save({ friends: null, board: null })
      return 'Wyszedłeś z rankingu. Twoje dotychczasowe wyniki zostają na serwerze grupy.'
    default:
      if (!me) return 'Ranking znajomych: /pet-znajomi dolacz <serwer>#<grupa> <nick>'
      if (ask.kind === 'invite') return `Wyślij znajomemu tę linię (z jego nickiem na końcu):\n/pet-znajomi dolacz ${pet.inviteOf(me)} `
      try {
        await push()
      } catch (error) {
        return `Serwer rankingu nie odpowiada (${reason(error)}).`
      }
      return `🏆 Ranking „${me.group}” (dziś)\n${boardText(readJson('net.json').board ?? null, me.id)}\nKomendy: zaproszenie · odswiez · wyjdz`
  }
}

const CODE_NOTE = 'Ten kod działa jak hasło do Twojej serii: nie wysyłaj go innym.'

export async function syncCommand(args) {
  const ask = pet.parseSync(args)
  const { friends: me, sync, remote } = readJson('net.json')

  switch (ask.kind) {
    case 'error':
      return ask.text
    case 'status':
      return sync
        ? `Synchronizacja włączona (razem z tym: ${1 + Object.keys(remote ?? {}).length}). Kod dla kolejnego: /pet-sync kod · wyjdz`
        : 'Jedna seria w kilku miejscach (komputery, Claude Code i agy): /pet-sync kod w pierwszym, potem /pet-sync dolacz <kod> w drugim. Potrzebny serwer rankingu.'
    case 'leave':
      save({ sync: null, remote: {} })
      return 'Synchronizacja wyłączona. agy liczy znów tylko własną serię.'
    case 'code': {
      const url = ask.url ?? sync?.url ?? me?.url
      const token = ask.url !== undefined ? ask.token : (sync ?? me)?.token
      if (url === undefined) return 'Podaj serwer: /pet-sync kod https://serwer (ten sam, co do rankingu), albo najpierw dołącz do rankingu: /pet-znajomi dolacz …'
      const next = { url, key: sync?.key ?? pet.newKey(), device: sync?.device ?? pet.newId(), personId: sync?.personId ?? me?.id ?? pet.newId(), ...(token === undefined ? {} : { token }) }
      save({ sync: next })
      try {
        await exchange()
      } catch (error) {
        return `Serwer nie przyjął danych (${reason(error)}).`
      }
      return `💻 Twoja seria jest na serwerze. Na drugim komputerze (albo w Claude Code) wpisz:\n/pet-sync dolacz ${pet.syncInviteOf(next)}\n${CODE_NOTE}`
    }
    case 'join': {
      const device = sync?.device ?? pet.newId()
      let others
      try {
        others = pet.parseDevices(await request(`${ask.url}/sync/${ask.key}`, { headers: auth(ask) }), device)
      } catch (error) {
        return `Nie udało się pobrać serii (${reason(error)}). Sprawdź kod i serwer.`
      }
      const personId = Object.values(others)[0]?.personId ?? me?.id ?? pet.newId()
      const { kind: _kind, ...server } = ask
      // One person, one leaderboard row: agy takes the shared id.
      save({ sync: { ...server, device, personId }, remote: others, ...(me ? { friends: { ...me, id: personId } } : {}) })
      await Promise.allSettled([exchange(), push()])
      const today = pet.dayKey(Date.now())
      const { shared } = crabNow(today)
      return `💻 Połączono (pozostałych: ${Object.keys(others).length}). Wspólna seria: ${pet.streak(shared, today)} (rekord ${shared.best}).`
    }
  }
}

if (process.argv[2] === 'send') {
  save({ sentAt: Date.now() })
  // In this order: the board then gets the other computers' newest tokens too.
  await exchange().catch(() => undefined)
  await push().catch(() => undefined)
}
