/**
 * "Markaziy konkurs" — an original, simplified event concourse used by the
 * Digital Twin. 84 × 56 m on a 0.5 m grid.
 *
 *   north  ┌─X2─┬──────────────┬─X1─┬──────────────┬─X3─┐
 *          │ W  │ service block│lobby│ service block│ E  │
 *          │ c  ├──────────────┴────┴──────────────┤ c  X4 (reserve, east)
 *          │ o  ▯        main hall (columns)       ▯ o  │
 *          │ r  │            ⬭ podium               │ r  │
 *          ├gate┴────┬ open ┬──────────┬ open ┬─────┴gate┤
 *          │            entry hall   [desk]              │
 *   south  └──────E1───────────────────────────E2────────┘
 */
import type { TwinConfig, VenueDef, WallDef } from './types'

const W = 84
const H = 56
const T = 0.5 // wall thickness

/** Horizontal wall from x0..x1 at y0..y1 with gaps [a, b]. */
function hwall(y0: number, y1: number, x0: number, x1: number, gaps: [number, number][], height: number, kind: WallDef['kind']): WallDef[] {
  const out: WallDef[] = []
  let x = x0
  for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) {
    if (a > x) out.push({ rect: [x, y0, a, y1], height, kind })
    x = b
  }
  if (x < x1) out.push({ rect: [x, y0, x1, y1], height, kind })
  return out
}
function vwall(x0: number, x1: number, y0: number, y1: number, gaps: [number, number][], height: number, kind: WallDef['kind']): WallDef[] {
  return hwall(x0, x1, y0, y1, gaps, height, kind).map((w) => ({ ...w, rect: [w.rect[1], w.rect[0], w.rect[3], w.rect[2]] }))
}

const OUTER_H = 2.8
const INNER_H = 2.3

export const VENUE: VenueDef = {
  id: 'markaziy-konkurs',
  widthM: W,
  heightM: H,
  cellM: 0.5,
  walls: [
    // outer shell (gaps = exits / entrances)
    ...hwall(0, T, 0, W, [[3.5, 6], [40, 43.5], [78, 80.5]], OUTER_H, 'outer'),
    ...hwall(H - T, H, 0, W, [[20, 26], [58, 64]], OUTER_H, 'outer'),
    ...vwall(0, T, T, H - T, [], OUTER_H, 'outer'),
    ...vwall(W - T, W, T, H - T, [[21, 23.5]], OUTER_H, 'outer'),
    // corridor inner walls with side doorways (doorways are corridor gates)
    ...vwall(8.5, 9, T, 40, [[18, 22]], INNER_H, 'inner'),
    ...vwall(75, 75.5, T, 40, [[18, 22]], INNER_H, 'inner'),
    // service blocks framing the exit lobby
    { rect: [9, T, 34, 7], height: 3.4, kind: 'block' },
    { rect: [50, T, 75, 7], height: 3.4, kind: 'block' },
    // divider between main hall and entry hall with two wide openings
    ...hwall(40, 40.5, 9, 75, [[18, 30], [54, 66]], INNER_H, 'inner'),
    // furniture
    { rect: [36, 46.5, 48, 49], height: 1.1, kind: 'desk' },
    { rect: [38.5, 24.5, 45.5, 29.5], height: 0.7, kind: 'podium' },
  ],
  columns: [20, 32, 52, 64].flatMap((x) => [16, 31].map((y) => ({ x, y, r: 0.45 }))),
  exits: [
    { id: 'X1', portal: [40, 0, 43.5, T], outward: [0, -1], widthM: 3.5, reserve: false },
    { id: 'X2', portal: [3.5, 0, 6, T], outward: [0, -1], widthM: 2.5, reserve: false },
    { id: 'X3', portal: [78, 0, 80.5, T], outward: [0, -1], widthM: 2.5, reserve: false },
    { id: 'X4', portal: [W - T, 21, W, 23.5], outward: [1, 0], widthM: 2.5, reserve: true },
  ],
  entrances: [
    { id: 'E1', portal: [20, H - T, 26, H], spawn: [20.4, 53.6, 25.6, 55.1] },
    { id: 'E2', portal: [58, H - T, 64, H], spawn: [58.4, 53.6, 63.6, 55.1] },
  ],
  zones: [
    { id: 'Z-ENT', rect: [T, 40.5, W - T, H - T] },
    { id: 'Z-HALL', rect: [9, 7, 75, 40] },
    { id: 'Z-WC', rect: [T, T, 8.5, 40.5] },
    { id: 'Z-EC', rect: [75.5, T, W - T, 40.5] },
    { id: 'Z-LOB', rect: [34, T, 50, 7] },
  ],
  gates: [
    { id: 'G-W-S', corridor: 'west', rect: [T, 40, 8.5, 40.5] },
    { id: 'G-W-D', corridor: 'west', rect: [8.5, 18, 9, 22] },
    { id: 'G-E-S', corridor: 'east', rect: [75.5, 40, W - T, 40.5] },
    { id: 'G-E-D', corridor: 'east', rect: [75, 18, 75.5, 22] },
  ],
}

export const EXIT_IDS = ['X1', 'X2', 'X3', 'X4'] as const
export const ZONE_IDS = ['Z-ENT', 'Z-HALL', 'Z-WC', 'Z-EC', 'Z-LOB'] as const

export const DEFAULT_CONFIG: TwinConfig = {
  inflowPmin: 540,
  inflowDurationS: 180,
  entranceSplit: 0.5,
  exits: { X1: true, X2: true, X3: true, X4: false },
  corridors: { west: true, east: true },
  exitFlowPms: 1.3,
  routeWeights: { X1: 0.66, X2: 0.17, X3: 0.17, X4: 0.15 },
  adaptivity: 0.25,
  densityThreshold: 2.5,
  zoneCapacity: { 'Z-ENT': 2000, 'Z-HALL': 3600, 'Z-WC': 520, 'Z-EC': 520, 'Z-LOB': 160 },
  maxS: 900,
}

export function cloneConfig(c: TwinConfig): TwinConfig {
  return {
    ...c,
    exits: { ...c.exits },
    corridors: { ...c.corridors },
    routeWeights: { ...c.routeWeights },
    zoneCapacity: { ...c.zoneCapacity },
  }
}
