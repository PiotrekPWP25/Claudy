import type { Activity, Reaction } from '../types'
import type { Mood } from './pet.js'

// Klaudia, the tsundere assistant: the second character beside the crab.
// She is drawn once, as SVG in a 12-unit-wide box (x 0..12, y -1.8..14), and the
// terminal rasterizes the same drawing (see raster.ts), so both look alike.
// Moods become her two faces: "dere" (smiling, waving) when the limit is used,
// "tsun" (arms crossed, hmph) when it is not yet, and a calm little smile, never sad,
// when there is no streak: a new one can start today.

/** Her colors, taken from the reference art. */
export const K = {
  hair: '#f4845f',
  hairShade: '#dc603c',
  hairLight: '#f9b79a',
  skin: '#fde4da',
  skinShade: '#f3bfa6',
  eye: '#2ec4b6',
  eyeLight: '#8ee6da',
  eyeDark: '#0b4a44',
  lash: '#2d1b2e',
  bow: '#2ec4b6',
  bowDark: '#1a9e8f',
  blazer: '#2e3156',
  blazerLight: '#3e4174',
  blazerDark: '#23264a',
  shirt: '#ffffff',
  blush: '#f9a8b8',
  mouth: '#9f1239',
  anger: '#ef4444',
} as const

/** Her face: dere beams, tsun frowns with a blush, calm smiles a little. */
export type Face = 'dere' | 'tsun' | 'calm'

/**
 * How her arms are held. `chin` is a hand under the chin while she thinks; `type` is typing
 * on the laptop on the desk in front of her; `clip`, the terminal's, is writing on a clipboard.
 */
export type Pose = 'wave' | 'down' | 'crossed' | 'type' | 'raised' | 'chin' | 'clip'

/** The face for a mood, an activity and a reaction: a scare makes her angry, praise makes her smile. */
export function faceOf(mood: Mood, activity: Activity, reaction: Reaction): Face {
  if (reaction === 'oops') {
    return 'tsun'
  }

  if (reaction === 'party' || reaction === 'love') {
    return 'dere'
  }

  if (activity === 'coding') {
    return 'tsun'
  }

  if (activity !== 'idle') {
    return 'dere'
  }

  return mood === 'happy' ? 'dere' : mood === 'hungry' ? 'tsun' : 'calm'
}

/** The arms for a mood, an activity and a reaction. A party always waves. */
export function poseOf(mood: Mood, activity: Activity, reaction: Reaction): Pose {
  if (activity === 'coding') {
    return 'type'
  }

  if (activity === 'painting' || activity === 'planning') {
    return 'raised'
  }

  if (activity === 'thinking') {
    return 'chin'
  }

  if (reaction === 'party') {
    return 'wave'
  }

  return mood === 'happy' ? 'wave' : mood === 'hungry' ? 'crossed' : 'down'
}

const n = (v: number): number => +v.toFixed(3)

/** Draws the left-side parts again, mirrored to the right around x = 6. */
const MIRROR = 'matrix(-1 0 0 1 12 0)'

/** Shoulders, where the arms start. */
const SL: [number, number] = [4.15, 6.9]
const SR: [number, number] = [7.85, 6.9]

/**
 * Klaudia as SVG, inside the pet's `.crab` group. A locked skin draws her as a dark shape.
 * Without `frame` she moves by CSS (the pane and the window); with `frame` the motion is
 * baked into the shapes, one picture per frame, for the terminal.
 */
export function klaudiaParts(
  mood: Mood,
  isLocked: boolean,
  activity: Activity,
  reaction: Reaction,
  hasHat: boolean,
  frame?: number,
  isCompact = false,
): string {
  const dark = '#1f2a1f'
  const darker = '#161d16'
  const c = (color: string, locked = dark) => (isLocked ? locked : color)
  const face: Face = isLocked ? 'dere' : faceOf(mood, activity, reaction)
  const wide: Pose = isLocked ? 'down' : poseOf(mood, activity, reaction)
  // In the terminal the props stand in front of her and close by, so she can be drawn larger.
  const pose: Pose = isCompact && activity === 'planning' ? 'clip' : wide
  const isBaked = frame !== undefined
  const beat = isBaked ? frame % 2 : 0
  const isIdleHappy = mood === 'happy' && activity === 'idle'

  const H = c(K.hair)
  const HS = c(K.hairShade, darker)
  const HL = c(K.hairLight)
  const SKIN = c(K.skin)
  const SS = c(K.skinShade, darker)
  const BZ = c(K.blazer, darker)
  const BL = c(K.blazerLight)
  const BD = c(K.blazerDark, darker)
  const W = c(K.shirt)
  const BOW = c(K.bow)
  const BOWD = c(K.bowDark, darker)
  const LASH = c(K.lash, darker)

  const path = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`
  const line = (d: string, stroke: string, width: number) =>
    `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`
  const rect = (x: number, y: number, w: number, h: number, fill: string, rx = 0) =>
    `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"${rx > 0 ? ` rx="${rx}"` : ''} fill="${fill}"/>`
  const ellipse = (cx: number, cy: number, rx: number, ry: number, fill: string) =>
    `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${rx}" ry="${ry}" fill="${fill}"/>`
  const circle = (cx: number, cy: number, r: number, fill: string) => `<circle cx="${n(cx)}" cy="${n(cy)}" r="${r}" fill="${fill}"/>`
  const both = (svg: string) => `${svg}<g transform="${MIRROR}">${svg}</g>`

  // ---- twin tails, behind everything; they sway ----
  const tailArt =
    path('M3.0 1.0 Q1.1 1.2 0.9 4.2 Q0.7 7.4 1.7 10.2 Q2.1 10.9 2.2 9.8 Q2.3 7.2 2.9 4.6 Q3.1 3.0 3.0 1.0 Z', H) +
    line('M2.55 2.2 Q2.35 6.5 2.0 9.5', HS, 0.35) +
    line('M1.5 3.0 Q1.2 5.5 1.6 8.2', HL, 0.25)
  const sway = isBaked && isIdleHappy ? (beat === 0 ? 2.5 : -2.5) : 0
  const tailL = `<g class="tail-l"${sway !== 0 ? ` transform="rotate(${sway} 2.4 1.3)"` : ''}>${tailArt}</g>`
  const tailR = `<g transform="${MIRROR}"><g class="tail-r"${sway !== 0 ? ` transform="rotate(${-sway} 2.4 1.3)"` : ''}>${tailArt}</g></g>`

  // ---- body: blazer, shirt, bow tie, name tag, skirt, legs ----
  const step = isBaked && isIdleHappy ? 0.3 : 0
  const leg = (x: number, shoeX: number, lift: number) =>
    rect(x, 11.85 - lift, 0.6, 1.5, SKIN) + rect(x, 12.8 - lift, 0.6, 0.6, W) + rect(shoeX, 13.3 - lift, 0.95, 0.5, LASH, 0.2)
  const body = [
    rect(5.6, 5.8, 0.8, 0.9, SS),
    path('M4.0 6.75 Q6 6.35 8.0 6.75 Q8.35 7.0 8.3 7.6 L7.95 10.5 H4.05 L3.7 7.6 Q3.65 7.0 4.0 6.75 Z', BZ),
    path('M5.35 6.55 L6 8.4 L6.65 6.55 Z', W),
    both(path('M5.25 6.5 L5.75 7.25 L6 6.6 Z', W)),
    both(path('M5.25 6.6 L4.75 7.3 L6 9.1 L5.5 7.3 Z', BL)),
    both(ellipse(5.72, 6.8, 0.28, 0.18, BOW)),
    circle(6, 6.82, 0.1, BOWD),
    line('M6 6.85 L5.8 7.4 M6 6.85 L6.2 7.4', BOWD, 0.1),
    rect(6.75, 7.65, 0.9, 0.42, W),
    rect(6.75, 7.65, 0.9, 0.1, BOW),
    circle(6, 9.45, 0.09, BD),
    circle(6, 9.95, 0.09, BD),
    path('M4.05 10.35 H7.95 L8.55 11.9 H3.45 Z', BD),
    line('M5.2 10.4 L5.0 11.85 M6 10.4 V11.85 M6.8 10.4 L7.0 11.85', c('#1b1d3a', darker), 0.08),
    `<g class="legs-a">${leg(4.65, 4.45, beat === 0 ? step : 0)}</g>`,
    `<g class="legs-b">${leg(6.75, 6.6, beat === 1 ? step : 0)}</g>`,
  ].join('')

  // ---- head: hair behind, face, bangs, side locks, ahoge, bows ----
  const head = [
    path('M2.7 3.0 Q2.5 -0.1 6 -0.1 Q9.5 -0.1 9.3 3.0 L9.5 6.6 Q9.0 6.9 8.5 6.6 L8.4 4.4 H3.6 L3.5 6.6 Q3.0 6.9 2.5 6.6 Z', HS),
    path('M3.4 2.0 H8.6 V4.5 Q8.3 5.7 6 6.15 Q3.7 5.7 3.4 4.5 Z', SKIN),
    path('M2.7 3.3 Q2.5 -0.2 6 -0.2 Q9.5 -0.2 9.3 3.3 Q9.0 2.4 8.6 2.2 L8.1 3.3 L7.6 2.3 L6.8 3.5 L6.2 2.3 L5.5 3.5 L4.8 2.3 L4.2 3.3 L3.6 2.2 Q3.0 2.4 2.7 3.3 Z', H),
    both(path('M2.75 2.8 Q2.6 4.8 3.1 6.5 L3.6 5.8 Q3.4 4.2 3.7 2.6 Z', H)),
    line('M3.7 1.0 Q6 0.25 8.3 1.0', HL, 0.3),
    line('M5.1 0.6 Q4.8 1.5 5.0 2.4 M6.9 0.6 Q7.2 1.5 7.0 2.4', HS, 0.12),
    hasHat || activity === 'painting' ? '' : path('M5.8 -0.1 Q5.3 -1.6 7.3 -1.8 Q6.1 -1.2 6.4 -0.1 Z', H),
    both(
      ellipse(2.4, 1.05, 0.5, 0.38, BOW) +
        ellipse(3.4, 1.05, 0.5, 0.38, BOW) +
        path('M2.9 1.2 L2.55 2.2 L2.9 1.95 L3.25 2.2 Z', BOWD) +
        circle(2.9, 1.15, 0.2, BOWD),
    ),
  ].join('')

  // ---- eyes: looking right at the props while at work, up while thinking ----
  const isWork = activity === 'coding' || activity === 'painting' || activity === 'planning'
  const dx = isWork && !isLocked ? 0.12 : 0
  // Up while thinking, down at the laptop while coding.
  const dy = isLocked ? 0 : activity === 'thinking' ? -0.12 : activity === 'coding' ? 0.12 : 0
  const eye = (cx: number, side: 1 | -1) => {
    const cy = 4.25
    const ix = cx + dx
    const iy = cy + dy
    return [
      ellipse(cx, cy, 0.62, 0.7, c('#ffffff', darker)),
      ellipse(ix, iy + 0.05, 0.5, 0.63, c(K.eye, darker)),
      ellipse(ix, iy + 0.4, 0.42, 0.25, c(K.eyeLight, darker)),
      ellipse(ix, iy + 0.05, 0.24, 0.36, c(K.eyeDark, darker)),
      circle(ix - 0.18, iy - 0.25, 0.16, c('#ffffff', darker)),
      circle(ix + 0.2, iy + 0.33, 0.07, c('#ffffff', darker)),
      line(`M${n(cx - 0.75)} ${n(cy - 0.42)} Q${n(cx)} ${n(cy - 0.98)} ${n(cx + 0.75)} ${n(cy - 0.42)}`, LASH, 0.26),
      line(`M${n(cx - side * 0.72)} ${n(cy - 0.45)} L${n(cx - side * 0.98)} ${n(cy - 0.28)}`, LASH, 0.16),
    ].join('')
  }
  const lid = (cx: number) => ellipse(cx, 4.25, 0.72, 0.8, SKIN) + line(`M${n(cx - 0.65)} 4.35 Q${n(cx)} 4.65 ${n(cx + 0.65)} 4.35`, LASH, 0.2)
  // Closed lids, now and then: by CSS in the pane, on one frame in twelve in the terminal.
  const lids = isLocked ? '' : isBaked ? (frame % 12 === 11 ? lid(4.75) + lid(7.25) : '') : `<g class="lids">${lid(4.75)}${lid(7.25)}</g>`

  const brow = (d: string) => both(line(d, LASH, 0.2))
  const brows: Record<Face, string> = {
    dere: brow('M4.15 3.15 Q4.75 2.9 5.35 3.1'),
    tsun: brow('M4.05 2.95 L5.45 3.35'),
    calm: brow('M4.15 3.1 Q4.75 2.95 5.35 3.1'),
  }
  const mouth = isLocked
    ? ''
    : reaction === 'party'
      ? path('M5.6 5.35 Q6 6.0 6.4 5.35 Z', K.mouth)
      : face === 'dere'
        ? line('M5.65 5.4 Q6 5.7 6.35 5.4', LASH, 0.16)
        : face === 'tsun'
          ? line('M5.55 5.5 Q5.78 5.3 6 5.5 Q6.22 5.7 6.45 5.5', LASH, 0.16)
          : line('M5.75 5.45 Q6 5.6 6.25 5.45', LASH, 0.16)
  const blush =
    isLocked
      ? ''
      : both(`<ellipse cx="4.3" cy="5.05" rx="0.42" ry="0.2" fill="${K.blush}" fill-opacity="0.85"/>` + line('M4.1 5.18 L4.22 4.95 M4.32 5.18 L4.44 4.95', '#f472b6', 0.06))
  const nose = line('M6.02 4.95 L6.08 5.1', SS, 0.1)

  // ---- arms: a sleeve from the shoulder, a cuff and a hand ----
  const limb = ([sx, sy]: [number, number], hx: number, hy: number, color = BZ, hasHand = true) => {
    const len = Math.hypot(hx - sx, hy - sy)
    const deg = (Math.atan2(hy - sy, hx - sx) * 180) / Math.PI
    const hand = hasHand ? rect(len - 0.62, -0.42, 0.25, 0.84, W) + circle(len, 0, 0.36, SKIN) : ''
    return `<g transform="translate(${n(sx)} ${n(sy)}) rotate(${n(deg)})">${rect(-0.1, -0.4, len - (hasHand ? 0.3 : -0.3), 0.8, color, 0.35)}${hand}</g>`
  }
  const down = (side: 'l' | 'r') => (side === 'l' ? limb(SL, 3.55, 10.3) : limb(SR, 8.45, 10.3))
  const up = beat * 0.35
  const tap = beat * 0.2
  const arms: Record<Pose, string> = {
    wave: `<g class="claw-l">${limb(SL, 2.3, 4.4 - up)}</g><g class="claw-r">${limb(SR, 9.7, 4.4 - up)}</g>`,
    down: `<g class="claw-l">${down('l')}</g><g class="claw-r">${down('r')}</g>`,
    // Her signature pose: arms crossed under the name tag.
    crossed: `<g class="arms-crossed">${limb(SL, 3.95, 9.0, BZ, false)}${limb(SR, 8.05, 9.0, BZ, false)}${limb([8.05, 8.7], 4.1, 8.7, BD, false)}${limb([3.95, 9.05], 8.3, 8.8, BL)}</g>`,
    // The right hand up at the easel or the whiteboard, with the brush or the marker.
    raised: `<g class="claw-l">${down('l')}</g><g class="k-paint">${limb(SR, 10.75 + beat * 0.25, 4.35)}</g>`,
    chin: `<g class="claw-l">${down('l')}</g><g class="arm-r">${limb(SR, 8.35, 8.7, BZ, false)}${limb([8.35, 8.7], 7.15, 5.8)}</g>`,
    // Typing on the laptop on the desk: elbows out, the hands behind the lid.
    type: `<g class="claw-l">${limb(SL, 3.45, 8.55, BZ, false)}${limb([3.45, 8.55], 5.0, 9.2 + (0.2 - tap))}</g><g class="claw-r">${limb(SR, 8.55, 8.55, BZ, false)}${limb([8.55, 8.55], 7.0, 9.2 + tap)}</g>`,
    // The left hand holds the clipboard, the right one writes with a pen.
    clip: `${limb(SL, 4.5, 10.7)}${limb(SR, 6.7, 9.3 + beat * 0.25)}${line(`M6.7 ${n(9.3 + beat * 0.25)} L6.25 ${n(8.95 + beat * 0.25)}`, '#1d4ed8', 0.16)}`,
  }

  // The laptop and the desk are hers in both views; the other compact props only in the terminal.
  const props = !isLocked && (isCompact || activity === 'coding') ? compactProps(activity, frame) : { behind: '', front: '', over: '' }

  // The anger mark: "hmph!" when she is tsun with nothing to do.
  const anger = !isLocked && face === 'tsun' && activity === 'idle' && reaction === 'none' && beat === 0 ? ANGER : ''

  return `${tailL}${tailR}${props.behind}${body}${head}${eye(4.75, 1)}${eye(7.25, -1)}${lids}${brows[face]}${nose}${mouth}${blush}${props.front}${arms[pose]}${props.over}${anger}`
}

/**
 * The terminal's props, all within her own box (x -0.5..13.8): a small easel at her side,
 * a laptop or a clipboard in front of her, a thought bubble over her head. `behind` goes
 * under her, `front` between her and her arms, `over` on top.
 */
function compactProps(activity: Activity, baked: number | undefined): { behind: string; front: string; over: string } {
  const frame = baked ?? 0
  const none = { behind: '', front: '', over: '' }
  const stroke = (d: string, color: string, width: number) =>
    `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`

  if (activity === 'thinking') {
    // A thought bubble whose dots light up in turn.
    const dots = [11.5, 12.2, 12.9].map((x, i) => `<circle cx="${x}" cy="-1.2" r="0.22" fill="${frame % 4 > i ? '#334155' : '#94a3b8'}"/>`).join('')
    return {
      ...none,
      over: `<circle cx="9.95" cy="0.75" r="0.22" fill="#e2e8f0"/><circle cx="10.45" cy="0.1" r="0.32" fill="#e2e8f0"/><ellipse cx="12.2" cy="-1.2" rx="1.6" ry="0.95" fill="#e2e8f0"/>${dots}`,
    }
  }

  if (activity === 'coding') {
    // An open laptop on a desk in front of her, its lid towards us; bits of code pop up over it.
    const colors = ['#22c55e', '#38bdf8', '#f472b6']
    const bits =
      baked === undefined
        ? `<g class="bits">${colors.map((c, i) => `<rect class="bit b${i + 1}" x="${4.6 + i * 1.2}" y="${7.1 - (i % 2) * 0.3}" width="0.3" height="0.3" fill="${c}"/>`).join('')}</g>`
        : `<rect x="${4.4 + (frame % 4) * 0.9}" y="${7.1 - (frame % 2) * 0.3}" width="0.3" height="0.3" fill="${colors[frame % 3]}"/>`
    return {
      ...none,
      over: `<g class="laptop">
        <rect x="2.6" y="11" width="0.4" height="2.9" fill="#854d0e"/><rect x="9" y="11" width="0.4" height="2.9" fill="#854d0e"/>
        <rect x="2.2" y="10.3" width="7.6" height="0.45" fill="#a16207"/><rect x="2.2" y="10.75" width="7.6" height="0.25" fill="#854d0e"/>
        <rect x="3.7" y="9.95" width="4.6" height="0.38" rx="0.12" fill="#64748b"/>
        <rect x="4" y="7.55" width="4" height="2.45" rx="0.22" fill="#94a3b8"/><rect x="4" y="7.55" width="4" height="0.2" rx="0.1" fill="#cbd5e1"/>
        <circle cx="6" cy="8.75" r="0.35" fill="#e2e8f0"/>
        ${bits}
      </g>`,
    }
  }

  if (activity === 'painting') {
    // A small easel at her right side; strokes appear on the canvas one by one; a brush in her hand.
    const strokes = [
      ['M10.1 5.2 Q11 3.4 11.8 4.6 T13.1 3.4', '#f59e0b'],
      ['M10.2 3.4 Q11.2 2.9 12 3.7', '#3b82f6'],
      ['M12.4 5.4 Q12.9 4.9 13.1 5.5', '#22c55e'],
    ]
      .slice(0, frame % 4)
      .map(([d, c]) => stroke(d!, c!, 0.3))
      .join('')
    return {
      behind: `${stroke('M10.3 12.9 L11 6.3 M13.4 12.9 L12.7 6.3 M11.85 12.6 V6.3', '#92400e', 0.25)}<rect x="9.7" y="2.5" width="3.9" height="3.7" fill="#f8fafc" stroke="#92400e" stroke-width="0.2"/>${strokes}`,
      front: '',
      over: `${stroke(`M${10.75 + (frame % 2) * 0.25} 4.35 L${11.5 + (frame % 2) * 0.25} 3.7`, '#a16207', 0.18)}<circle cx="${11.55 + (frame % 2) * 0.25}" cy="3.65" r="0.15" fill="#f59e0b"/>`,
    }
  }

  if (activity === 'planning') {
    // A clipboard in front of her: the checklist writes itself, ticking each box.
    const shown = frame % 4
    const rows = [8.55, 9.35, 10.15]
      .map((y, i) => {
        const box = `<rect x="4.7" y="${y - 0.18}" width="0.36" height="0.36" fill="none" stroke="#334155" stroke-width="0.07"/>`
        const text = i < shown ? stroke(`M5.3 ${y} H${6.8 - i * 0.3}`, '#1d4ed8', 0.12) : ''
        const tick = i < shown - 1 ? stroke(`M4.75 ${y} L4.88 ${y + 0.13} L5.12 ${y - 0.2}`, '#16a34a', 0.1) : ''
        return box + text + tick
      })
      .join('')
    return {
      ...none,
      front: `<rect x="4.25" y="7.7" width="3.1" height="3.6" rx="0.2" fill="#a16207"/><rect x="4.5" y="8.1" width="2.6" height="3.0" fill="#f8fafc"/><rect x="5.3" y="7.55" width="1.0" height="0.35" rx="0.1" fill="#94a3b8"/>${rows}`,
    }
  }

  return none
}

/** 💢 over her head, top right. */
export const ANGER = `
  <g class="anger" fill="none" stroke="${K.anger}" stroke-width="0.28" stroke-linecap="round">
    <path d="M9.6 -0.8 Q10 -0.8 10 -1.2"/><path d="M10.6 -1.2 Q10.6 -0.8 11 -0.8"/>
    <path d="M9.6 -0.2 Q10 -0.2 10 0.2"/><path d="M11 -0.2 Q10.6 -0.2 10.6 0.2"/>
  </g>`

/** Glasses for thinking, over her eyes. */
export const KLAUDIA_GLASSES = `
  <g class="glasses">
    <rect x="4.0" y="3.5" width="1.5" height="1.45" rx="0.35" fill="#ffffff" fill-opacity="0.12" stroke="#1e293b" stroke-width="0.18"/>
    <rect x="6.5" y="3.5" width="1.5" height="1.45" rx="0.35" fill="#ffffff" fill-opacity="0.12" stroke="#1e293b" stroke-width="0.18"/>
    <rect x="5.5" y="4.05" width="1" height="0.16" fill="#1e293b"/>
  </g>`

/** Her own motion on top of the shared one: arms swing from the shoulders, tails sway, eyes blink. */
export function klaudiaMotion(activity: Activity): string {
  const bits =
    activity === 'coding' ? '.bit { animation: rise 1.2s ease-out infinite; } .b2 { animation-delay: 0.4s; } .b3 { animation-delay: 0.8s; }' : ''
  const paint =
    activity === 'painting'
      ? '.k-paint { transform-box: view-box; transform-origin: 7.85px 6.9px; animation: dab 0.9s ease-in-out infinite; }'
      : activity === 'planning'
        ? '.k-paint { transform-box: view-box; transform-origin: 7.85px 6.9px; animation: scribble 0.5s ease-in-out infinite; }'
        : ''

  return `
  .klaudia .claw-l { transform-box: view-box; transform-origin: 4.15px 6.9px; }
  .klaudia .claw-r { transform-box: view-box; transform-origin: 7.85px 6.9px; }
  .tail-l, .tail-r { transform-box: fill-box; transform-origin: 70% 0%; animation: sway 2.4s ease-in-out infinite; }
  .tail-r { animation-delay: 0.4s; }
  .lids { opacity: 0; animation: lids 4.5s steps(1) infinite; }
  .anger { animation: twinkle 0.9s ease-in-out infinite; }
  ${paint}
  ${bits}
  @keyframes lids { 0%, 95% { opacity: 0; } 96%, 100% { opacity: 1; } }`
}

/** How far up the crab's hats move to sit on her head, and the beret. */
export const HAT_LIFT = 2
export const BERET_LIFT = 1.6
/** How far down the props move, to stand at her height. */
export const STAGE_DROP = 2.5

/** The wardrobe and stage boxes for Klaudia: she is taller than the crab, and the hats sit higher. */
export function klaudiaView(extra: string, isStage: boolean): [number, number, number, number] {
  if (isStage) {
    return extra === 'wizard' ? [-1.5, -8, 22, 22.2] : [-1.5, -5.5, 22, 19.7]
  }

  return extra === 'wizard' ? [-0.5, -7.9, 13, 22] : extra === 'propeller' || extra === 'santa' || extra === 'reindeer' ? [-0.5, -5.4, 13, 19.5] : [-0.5, -2.2, 13, 16.3]
}
