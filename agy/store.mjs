// Claudy's files for agy, in ~/.claudy. Several agy sessions run at once, so each file is written by one script:
//   pet.json     looks, achievements, the last answer        (pet.mjs, stop.mjs)
//   limits.json  the days' limits and the record             (statusline.mjs)
//   tokens/      each conversation's tokens per day          (stop.mjs)
//   net.json     the friends' group, the sync, their answers (net.mjs)
//   claude.json  what Claude Code here shares                (the mod, after its /pet-agy wlacz)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import './ts.mjs'

const { agyCrab, agyFolder } = await import('../hooks/agy.ts')
const { shiftDay } = await import('../hooks/pet.ts')

export const HOME = os.homedir()
export const FOLDER = agyFolder(HOME)
const TOKEN_DAYS = 30
const DAY = /^\d{4}-\d{2}-\d{2}$/

export const file = name => path.join(FOLDER, name)

const pause = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20)

/** A file's text, empty when there is none. One that cannot be read throws: taken for empty, it would be written over. */
export function read(name) {
  for (let left = 5; ; left -= 1) {
    try {
      return fs.readFileSync(file(name), 'utf8')
    } catch (error) {
      if (error.code === 'ENOENT') return ''
      if (left === 0) throw error
      pause()
    }
  }
}

/** For drawing alone: what cannot be read now is left out of the picture. */
export function glance(name) {
  try {
    return read(name)
  } catch {
    return ''
  }
}

export function readJson(name, open = read) {
  const text = open(name)

  try {
    const json = JSON.parse(text)
    return typeof json === 'object' && json !== null ? json : {}
  } catch {
    return {}
  }
}

/** In one step, so no reader sees half a file; for this user alone, as net.json holds the keys. */
export function write(name, text) {
  const to = file(name)
  const temporary = `${to}.${process.pid}.tmp`
  fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 })
  fs.writeFileSync(temporary, text, { mode: 0o600 })

  // Windows refuses for a moment while another session reads the file.
  for (let left = 5; ; left -= 1) {
    try {
      fs.renameSync(temporary, to)
      return
    } catch (error) {
      if (left === 0) {
        fs.rmSync(temporary, { force: true })
        throw error
      }
      pause()
    }
  }
}

/** Changes some fields of pet.json. */
export const change = fields => write('pet.json', JSON.stringify({ ...readJson('pet.json'), ...fields }))

/** All conversations' tokens by day; files with nothing recent are removed. */
export function readTokens(today, open = read) {
  const oldest = shiftDay(today, TOKEN_DAYS - 1)
  const days = {}
  let names = []

  try {
    names = fs.readdirSync(file('tokens')).filter(n => n.endsWith('.json'))
  } catch (error) {
    // None yet: no conversation counted.
    if (error.code !== 'ENOENT' && open === read) throw error
  }

  for (const name of names) {
    const counted = Object.entries(readJson(`tokens/${name}`, open).days ?? {}).filter(([day, used]) => DAY.test(day) && typeof used === 'number')
    const recent = counted.filter(([day]) => day >= oldest)

    // Only a file read well and all of it old; a damaged one stays.
    if (counted.length > 0 && recent.length === 0) {
      fs.rmSync(file(`tokens/${name}`), { force: true })
    }

    for (const [day, used] of recent) {
      days[day] = { used: (days[day]?.used ?? 0) + used, cache: 0 }
    }
  }

  return days
}

export function crabNow(today, open = read) {
  const { sync, remote } = readJson('net.json', open)
  return agyCrab({ pet: open('pet.json'), limits: open('limits.json'), claude: open('claude.json'), tokens: readTokens(today, open), remote: sync ? (remote ?? {}) : {} }, today)
}
