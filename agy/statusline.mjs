// The status line of the AntiGravity terminal: agy sends its state on stdin, this prints the crab.
// It keeps the day's limits (limits.json) and feeds the desktop window when one is open. No network.
import fs from 'node:fs'
import { crabNow, glance, read, write } from './store.mjs'
import { showInWindow } from './window.mjs'

const { agyLimitsFile, agyLines, measureAgy, parseAgyLimits, parseMarks } = await import('../hooks/agy.ts')
const { dayKey } = await import('../hooks/pet.ts')

let status = {}

try {
  status = JSON.parse(fs.readFileSync(0, 'utf8')) ?? {}
} catch {
  // No state: the crab rests.
}

const now = Date.now()
const today = dayKey(now)

try {
  const before = parseAgyLimits(read('limits.json'))
  const after = measureAgy(before, status, now)

  if (after !== before) {
    write('limits.json', agyLimitsFile(after))
  }
} catch {
  // Not written this time; the next redraw brings the same reading.
}

const crab = crabNow(today, glance)
process.stdout.write(`${agyLines(crab, parseMarks(glance('pet.json')), status, now).join('\n')}\n`)

try {
  showInWindow(crab, status, today)
} catch {
  // The window waits for the next redraw.
}
