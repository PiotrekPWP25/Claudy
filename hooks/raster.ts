// A small SVG rasterizer for the terminal: it draws the subset of SVG that
// klaudia.ts writes (g with transform, rect with rx, circle, ellipse, path with
// M L H V Q T C Z, fill, fill-opacity, stroke and stroke-width) into a grid of
// 0xRRGGBB pixels, -1 for none. Each pixel takes several samples, so edges blend
// and thin lines still show.

const NONE = -1

type Matrix = [number, number, number, number, number, number]
type Point = [number, number]
type Subpath = { points: Point[]; isClosed: boolean }
type Style = { fill: string; stroke: string; width: number; opacity: number; m: Matrix }

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

const multiply = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
]

const apply = (m: Matrix, [x, y]: Point): Point => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]

function parseTransform(text: string): Matrix {
  let m: Matrix = IDENTITY

  for (const [, name, args] of text.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const v = args!.split(/[\s,]+/).filter(Boolean).map(Number)

    if (name === 'translate') {
      m = multiply(m, [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0])
    } else if (name === 'scale') {
      m = multiply(m, [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0])
    } else if (name === 'rotate') {
      const a = ((v[0] ?? 0) * Math.PI) / 180
      const [cx, cy] = [v[1] ?? 0, v[2] ?? 0]
      m = multiply(m, [1, 0, 0, 1, cx, cy])
      m = multiply(m, [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0])
      m = multiply(m, [1, 0, 0, 1, -cx, -cy])
    } else if (name === 'matrix' && v.length === 6) {
      m = multiply(m, v as Matrix)
    }
  }

  return m
}

const hex = (color: string): number | undefined => {
  const c = color.trim()

  if (/^#[0-9a-f]{6}$/i.test(c)) {
    return parseInt(c.slice(1), 16)
  }

  if (/^#[0-9a-f]{3}$/i.test(c)) {
    return parseInt(
      c
        .slice(1)
        .split('')
        .map(d => d + d)
        .join(''),
      16,
    )
  }

  return c === 'black' ? 0 : c === 'white' ? 0xffffff : undefined
}

function ellipsePoints(cx: number, cy: number, rx: number, ry: number): Point[] {
  return Array.from({ length: 28 }, (_, i): Point => {
    const a = (i / 28) * Math.PI * 2
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]
  })
}

function rectPoints(x: number, y: number, w: number, h: number, rx: number): Point[] {
  const r = Math.min(rx, w / 2, h / 2)

  if (r <= 0) {
    return [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ]
  }

  const out: Point[] = []
  const corners: [number, number, number][] = [
    [x + w - r, y + r, -Math.PI / 2],
    [x + w - r, y + h - r, 0],
    [x + r, y + h - r, Math.PI / 2],
    [x + r, y + r, Math.PI],
  ]

  for (const [cx, cy, start] of corners) {
    for (let i = 0; i <= 4; i += 1) {
      const a = start + (i / 4) * (Math.PI / 2)
      out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)])
    }
  }

  return out
}

/** A path's `d` as flattened subpaths. */
function pathPoints(d: string): Subpath[] {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? []
  const out: Subpath[] = []
  let current: Point[] = []
  let x = 0
  let y = 0
  let startX = 0
  let startY = 0
  let lastControl: Point | undefined
  let command = ''
  let i = 0

  const num = () => Number(tokens[i++])
  const flush = (isClosed: boolean) => {
    if (current.length > 1) {
      out.push({ points: current, isClosed })
    }
    current = []
  }
  const quad = (cx: number, cy: number, ex: number, ey: number) => {
    for (let s = 1; s <= 8; s += 1) {
      const t = s / 8
      const u = 1 - t
      current.push([u * u * x + 2 * u * t * cx + t * t * ex, u * u * y + 2 * u * t * cy + t * t * ey])
    }
    lastControl = [cx, cy]
    x = ex
    y = ey
  }

  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i]!)) {
      command = tokens[i++]!
    }

    const rel = command === command.toLowerCase()
    const ox = rel ? x : 0
    const oy = rel ? y : 0

    switch (command.toUpperCase()) {
      case 'M': {
        flush(false)
        x = ox + num()
        y = oy + num()
        startX = x
        startY = y
        current.push([x, y])
        // Further pairs after M are lines.
        command = rel ? 'l' : 'L'
        lastControl = undefined
        break
      }
      case 'L':
        x = ox + num()
        y = oy + num()
        current.push([x, y])
        lastControl = undefined
        break
      case 'H':
        x = (rel ? x : 0) + num()
        current.push([x, y])
        lastControl = undefined
        break
      case 'V':
        y = (rel ? y : 0) + num()
        current.push([x, y])
        lastControl = undefined
        break
      case 'Q': {
        const cx = ox + num()
        const cy = oy + num()
        quad(cx, cy, ox + num(), oy + num())
        break
      }
      case 'T': {
        const [cx, cy] = lastControl === undefined ? [x, y] : [2 * x - lastControl[0], 2 * y - lastControl[1]]
        quad(cx, cy, ox + num(), oy + num())
        break
      }
      case 'C': {
        const [c1x, c1y, c2x, c2y, ex, ey] = [ox + num(), oy + num(), ox + num(), oy + num(), ox + num(), oy + num()]
        for (let s = 1; s <= 10; s += 1) {
          const t = s / 10
          const u = 1 - t
          current.push([
            u * u * u * x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * ex,
            u * u * u * y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * ey,
          ])
        }
        x = ex
        y = ey
        lastControl = undefined
        break
      }
      case 'Z':
        x = startX
        y = startY
        flush(true)
        current = [[x, y]]
        lastControl = undefined
        break
      default:
        // Unknown command: skip its token.
        i += 1
    }
  }

  flush(false)
  return out
}

/** Where the drawing lands: `scale` pixels per unit, the unit origin at pixel (ox, oy). */
export type Placement = { width: number; height: number; scale: number; ox: number; oy: number }

/** Samples per pixel along each side. */
const SS = 3

/**
 * Draws `svg` over `px` (row-major, `width` × `height`). Pixels already set stay
 * under the drawing; a pixel the drawing covers less than half of is left as it was.
 */
export function rasterize(svg: string, px: Int32Array, at: Placement): void {
  const sw = at.width * SS
  const sh = at.height * SS
  const samples = new Int32Array(sw * sh).fill(NONE)
  const base: Matrix = [at.scale * SS, 0, 0, at.scale * SS, at.ox * SS, at.oy * SS]
  const stack: Style[] = [{ fill: '#000000', stroke: 'none', width: 1, opacity: 1, m: base }]

  const paint = (sx: number, sy: number, color: number, opacity: number) => {
    const at = sy * sw + sx
    const under = samples[at]!

    // See-through paint blends with what is under it; over nothing it shows only when mostly opaque.
    if (opacity >= 0.99) {
      samples[at] = color
    } else if (under !== NONE) {
      samples[at] = mix(under, color, opacity)
    } else if (opacity >= 0.5) {
      samples[at] = color
    }
  }

  const fillPolys = (polys: Point[][], color: number, opacity: number) => {
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]

    for (const poly of polys) {
      for (const [x, y] of poly) {
        x0 = Math.min(x0, x)
        y0 = Math.min(y0, y)
        x1 = Math.max(x1, x)
        y1 = Math.max(y1, y)
      }
    }

    for (let sy = Math.max(0, Math.floor(y0)); sy <= Math.min(sh - 1, Math.ceil(y1)); sy += 1) {
      const py = sy + 0.5
      // Crossings of this sample row with every edge; even-odd between them.
      const xs: number[] = []

      for (const poly of polys) {
        for (let k = 0; k < poly.length; k += 1) {
          const [ax, ay] = poly[k]!
          const [bx, by] = poly[(k + 1) % poly.length]!

          if (ay <= py !== by <= py) {
            xs.push(ax + ((py - ay) / (by - ay)) * (bx - ax))
          }
        }
      }

      xs.sort((a, b) => a - b)

      for (let k = 0; k + 1 < xs.length; k += 2) {
        for (let sx = Math.max(0, Math.ceil(xs[k]! - 0.5)); sx <= Math.min(sw - 1, Math.floor(xs[k + 1]! - 0.5)); sx += 1) {
          paint(sx, sy, color, opacity)
        }
      }
    }
  }

  const strokeLines = (lines: Point[][], closed: boolean[], color: number, half: number) => {
    for (let l = 0; l < lines.length; l += 1) {
      const pts = lines[l]!
      const count = closed[l] ? pts.length : pts.length - 1

      for (let k = 0; k < count; k += 1) {
        const [ax, ay] = pts[k]!
        const [bx, by] = pts[(k + 1) % pts.length]!
        const dx = bx - ax
        const dy = by - ay
        const len2 = dx * dx + dy * dy

        for (let sy = Math.max(0, Math.floor(Math.min(ay, by) - half)); sy <= Math.min(sh - 1, Math.ceil(Math.max(ay, by) + half)); sy += 1) {
          for (let sx = Math.max(0, Math.floor(Math.min(ax, bx) - half)); sx <= Math.min(sw - 1, Math.ceil(Math.max(ax, bx) + half)); sx += 1) {
            const px = sx + 0.5
            const py = sy + 0.5
            const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2))
            const ex = ax + t * dx - px
            const ey = ay + t * dy - py

            if (ex * ex + ey * ey <= half * half) {
              paint(sx, sy, color, 1)
            }
          }
        }
      }
    }
  }

  for (const [, closing, tag, attrText = '', selfClosing] of svg.matchAll(/<(\/?)(g|rect|ellipse|circle|path)\b([^>]*?)(\/?)>/g)) {
    if (closing === '/') {
      if (tag === 'g' && stack.length > 1) {
        stack.pop()
      }
      continue
    }

    const attrs: Record<string, string> = {}

    for (const [, key, value] of attrText.matchAll(/([\w-]+)="([^"]*)"/g)) {
      attrs[key!] = value!
    }

    const parent = stack[stack.length - 1]!
    const style: Style = {
      fill: attrs.fill ?? parent.fill,
      stroke: attrs.stroke ?? parent.stroke,
      width: attrs['stroke-width'] !== undefined ? Number(attrs['stroke-width']) : parent.width,
      opacity: attrs['fill-opacity'] !== undefined ? Number(attrs['fill-opacity']) : tag === 'g' ? parent.opacity : 1,
      m: attrs.transform !== undefined ? multiply(parent.m, parseTransform(attrs.transform)) : parent.m,
    }

    if (tag === 'g') {
      if (selfClosing !== '/') {
        stack.push(style)
      }
      continue
    }

    const num = (key: string) => Number(attrs[key] ?? 0)
    const subpaths: Subpath[] =
      tag === 'rect'
        ? [{ points: rectPoints(num('x'), num('y'), num('width'), num('height'), num('rx')), isClosed: true }]
        : tag === 'circle'
          ? [{ points: ellipsePoints(num('cx'), num('cy'), num('r'), num('r')), isClosed: true }]
          : tag === 'ellipse'
            ? [{ points: ellipsePoints(num('cx'), num('cy'), num('rx'), num('ry')), isClosed: true }]
            : pathPoints(attrs.d ?? '')
    const placed = subpaths.map(s => s.points.map(p => apply(style.m, p)))
    const fill = style.fill === 'none' ? undefined : hex(style.fill)

    if (fill !== undefined) {
      fillPolys(placed, fill, style.opacity)
    }

    const stroke = style.stroke === 'none' ? undefined : hex(style.stroke)

    if (stroke !== undefined) {
      const scale = Math.sqrt(Math.abs(style.m[0] * style.m[3] - style.m[1] * style.m[2]))
      // At least about one pixel wide, so a thin line still shows in the terminal.
      const half = Math.max((style.width * scale) / 2, SS * 0.45)
      strokeLines(
        placed,
        subpaths.map(s => s.isClosed),
        stroke,
        half,
      )
    }
  }

  // Each pixel: the mean of the samples drawn on it, when they cover enough of it.
  for (let y = 0; y < at.height; y += 1) {
    for (let x = 0; x < at.width; x += 1) {
      let r = 0
      let g = 0
      let b = 0
      let count = 0

      for (let j = 0; j < SS; j += 1) {
        for (let i = 0; i < SS; i += 1) {
          const c = samples[(y * SS + j) * sw + x * SS + i]!

          if (c !== NONE) {
            r += (c >> 16) & 255
            g += (c >> 8) & 255
            b += c & 255
            count += 1
          }
        }
      }

      if (count * 2 > SS * SS) {
        px[y * at.width + x] = (Math.round(r / count) << 16) | (Math.round(g / count) << 8) | Math.round(b / count)
      }
    }
  }
}

function mix(under: number, over: number, t: number): number {
  const ch = (shift: number) => Math.round(((under >> shift) & 255) * (1 - t) + ((over >> shift) & 255) * t)
  return (ch(16) << 16) | (ch(8) << 8) | ch(0)
}
