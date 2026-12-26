// A Stop hook: after each turn of agy counts the conversation's tokens and gives out achievements.
// From the log only the counts and dates are kept. The leaderboard and the sync go out in a process of their own.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

try {
  const event = JSON.parse(fs.readFileSync(0, 'utf8'))
  const { change, crabNow, readJson, write } = await import('./store.mjs')
  const { antigravitySpends, collect, countNew } = await import('../hooks/agents.ts')
  const { boardOf } = await import('../hooks/agy.ts')
  const { dayKey, newAchievements } = await import('../hooks/pet.ts')
  const now = Date.now()
  const today = dayKey(now)

  if (/^[\w-]+$/.test(event.conversationId ?? '') && fs.existsSync(event.transcriptPath ?? '')) {
    const seen = new Map()
    collect(seen, antigravitySpends('', fs.readFileSync(event.transcriptPath, 'utf8')))
    const name = `tokens/${event.conversationId}.json`
    const before = readJson(name)
    const after = countNew(before.days ?? {}, before.mark, seen.values())

    if (after.mark !== undefined && JSON.stringify(after) !== JSON.stringify(before)) write(name, JSON.stringify(after))
  }

  const net = readJson('net.json')
  const top = boardOf(net.board, today)?.today ?? []
  const { shared } = crabNow(today)
  const isFirstToday = top.length >= 2 && top[0].id === net.friends?.id && top[0].tokens > 0
  const fresh = newAchievements(shared, { today, isFirstToday, devices: 1 + (net.sync ? Object.keys(net.remote ?? {}).length : 0), pets: shared.pets ?? 0 })

  if (fresh.length > 0) {
    change({
      earned: { ...readJson('pet.json').earned, ...Object.fromEntries(fresh.map(a => [a.id, today])) },
      say: `🏅 Nowe osiągnięcie: ${fresh.map(a => `${a.emoji} ${a.name}`).join(', ')}`,
      saidAt: now,
    })
  }

  if ((net.friends || net.sync) && now - (net.sentAt ?? 0) >= 60_000) {
    spawn(process.execPath, [path.join(import.meta.dirname, 'net.mjs'), 'send'], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
  }
} catch {
  // Counted after the next turn.
}

process.stdout.write('{}')
