// `/pet okno` in agy: the page of hooks/window.ts, fed by the status line while the window is open.
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import { file, readJson, write } from './store.mjs'

const { agyDoing } = await import('../hooks/agy.ts')
const pet = await import('../hooks/pet.ts')
const { WINDOWS_BROWSERS, fileUrl, launchers, stateJs, windowHtml } = await import('../hooks/window.ts')

const PAGE = 'window/crab.html'
const NOTE = 'window/open.json'

function stateOf({ shown, shared }, status, today) {
  const { activity, reaction, text } = agyDoing(status)
  const skin = pet.wornSkin(shown)
  const who = pet.characterOf(shown)
  const days = pet.streak(shown, today)

  return {
    svg: pet.petSvg(skin, pet.mood(shown, today), 220, false, activity, reaction, who),
    title: `${who === 'klaudia' ? '🎀 Klaudia · ' : '🦀 '}${skin.name} · 🔥 ${days} ${days === 1 ? 'dzień' : 'dni'}`,
    text: `${text}\n🪙 Dziś ${pet.formatTokens(pet.dayTokens(shared, today))} tokenów`,
  }
}

/** The page takes a state it has not seen by its number; the time serves every agy session. */
function send(state) {
  write('window/state.js', stateJs(Date.now(), state))
}

/** Sends the crab to an open window when it changed. */
export function showInWindow(crab, status, today) {
  const note = readJson(NOTE)
  if (note.isOpen !== true) return
  const state = stateOf(crab, status, today)
  const last = JSON.stringify(state)
  if (last === note.last) return
  send(state)
  write(NOTE, JSON.stringify({ isOpen: true, last }))
}

function platform() {
  if (process.platform === 'win32') return 'windows'
  if (process.platform === 'darwin') return 'macos'
  return /microsoft/i.test(os.release()) ? 'wsl' : 'linux'
}

/** True once the command runs on, or has ended well: some launchers hand over and exit. */
function tryStart([command, ...args]) {
  return new Promise(resolve => {
    const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true })
    const timer = setTimeout(() => resolve(true), 1200)
    const end = isFine => {
      clearTimeout(timer)
      resolve(isFine)
    }
    child.once('error', () => end(false))
    child.once('exit', code => end(code === 0))
    child.unref()
  })
}

export async function openWindow(crab, today) {
  write(PAGE, windowHtml())
  write(NOTE, JSON.stringify({ isOpen: true }))
  send(stateOf(crab, {}, today))
  const system = platform()
  // Under WSL the window opens on Windows, so the paths go over as Windows paths.
  const local = name => (system === 'wsl' ? spawnSync('wslpath', ['-w', file(name)], { encoding: 'utf8' }).stdout?.trim() || file(name) : file(name))
  const page = local(PAGE)
  const present = new Set(system === 'windows' ? WINDOWS_BROWSERS.filter(exe => fs.existsSync(exe)) : [])

  for (const argv of launchers(system, page, local('window/profile'), exe => present.has(exe))) {
    if (await tryStart(argv)) return '🦀 Krab otwarty w okienku. Zamkniesz je: /pet zamknij'
  }

  return `Nie udało się otworzyć okna. Otwórz ręcznie: ${fileUrl(page)}`
}

export function closeWindow() {
  if (readJson(NOTE).isOpen !== true) return 'Okienko kraba nie jest otwarte.'
  write(NOTE, JSON.stringify({ isOpen: false }))
  // The page reads this within two seconds and closes itself.
  send({ closed: true })
  return 'Okienko kraba zamknięte.'
}
