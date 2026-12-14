import type { Activity, Character, Reaction } from '../types'
import { BERET_LIFT, HAT_LIFT, K, KLAUDIA_GLASSES, klaudiaParts } from './klaudia.js'
import { BERET, hasHat, hatParts, isLowHat, rotorParts, type Mood, type Skin } from './pet.js'
import { rasterize, type Placement } from './raster.js'

// The crab as pixel art for the terminal, which draws no SVG: a grid of colors,
// two pixels to a cell with the half block ▀ (top pixel the glyph, bottom the
// cell's background). The drawing follows petSvg's 12×9 crab at two pixels a unit.

/** Canvas size in pixels; the Raster is WIDTH columns and HEIGHT / 2 rows. */
export const WIDTH = 38
export const HEIGHT = 28
export const COLUMNS = WIDTH
export const ROWS = HEIGHT / 2

/** A pixel: 0xRRGGBB, or -1 for none (the terminal's own background). */
type Pixels = Int32Array

const NONE = -1
const DEFAULT = 0x01000000
// The crab's unit (0,0) sits here, leaving room for hats above and props on the right.
const OX = 1
const OY = 9
const SCALE = 2

const hex = (color: string): number => parseInt(color.replace('#', ''), 16)

/** The crab's canvas: 2 pixels a unit, the unit (0,0) at pixel (1, 9). */
const CRAB_AT: Placement = { width: WIDTH, height: HEIGHT, scale: SCALE, ox: OX, oy: OY }

function painter(px: Pixels, at: Placement = CRAB_AT) {
  /** Fills a rectangle given in the crab's units, as petSvg's rects are. */
  return (x: number, y: number, w: number, h: number, color: string | number) => {
    const c = typeof color === 'number' ? color : hex(color)
    const x0 = Math.round(at.ox + x * at.scale)
    const y0 = Math.round(at.oy + y * at.scale)
    const x1 = Math.round(at.ox + (x + w) * at.scale)
    const y1 = Math.round(at.oy + (y + h) * at.scale)

    for (let py = Math.max(0, y0); py < Math.min(at.height, Math.max(y1, y0 + 1)); py += 1) {
      for (let pxx = Math.max(0, x0); pxx < Math.min(at.width, Math.max(x1, x0 + 1)); pxx += 1) {
        px[py * at.width + pxx] = c
      }
    }
  }
}

/** One frame of the crab: `frame` counts up and drives every animation. */
export function crabPixels(
  skin: Skin,
  mood: Mood,
  activity: Activity,
  frame: number,
  reaction: Reaction = 'none',
  character: Character = 'crab',
): Pixels {
  const px = new Int32Array(WIDTH * HEIGHT).fill(NONE)
  // A party makes the whole crab jump: every other frame it is drawn one unit higher.
  const lift = reaction === 'party' && frame % 2 === 0 ? 1 : 0
  const draw = painter(px)
  const rect: Rect = (x, y, w, h, color) => draw(x, y - lift, w, h, color)

  if (character === 'klaudia') {
    return klaudiaPixels(skin, mood, activity, frame, reaction).px
  }
  const body = skin.body
  const shade = skin.shade
  const beat = frame % 2
  const atWork = activity === 'coding' || activity === 'painting' || activity === 'planning'

  // Neon: a soft halo around the body, pulsing.
  if (skin.extra === 'glow' && beat === 0) {
    rect(1.5, 2.5, 9, 5, 0x0b3d1a)
  }

  // Drone rotors, spinning: long and short blades in turn.
  if (skin.extra === 'rotors') {
    rect(beat === 0 ? -0.5 : 0.5, -1, beat === 0 ? 4 : 2, 0.5, '#d4dcd4')
    rect(beat === 0 ? 8.5 : 9.5, -1, beat === 0 ? 4 : 2, 0.5, '#d4dcd4')
    rect(1, -0.5, 0.5, 1.5, '#9aa59a')
    rect(10.5, -0.9, 0.5, 1.5, '#9aa59a')
  }

  // Claws: raised when happy or hungry, hanging when sad, reaching forward at work; they bob.
  const clawY = (atWork ? 2 : mood === 'sad' ? 3 : 1) + (mood === 'happy' && !atWork ? beat * 0.5 : 0)
  rect(0, clawY, 2, 2, body)
  rect(1, clawY + 2, 1, Math.max(0.5, 4 - clawY - 1), shade)
  rect(10, clawY - (atWork ? beat * 0.5 : 0), 2, 2, body)
  rect(10, clawY + 2, 1, Math.max(0.5, 4 - clawY - 1), shade)

  // Body, eye stalks, eyes, belly.
  rect(2, 3, 8, 4, body)
  rect(4, 2, 1, 1, body)
  rect(7, 2, 1, 1, body)
  const pupilY = activity === 'thinking' || activity === 'planning' ? 3 : mood === 'hungry' ? 5 : 4
  const pupilX = atWork ? 0.5 : 0
  // A blink now and then.
  const isBlink = frame % 12 === 11
  rect(4 + pupilX, pupilY + (isBlink ? 0.5 : 0), 1, isBlink ? 0.5 : 1, '#ffffff')
  rect(7 + pupilX, pupilY + (isBlink ? 0.5 : 0), 1, isBlink ? 0.5 : 1, '#ffffff')
  rect(3, 6, 6, 1, shade)

  // Sad: a tear rolling down.
  if (mood === 'sad' && activity === 'idle') {
    rect(4, 5 + (frame % 3) * 0.5, 0.5, 0.5, '#60a5fa')
  }

  // Legs, walking.
  if (beat === 0) {
    rect(2, 7, 1, 2, shade)
    rect(6, 7, 1, 2, shade)
    rect(4, 7, 1, 1.5, shade)
    rect(9, 7, 1, 1.5, shade)
  } else {
    rect(2, 7, 1, 1.5, shade)
    rect(6, 7, 1, 1.5, shade)
    rect(4, 7, 1, 2, shade)
    rect(9, 7, 1, 2, shade)
  }

  hat(rect, skin, frame, activity)
  prop(rect, activity, frame)
  react(draw, reaction, frame)

  return px
}

/** A heart, 3 units wide, its top left at (x, y). */
function heart(rect: Rect, x: number, y: number, color: string): void {
  rect(x, y, 1, 0.5, color)
  rect(x + 1.5, y, 1, 0.5, color)
  rect(x, y + 0.5, 2.5, 0.5, color)
  rect(x + 0.5, y + 1, 1.5, 0.5, color)
  rect(x + 1, y + 1.5, 0.5, 0.5, color)
}

/** 💢, top right of her head: four corners around an empty middle. */
function anger(rect: Rect): void {
  rect(9.5, -0.9, 0.5, 0.5, K.anger)
  rect(10.5, -0.5, 0.5, 0.5, K.anger)
  rect(9.5, 0.1, 0.5, 0.5, K.anger)
  rect(10.5, 0.1, 0.5, 0.5, K.anger)
  rect(10, -1.4, 0.5, 0.5, K.anger)
  rect(10, 0.6, 0.5, 0.5, K.anger)
}

function react(rect: Rect, reaction: Reaction, frame: number, isKlaudia = false): void {
  if (reaction === 'oops' && isKlaudia) {
    // She does not get scared, she gets angry: a throbbing 💢 and a drop of sweat.
    if (frame % 2 === 0) {
      anger(rect)
    }
    rect(11.5, 2 + (frame % 3) * 0.5, 0.5, 1, '#7dd3fc')
    return
  }

  if (reaction === 'oops') {
    // A blinking "!" over the head and a drop of sweat sliding down.
    if (frame % 2 === 0) {
      rect(5.75, -2.5, 0.5, 1.5, '#facc15')
      rect(5.75, -0.5, 0.5, 0.5, '#facc15')
    }
    rect(10.5, 1 + (frame % 3) * 0.5, 0.5, 1, '#7dd3fc')
    return
  }

  if (reaction === 'party') {
    // Confetti falling around the crab, in turn.
    const colors = ['#f472b6', '#facc15', '#38bdf8', '#a78bfa', '#f97316', '#22c55e']
    colors.forEach((c, i) => {
      const fall = ((frame + i * 2) % 6) * 1.25
      rect(-0.5 + i * 2.5, -4 + fall, 0.5, 0.5, c)
    })
    return
  }

  if (reaction === 'love') {
    // Hearts floating up from the crab.
    const rise = (frame % 4) * 0.5
    heart(rect, 1, -1 - rise, '#f472b6')
    heart(rect, 8, -2.5 - ((frame + 2) % 4) * 0.5, '#fb7185')
  }
}

type Rect = (x: number, y: number, w: number, h: number, color: string | number) => void

function hat(rect: Rect, skin: Skin, frame: number, activity: Activity): void {
  if (skin.extra === 'propeller') {
    const panels = ['#ef4444', '#facc15', '#3b82f6', '#166534']
    panels.forEach((c, i) => rect(4 + i, 0.5, 1, 1, c))
    panels.forEach((c, i) => rect(3 + i * 1.5, 1.5, 1.5, 1, c))
    rect(8.5, 2.5, 3.5, 0.5, '#14532d')
    rect(6, -1, 0.5, 1.5, '#94a3b8')
    // The propeller: wide, then edge-on.
    if (frame % 2 === 0) {
      rect(3.5, -1.5, 2.5, 0.5, '#ef4444')
      rect(6.5, -1.5, 2.5, 0.5, '#3b82f6')
    } else {
      rect(5.5, -1.5, 1.5, 0.5, '#ef4444')
    }
    return
  }

  if (skin.extra === 'wizard') {
    // Beard, hat, band and stars that twinkle in turn.
    rect(3, 5.5, 6, 1, '#f8fafc')
    rect(3.5, 6.5, 5, 1, '#f8fafc')
    rect(4.5, 7.5, 3, 1, '#f8fafc')
    rect(5.5, 8.5, 1, 0.5, '#f8fafc')
    rect(6, -4, 1, 1, '#7c3aed')
    rect(5.5, -3, 2, 1, '#7c3aed')
    rect(5, -2, 3, 1, '#7c3aed')
    rect(4.5, -1, 4, 1, '#7c3aed')
    rect(4, 0, 5, 1, '#7c3aed')
    rect(3.5, 1, 6, 0.5, '#facc15')
    rect(1.5, 1.5, 9, 1, '#5b21b6')
    const star = frame % 3
    rect(star === 0 ? 6 : star === 1 ? 5 : 7, star === 0 ? -2.5 : star === 1 ? -0.5 : 0, 0.5, 0.5, '#fde047')
    return
  }

  if (skin.extra === 'santa') {
    // Beard, red cap flopping right, white fur, and the pompom bobbing.
    rect(3, 5.5, 6, 1, '#f8fafc')
    rect(3.5, 6.5, 5, 1, '#f8fafc')
    rect(4.5, 7.5, 3, 0.5, '#f8fafc')
    rect(5, -1.5, 3, 0.5, '#dc2626')
    rect(4, -1, 5.5, 1, '#dc2626')
    rect(3.5, 0, 5, 1, '#dc2626')
    rect(9, -0.5, 1.5, 1, '#b91c1c')
    rect(3, 1, 6, 1, '#dc2626')
    rect(2, 2, 8, 1, '#f8fafc')
    rect(10, frame % 2 === 0 ? 0.5 : 1, 1.5, 1, '#f8fafc')
    return
  }

  if (skin.extra === 'reindeer') {
    // Antlers, the headband with its bell, and the red nose blinking.
    for (const m of [1, -1]) {
      const x = (v: number, w: number) => (m === 1 ? v : 12 - v - w)
      rect(x(3, 0.5), -0.5, 0.5, 2.5, '#e7c9a0')
      rect(x(1.5, 1.5), -1, 1.5, 0.5, '#e7c9a0')
      rect(x(1.5, 0.5), -1.5, 0.5, 0.5, '#e7c9a0')
      rect(x(3.5, 0.5), -1.5, 0.5, 1, '#e7c9a0')
      rect(x(2, 1), 0.5, 1, 0.5, '#e7c9a0')
    }
    rect(3, 2, 6, 0.5, '#7f1d1d')
    rect(5.5, 1.5, 1, 0.5, '#facc15')
    rect(5.5, 5, 1, 0.5, frame % 2 === 0 ? '#ef4444' : '#f87171')
    return
  }

  // The painter's beret, on a crab with no hat of its own.
  if (activity === 'painting') {
    rect(3, 1.5, 6, 1, '#dc2626')
    rect(5.5, 1, 1, 0.5, '#dc2626')
  }
}

function prop(rect: Rect, activity: Activity, frame: number): void {
  if (activity === 'thinking') {
    // Glasses, and a thought bubble whose dots light in turn.
    rect(3.5, 2.5, 2, 0.5, '#1e293b')
    rect(6.5, 2.5, 2, 0.5, '#1e293b')
    rect(5.5, 2.5, 1, 0.5, '#1e293b')
    rect(12, 0, 0.5, 0.5, '#e2e8f0')
    rect(13, -1.5, 1, 1, '#e2e8f0')
    rect(14, -5, 4, 3, '#e2e8f0')
    rect(13.5, -4.5, 5, 2, '#e2e8f0')
    for (let i = 0; i < 3; i += 1) {
      rect(14.5 + i * 1.5, -3.5, 0.5, 0.5, frame % 4 > i ? '#334155' : '#94a3b8')
    }
    return
  }

  if (activity === 'coding') {
    // A laptop; the code lines type themselves out.
    rect(12.5, 1.5, 6, 4.5, '#475569')
    rect(13, 2, 5, 3.5, '#0f172a')
    const lines = ['#22c55e', '#38bdf8', '#f472b6', '#22c55e']
    const widths = [3, 3.5, 2, 3]
    const shown = frame % 6

    lines.forEach((c, i) => {
      if (i < shown) {
        rect(13.5 + (i % 2) * 0.5, 2.5 + i * 0.75, widths[i]!, 0.5, c)
      }
    })
    rect(12, 6, 7.5, 1, '#94a3b8')
    return
  }

  if (activity === 'painting') {
    // An easel, a canvas filling with strokes, and a brush that moves.
    rect(13.5, 5.5, 0.5, 3.5, '#92400e')
    rect(18, 5.5, 0.5, 3.5, '#92400e')
    rect(13, 0, 6, 5.5, '#f8fafc')
    const strokes = ['#ef4444', '#3b82f6', '#facc15', '#22c55e']
    const shown = frame % 5

    strokes.forEach((c, i) => {
      if (i < shown) {
        rect(13.5 + (i % 2), 0.5 + i * 1.2, 3.5, 0.75, c)
      }
    })
    rect(12, 2 + (frame % 2), 1.5, 0.5, '#92400e')
    return
  }

  if (activity === 'planning') {
    // A whiteboard with a checklist being written.
    rect(12.5, -1, 7, 6, '#f1f5f9')
    rect(12.5, 5, 7, 0.5, '#94a3b8')
    rect(14, 5.5, 0.5, 3, '#64748b')
    rect(17.5, 5.5, 0.5, 3, '#64748b')
    const shown = frame % 5

    for (let i = 0; i < 3; i += 1) {
      if (i < shown) {
        rect(13, -0.5 + i * 1.75, 1, 1, i < shown - 1 ? '#22c55e' : '#94a3b8')
        rect(14.5, -0.25 + i * 1.75, 4 - i, 0.5, '#1e293b')
      }
    }
  }
}

// ---- Klaudia ---------------------------------------------------------------

/** Her terminal canvas fills the pane's width; the scale follows, from 3 up to 12 pixels a unit. */
export const K_COLUMNS = 62
const K_BOTTOM = 14
/** Her middle, and how far the drawing reaches on each side of it (the easel and the bubble on the right). */
const K_MIDDLE = 6
const K_REACH = 7.9

/**
 * Where Klaudia is drawn: `columns` wide (the pane's width), always in the middle, as large
 * as the width allows and, when `rows` is known, as tall as fits in it with the text below.
 * The top of the canvas leaves room for the skin's hat.
 */
export function klaudiaPlacement(skin: Skin, columns = K_COLUMNS, rows?: number): Placement {
  const width = Math.max(40, Math.round(columns))
  const top = skin.extra === 'wizard' ? -7.8 : isLowHat(skin.extra) ? -5.3 : -2.4
  const byWidth = (width - 2) / (2 * K_REACH)
  const byHeight = rows === undefined ? Infinity : (rows * 2) / (K_BOTTOM - top)
  const scale = Math.min(12, Math.max(3, Math.min(byWidth, byHeight)))
  const height = Math.ceil(((K_BOTTOM - top) * scale) / 2) * 2

  return { width, height, scale, ox: Math.round(width / 2 - K_MIDDLE * scale), oy: Math.round(-top * scale) }
}

// Her picture for a frame takes a while to rasterize; the few distinct ones are kept.
const figures = new Map<string, Int32Array>()

const lifted = (svg: string, by: number) => (svg === '' ? '' : `<g transform="translate(0 -${by})">${svg}</g>`)

/**
 * Klaudia in pixels: her SVG with the terminal's compact props, the hat and the beret,
 * rasterized smoothly; then the reactions in blocks over her.
 */
export function klaudiaPixels(
  skin: Skin,
  mood: Mood,
  activity: Activity,
  frame: number,
  reaction: Reaction = 'none',
  columns = K_COLUMNS,
  rows?: number,
): { px: Pixels; width: number; height: number } {
  const at = klaudiaPlacement(skin, columns, rows)
  // A party makes her jump: every other frame one unit higher.
  const lift = reaction === 'party' && frame % 2 === 0 ? 1 : 0
  const placed: Placement = { ...at, oy: at.oy - lift * at.scale }
  const isHatted = hasHat(skin)
  const svg = [
    lifted(rotorParts(skin, false), 1),
    klaudiaParts(mood, false, activity, reaction, isHatted, frame, true),
    activity === 'thinking' ? KLAUDIA_GLASSES : '',
    lifted(hatParts(skin, false, false), HAT_LIFT),
    activity === 'painting' && !isHatted ? lifted(BERET, BERET_LIFT) : '',
  ].join('')
  const key = `${at.width}|${at.height}|${at.scale}|${lift}|${svg}`
  let figure = figures.get(key)

  if (figure === undefined) {
    figure = new Int32Array(at.width * at.height).fill(NONE)
    rasterize(svg, figure, placed)

    if (figures.size > 48) {
      figures.clear()
    }
    figures.set(key, figure)
  }

  const px = new Int32Array(at.width * at.height).fill(NONE)

  // Neon: a glowing edge around her, pulsing.
  if (skin.extra === 'glow' && frame % 2 === 0) {
    for (let y = 0; y < at.height; y += 1) {
      for (let x = 0; x < at.width; x += 1) {
        const near = [x > 0 ? figure[y * at.width + x - 1] : NONE, x + 1 < at.width ? figure[y * at.width + x + 1] : NONE, figure[(y - 1) * at.width + x], figure[(y + 1) * at.width + x]]

        if (near.some(c => c !== undefined && c !== NONE)) {
          px[y * at.width + x] = 0x1f7a3a
        }
      }
    }
  }

  figure.forEach((c, i) => {
    if (c !== NONE) {
      px[i] = c
    }
  })

  react(painter(px, at), reaction, frame, true)

  return { px, width: at.width, height: at.height }
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

function toBase64(bytes: Uint8Array): string {
  let out = ''

  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!
    const b = bytes[i + 1]
    const c = bytes[i + 2]
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0)
    out += BASE64[(n >> 18) & 63]! + BASE64[(n >> 12) & 63]!
    out += b === undefined ? '=' : BASE64[(n >> 6) & 63]!
    out += c === undefined ? '=' : BASE64[n & 63]!
  }

  return out
}

const TOP = 0x2580 // ▀
const BOTTOM = 0x2584 // ▄
const SPACE = 0x20

/** Packs pixels two to a cell, as Raster's `cells`: base64 of [codePoint, fg, bg] u32 triplets. */
export function toCells(px: Pixels, width = WIDTH, height = HEIGHT): string {
  const columns = width
  const rows = height / 2
  const words = new Uint32Array(columns * rows * 3)

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < columns; col += 1) {
      const top = px[row * 2 * width + col]!
      const bottom = px[(row * 2 + 1) * width + col]!
      const at = (row * columns + col) * 3

      if (top === NONE && bottom === NONE) {
        words.set([SPACE, DEFAULT, DEFAULT], at)
      } else if (bottom === NONE) {
        words.set([TOP, top, DEFAULT], at)
      } else if (top === NONE) {
        words.set([BOTTOM, bottom, DEFAULT], at)
      } else {
        words.set([TOP, top, bottom], at)
      }
    }
  }

  // Little-endian, as the Raster reads it.
  const bytes = new Uint8Array(words.length * 4)
  const view = new DataView(bytes.buffer)
  words.forEach((w, i) => view.setUint32(i * 4, w, true))

  return toBase64(bytes)
}

/** A frame ready for a Raster or a blit, and the Raster's size: the crab's 38×14, or Klaudia's larger one. */
export function petRaster(
  skin: Skin,
  mood: Mood,
  activity: Activity,
  frame: number,
  reaction: Reaction = 'none',
  character: Character = 'crab',
  columns?: number,
  rows?: number,
): { cells: string; columns: number; rows: number } {
  if (character === 'klaudia') {
    const { px, width, height } = klaudiaPixels(skin, mood, activity, frame, reaction, columns, rows)
    return { cells: toCells(px, width, height), columns: width, rows: height / 2 }
  }

  return { cells: toCells(crabPixels(skin, mood, activity, frame, reaction)), columns: COLUMNS, rows: ROWS }
}

/** A frame's cells only. */
export const crabCells = (
  skin: Skin,
  mood: Mood,
  activity: Activity,
  frame: number,
  reaction: Reaction = 'none',
  character: Character = 'crab',
): string => petRaster(skin, mood, activity, frame, reaction, character).cells
