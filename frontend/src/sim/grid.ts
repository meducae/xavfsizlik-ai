/**
 * Occupancy grid, wall-distance transform and per-exit flow fields.
 *
 * Flow field: Dijkstra from the exit portal over walkable cells (8-connected,
 * no corner cutting), with a cost penalty close to walls so routes keep a
 * natural clearance. The direction at each cell is the weighted descent
 * toward lower-distance neighbours.
 */
import type { ExitId, Rect, TwinConfig, VenueDef } from './types'

export interface Grid {
  cols: number
  rows: number
  cell: number
  /** 1 = solid (wall, closed door, closed gate, column, furniture). */
  solid: Uint8Array
  /** Distance from cell centre to the nearest solid cell surface, metres. */
  wallDist: Float32Array
  /** Unit gradient of wallDist (points away from walls). */
  wallGx: Float32Array
  wallGy: Float32Array
}

export interface FlowField {
  exit: ExitId
  dist: Float64Array // metres (cost-weighted); Infinity = unreachable
  dx: Float32Array
  dy: Float32Array
}

const SQRT2 = Math.SQRT2

export function rectCells(grid: { cols: number; rows: number; cell: number }, r: Rect, fn: (i: number, j: number) => void) {
  const { cols, rows, cell } = grid
  const i0 = Math.max(0, Math.ceil(r[0] / cell - 0.5))
  const i1 = Math.min(cols - 1, Math.floor(r[2] / cell - 0.5 - 1e-9))
  const j0 = Math.max(0, Math.ceil(r[1] / cell - 0.5))
  const j1 = Math.min(rows - 1, Math.floor(r[3] / cell - 0.5 - 1e-9))
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(i, j)
}

export function buildGrid(venue: VenueDef, config: Pick<TwinConfig, 'exits' | 'corridors'>): Grid {
  const cell = venue.cellM
  const cols = Math.round(venue.widthM / cell)
  const rows = Math.round(venue.heightM / cell)
  const solid = new Uint8Array(cols * rows)
  const g = { cols, rows, cell }
  const mark = (r: Rect) => rectCells(g, r, (i, j) => (solid[j * cols + i] = 1))
  for (const w of venue.walls) mark(w.rect)
  for (const c of venue.columns) {
    rectCells(g, [c.x - c.r - cell, c.y - c.r - cell, c.x + c.r + cell, c.y + c.r + cell], (i, j) => {
      const x = (i + 0.5) * cell
      const y = (j + 0.5) * cell
      if (Math.hypot(x - c.x, y - c.y) <= c.r) solid[j * cols + i] = 1
    })
  }
  // one-way entrances: arrivals appear inside, nobody leaves through them
  for (const e of venue.entrances) mark(e.portal)
  for (const ex of venue.exits) if (!config.exits[ex.id]) mark(ex.portal)
  for (const gt of venue.gates) if (!config.corridors[gt.corridor]) mark(gt.rect)

  const wallDist = distanceTransform(solid, cols, rows, cell)
  const wallGx = new Float32Array(cols * rows)
  const wallGy = new Float32Array(cols * rows)
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i
      if (solid[k]) continue
      const l = i > 0 ? wallDist[k - 1] : 0
      const r = i < cols - 1 ? wallDist[k + 1] : 0
      const u = j > 0 ? wallDist[k - cols] : 0
      const d = j < rows - 1 ? wallDist[k + cols] : 0
      const gx = r - l
      const gy = d - u
      const n = Math.hypot(gx, gy)
      if (n > 1e-6) {
        wallGx[k] = gx / n
        wallGy[k] = gy / n
      }
    }
  }
  return { cols, rows, cell, solid, wallDist, wallGx, wallGy }
}

/** Two-pass chamfer distance (cells) → metres to the nearest solid surface. */
function distanceTransform(solid: Uint8Array, cols: number, rows: number, cell: number) {
  const INF = 1e9
  const d = new Float32Array(cols * rows)
  for (let k = 0; k < d.length; k++) d[k] = solid[k] ? 0 : INF
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= cols || j >= rows ? 0 : d[j * cols + i]) // outside = wall
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i
      if (d[k] === 0) continue
      d[k] = Math.min(d[k], at(i - 1, j) + 1, at(i, j - 1) + 1, at(i - 1, j - 1) + SQRT2, at(i + 1, j - 1) + SQRT2)
    }
  for (let j = rows - 1; j >= 0; j--)
    for (let i = cols - 1; i >= 0; i--) {
      const k = j * cols + i
      if (d[k] === 0) continue
      d[k] = Math.min(d[k], at(i + 1, j) + 1, at(i, j + 1) + 1, at(i + 1, j + 1) + SQRT2, at(i - 1, j + 1) + SQRT2)
    }
  // centre-to-centre distance in cells → distance to the solid cell's surface
  for (let k = 0; k < d.length; k++) d[k] = d[k] === 0 ? 0 : Math.max(0, (d[k] - 0.5) * cell)
  return d
}

/** Min-heap keyed by float priority. */
class Heap {
  private k: number[] = []
  private p: number[] = []
  get size() {
    return this.k.length
  }
  push(key: number, pri: number) {
    const k = this.k
    const p = this.p
    k.push(key)
    p.push(pri)
    let i = k.length - 1
    while (i > 0) {
      const par = (i - 1) >> 1
      if (p[par] <= p[i]) break
      ;[k[par], k[i]] = [k[i], k[par]]
      ;[p[par], p[i]] = [p[i], p[par]]
      i = par
    }
  }
  pop(): [number, number] {
    const k = this.k
    const p = this.p
    const top: [number, number] = [k[0], p[0]]
    const lk = k.pop()!
    const lp = p.pop()!
    if (k.length) {
      k[0] = lk
      p[0] = lp
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        const r = l + 1
        let m = i
        if (l < k.length && p[l] < p[m]) m = l
        if (r < k.length && p[r] < p[m]) m = r
        if (m === i) break
        ;[k[m], k[i]] = [k[i], k[m]]
        ;[p[m], p[i]] = [p[i], p[m]]
        i = m
      }
    }
    return top
  }
}

const NB: [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, SQRT2],
  [1, -1, SQRT2],
  [-1, 1, SQRT2],
  [-1, -1, SQRT2],
]

/** Passable 8-neighbour step from (i,j) by (di,dj), with no corner cutting. */
export function canStep(grid: Grid, i: number, j: number, di: number, dj: number) {
  const { cols, rows, solid } = grid
  const ni = i + di
  const nj = j + dj
  if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) return false
  if (solid[nj * cols + ni]) return false
  if (di !== 0 && dj !== 0) {
    if (solid[j * cols + ni] || solid[nj * cols + i]) return false
  }
  return true
}

export function buildFlowField(grid: Grid, portal: Rect, exit: ExitId, outward: [number, number]): FlowField {
  const { cols, rows, cell, solid, wallDist } = grid
  const n = cols * rows
  const dist = new Float64Array(n).fill(Infinity)
  const heap = new Heap()
  rectCells(grid, portal, (i, j) => {
    const k = j * cols + i
    if (!solid[k]) {
      dist[k] = 0
      heap.push(k, 0)
    }
  })
  while (heap.size) {
    const [k, d] = heap.pop()
    if (d > dist[k]) continue
    const i = k % cols
    const j = (k - i) / cols
    for (const [di, dj, len] of NB) {
      if (!canStep(grid, i, j, di, dj)) continue
      const nk = (j + dj) * cols + (i + di)
      const clearance = wallDist[nk]
      const penalty = 1 + 1.6 * Math.max(0, 1 - clearance / 1.1)
      const nd = d + len * cell * penalty
      if (nd < dist[nk]) {
        dist[nk] = nd
        heap.push(nk, nd)
      }
    }
  }
  const dx = new Float32Array(n)
  const dy = new Float32Array(n)
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i
      if (solid[k] || !Number.isFinite(dist[k])) continue
      if (dist[k] === 0) {
        dx[k] = outward[0]
        dy[k] = outward[1]
        continue
      }
      let vx = 0
      let vy = 0
      for (const [di, dj, len] of NB) {
        if (!canStep(grid, i, j, di, dj)) continue
        const nk = (j + dj) * cols + (i + di)
        const drop = dist[k] - dist[nk]
        if (drop > 0) {
          const w = drop / len
          vx += (di / len) * w
          vy += (dj / len) * w
        }
      }
      const m = Math.hypot(vx, vy)
      if (m > 1e-9) {
        dx[k] = vx / m
        dy[k] = vy / m
      }
    }
  }
  return { exit, dist, dx, dy }
}

/** Cell index for a point, or -1 outside the grid. */
export function cellAt(grid: Grid, x: number, y: number) {
  const i = Math.floor(x / grid.cell)
  const j = Math.floor(y / grid.cell)
  if (i < 0 || j < 0 || i >= grid.cols || j >= grid.rows) return -1
  return j * grid.cols + i
}

export function isSolidAt(grid: Grid, x: number, y: number) {
  const k = cellAt(grid, x, y)
  return k < 0 || grid.solid[k] === 1
}
