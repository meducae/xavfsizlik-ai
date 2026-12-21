/**
 * CrowdSim — agent-based pedestrian simulation for the Digital Twin.
 *
 * - Routing: per-exit flow fields (grid Dijkstra that respects walls, closed
 *   exits and closed corridors), sampled bilinearly.
 * - Motion: social-force model — relaxation toward the desired velocity,
 *   anisotropic exponential repulsion between people, wall repulsion along the
 *   wall-distance gradient, body compression at overlap.
 * - Speed: Weidmann fundamental diagram (speed falls with local density),
 *   hard cap of 1.8 m/s.
 * - Capacity: each exit lets out at most widthM × exitFlowPms persons/s
 *   (token bucket); people wait at the door otherwise.
 * - Conservation: arrived = spawned + backlog; spawned = inside + exited.
 * Deterministic for a given seed and config (fixed dt = 0.1 s).
 */
import { buildFlowField, buildGrid, isSolidAt, type FlowField, type Grid } from './grid'
import { summarize } from './metrics'
import { SimRng, hashU } from './rng'
import { EXIT_IDS, VENUE, ZONE_IDS } from './venue'
import type { DetailedMetrics, ExitDef, ExitId, TimeSeries, TwinConfig, VenueDef, ZoneId } from './types'

export const DT = 0.1
const MAX_AGENTS = 5000
const RADIUS = 0.25
const TAU = 0.5
const A_SOC = 2.0
const B_SOC = 0.35
const LAMBDA = 0.35
const K_BODY = 40
const A_WALL = 2.6
const B_WALL = 0.18
const V_MAX = 1.8
const NEIGH_R = 1.2
const DENS_R = 1.0
const QUEUE_R = 8
const DENS_CELL = 2 // metres, congestion grid

export function weidmann(rho: number) {
  const r = Math.max(rho, 0.05)
  if (r >= 5.4) return 0
  return 1.34 * (1 - Math.exp(-1.913 * (1 / r - 1 / 5.4)))
}

const fieldCache = new Map<string, { grid: Grid; fields: (FlowField | null)[] }>()

function geometryFor(venue: VenueDef, config: TwinConfig) {
  const key = `${venue.id}|${EXIT_IDS.map((e) => (config.exits[e] ? 1 : 0)).join('')}|${config.corridors.west ? 1 : 0}${config.corridors.east ? 1 : 0}`
  let g = fieldCache.get(key)
  if (!g) {
    const grid = buildGrid(venue, config)
    const fields = venue.exits.map((ex) => (config.exits[ex.id] ? buildFlowField(grid, ex.portal, ex.id, ex.outward) : null))
    g = { grid, fields }
    if (fieldCache.size > 24) fieldCache.clear()
    fieldCache.set(key, g)
  }
  return g
}

function emptySeries(): TimeSeries {
  const byExit = () => Object.fromEntries(EXIT_IDS.map((e) => [e, [] as number[]])) as Record<ExitId, number[]>
  return {
    t: [],
    inside: [],
    backlog: [],
    maxDensity: [],
    queue: [],
    queueByExit: byExit(),
    zoneOcc: Object.fromEntries(ZONE_IDS.map((z) => [z, [] as number[]])) as Record<ZoneId, number[]>,
    exitRate: byExit(),
  }
}

export class CrowdSim {
  readonly venue: VenueDef
  readonly config: TwinConfig
  readonly seed: number
  readonly grid: Grid
  readonly fields: (FlowField | null)[]
  /** Separate streams (common random numbers): arrivals and spawn spots are identical across scenarios. */
  private rng: SimRng
  private arrRng: SimRng
  private spawnRng: SimRng

  t = 0
  steps = 0
  n = 0
  // agent state (structure of arrays)
  readonly x = new Float32Array(MAX_AGENTS)
  readonly y = new Float32Array(MAX_AGENTS)
  readonly px = new Float32Array(MAX_AGENTS) // position at the previous step (for render interpolation)
  readonly py = new Float32Array(MAX_AGENTS)
  readonly vx = new Float32Array(MAX_AGENTS)
  readonly vy = new Float32Array(MAX_AGENTS)
  readonly v0 = new Float32Array(MAX_AGENTS)
  readonly rho = new Float32Array(MAX_AGENTS)
  readonly spawnT = new Float32Array(MAX_AGENTS)
  readonly nextRoute = new Float32Array(MAX_AGENTS)
  readonly target = new Int8Array(MAX_AGENTS)
  readonly ids = new Int32Array(MAX_AGENTS)

  arrived = 0
  spawned = 0
  exited = 0
  readonly backlog: number[]
  readonly exitedByExit: Record<ExitId, number> = { X1: 0, X2: 0, X3: 0, X4: 0 }
  private exitedThisSecond: Record<ExitId, number> = { X1: 0, X2: 0, X3: 0, X4: 0 }
  private tokens: number[]
  readonly exitCapacity: number[] // persons / s
  private travelSum = 0
  private travelMax = 0
  private nextId = 1

  readonly inflowEndS: number
  finished = false
  clearedAtS: number | null = null
  readonly series: TimeSeries = emptySeries()
  /** Latest congestion grid, persons/m² per 2×2 m cell (for rendering). */
  readonly densityGrid: Float32Array
  readonly densityCols: number
  readonly densityRows: number
  /** Latest per-exit queue (persons). */
  readonly queueNow: Record<ExitId, number> = { X1: 0, X2: 0, X3: 0, X4: 0 }

  // spatial hash
  private hCols: number
  private hRows: number
  private head: Int32Array
  private next = new Int32Array(MAX_AGENTS)
  private ax = new Float32Array(MAX_AGENTS)
  private ay = new Float32Array(MAX_AGENTS)
  private exitCenter: [number, number][]

  constructor(config: TwinConfig, seed = 7, venue: VenueDef = VENUE) {
    this.venue = venue
    this.config = config
    this.seed = seed
    this.rng = new SimRng(seed)
    this.arrRng = new SimRng((seed ^ 0xa5a5a5a5) >>> 0)
    this.spawnRng = new SimRng((seed ^ 0x5bd1e995) >>> 0)
    const g = geometryFor(venue, config)
    this.grid = g.grid
    this.fields = g.fields
    this.backlog = venue.entrances.map(() => 0)
    this.exitCapacity = venue.exits.map((e) => (config.exits[e.id] ? e.widthM * config.exitFlowPms : 0))
    this.tokens = venue.exits.map(() => 0)
    this.exitCenter = venue.exits.map((e) => [(e.portal[0] + e.portal[2]) / 2, (e.portal[1] + e.portal[3]) / 2])
    this.inflowEndS = config.inflowDurationS
    this.hCols = Math.ceil(venue.widthM / NEIGH_R)
    this.hRows = Math.ceil(venue.heightM / NEIGH_R)
    this.head = new Int32Array(this.hCols * this.hRows)
    this.densityCols = Math.ceil(venue.widthM / DENS_CELL)
    this.densityRows = Math.ceil(venue.heightM / DENS_CELL)
    this.densityGrid = new Float32Array(this.densityCols * this.densityRows)
  }

  get inside() {
    return this.n
  }
  get waitingOutside() {
    return this.backlog.reduce((a, b) => a + b, 0)
  }

  // --- field sampling --------------------------------------------------------
  /** Bilinear sample of a flow-field direction. Returns false if no direction. */
  private sampleDir(f: FlowField, x: number, y: number, out: [number, number]) {
    const { cols, rows, cell } = this.grid
    const fx = x / cell - 0.5
    const fy = y / cell - 0.5
    const i0 = Math.floor(fx)
    const j0 = Math.floor(fy)
    const tx = fx - i0
    const ty = fy - j0
    let vx = 0
    let vy = 0
    for (let dj = 0; dj <= 1; dj++) {
      for (let di = 0; di <= 1; di++) {
        const i = i0 + di
        const j = j0 + dj
        if (i < 0 || j < 0 || i >= cols || j >= rows) continue
        const k = j * cols + i
        const w = (di ? tx : 1 - tx) * (dj ? ty : 1 - ty)
        vx += f.dx[k] * w
        vy += f.dy[k] * w
      }
    }
    const m = Math.hypot(vx, vy)
    if (m < 1e-6) {
      const k = Math.min(rows - 1, Math.max(0, Math.round(fy))) * cols + Math.min(cols - 1, Math.max(0, Math.round(fx)))
      out[0] = f.dx[k]
      out[1] = f.dy[k]
      return f.dx[k] !== 0 || f.dy[k] !== 0
    }
    out[0] = vx / m
    out[1] = vy / m
    return true
  }

  private distTo(f: FlowField, x: number, y: number) {
    const { cols, cell } = this.grid
    const k = Math.floor(y / cell) * cols + Math.floor(x / cell)
    return f.dist[k] ?? Infinity
  }

  private wallSample(x: number, y: number): [number, number, number] {
    const { cols, rows, cell, wallDist, wallGx, wallGy } = this.grid
    const i = Math.min(cols - 1, Math.max(0, Math.floor(x / cell)))
    const j = Math.min(rows - 1, Math.max(0, Math.floor(y / cell)))
    const k = j * cols + i
    // distance from the actual position: centre distance corrected by the offset along the gradient
    const cx = (i + 0.5) * cell
    const cy = (j + 0.5) * cell
    const d = wallDist[k] + (x - cx) * wallGx[k] + (y - cy) * wallGy[k]
    return [Math.max(0, d), wallGx[k], wallGy[k]]
  }

  // --- route choice ------------------------------------------------------------
  private chooseExit(x: number, y: number, u?: number): number {
    const w = this.config.routeWeights
    let total = 0
    const cands: [number, number][] = []
    this.venue.exits.forEach((e, k) => {
      const f = this.fields[k]
      if (!f || !Number.isFinite(this.distTo(f, x, y))) return
      const wk = Math.max(0, w[e.id] ?? 0)
      cands.push([k, wk])
      total += wk
    })
    if (cands.length === 0) return -1
    if (total <= 0) {
      // no preference: nearest reachable exit
      let best = cands[0][0]
      let bd = Infinity
      for (const [k] of cands) {
        const d = this.distTo(this.fields[k]!, x, y)
        if (d < bd) {
          bd = d
          best = k
        }
      }
      return best
    }
    let r = (u ?? this.rng.next()) * total
    for (const [k, wk] of cands) {
      r -= wk
      if (r <= 0) return k
    }
    return cands[cands.length - 1][0]
  }

  private exitQueueCounts() {
    const counts = this.venue.exits.map(() => 0)
    for (let i = 0; i < this.n; i++) {
      for (let k = 0; k < counts.length; k++) {
        const c = this.exitCenter[k]
        const dx = this.x[i] - c[0]
        const dy = this.y[i] - c[1]
        if (dx * dx + dy * dy < 144) counts[k]++
      }
    }
    return counts
  }

  private reroute(i: number, near: number[]) {
    const cur = this.target[i]
    const cost = (k: number) => {
      const f = this.fields[k]
      if (!f || this.exitCapacity[k] <= 0) return Infinity
      const d = this.distTo(f, this.x[i], this.y[i])
      return d / Math.max(this.v0[i], 0.5) + near[k] / this.exitCapacity[k]
    }
    const curCost = cur >= 0 ? cost(cur) : Infinity
    let best = cur
    let bestCost = curCost
    for (let k = 0; k < this.venue.exits.length; k++) {
      const c = cost(k)
      if (c < bestCost) {
        bestCost = c
        best = k
      }
    }
    if (best !== cur && bestCost < curCost * 0.85) this.target[i] = best
  }

  // --- agents --------------------------------------------------------------------
  private addAgent(x: number, y: number) {
    if (this.n >= MAX_AGENTS) return false
    const i = this.n++
    this.x[i] = this.px[i] = x
    this.y[i] = this.py[i] = y
    this.vx[i] = 0
    this.vy[i] = -0.6
    const id = this.nextId++
    const s = this.seed
    const z = (hashU(s, id, 1) + hashU(s, id, 2) + hashU(s, id, 3) + hashU(s, id, 4) - 2) * 1.732
    this.v0[i] = Math.min(1.65, Math.max(0.95, 1.3 + 0.13 * z))
    this.rho[i] = 0.3
    this.spawnT[i] = this.t
    this.nextRoute[i] = this.t + 2 + hashU(s, id, 6) * 3
    this.target[i] = this.chooseExit(x, y, hashU(s, id, 5))
    this.ids[i] = id
    this.spawned++
    return true
  }

  private removeAgent(i: number) {
    const last = --this.n
    if (i !== last) {
      this.x[i] = this.x[last]
      this.y[i] = this.y[last]
      this.px[i] = this.px[last]
      this.py[i] = this.py[last]
      this.vx[i] = this.vx[last]
      this.vy[i] = this.vy[last]
      this.v0[i] = this.v0[last]
      this.rho[i] = this.rho[last]
      this.spawnT[i] = this.spawnT[last]
      this.nextRoute[i] = this.nextRoute[last]
      this.target[i] = this.target[last]
      this.ids[i] = this.ids[last]
    }
  }

  private spawn() {
    const share = [this.config.entranceSplit, 1 - this.config.entranceSplit]
    if (this.t < this.inflowEndS) {
      this.venue.entrances.forEach((_, e) => {
        const k = this.arrRng.poisson((this.config.inflowPmin / 60) * share[e] * DT)
        this.backlog[e] += k
        this.arrived += k
      })
    }
    this.venue.entrances.forEach((ent, e) => {
      let tries = Math.min(this.backlog[e], 6)
      while (tries-- > 0) {
        const sx = this.spawnRng.range(ent.spawn[0], ent.spawn[2])
        const sy = this.spawnRng.range(ent.spawn[1], ent.spawn[3])
        let free = true
        for (let j = 0; j < this.n; j++) {
          const dx = this.x[j] - sx
          const dy = this.y[j] - sy
          if (dx * dx + dy * dy < 0.36) {
            free = false
            break
          }
        }
        if (free && !isSolidAt(this.grid, sx, sy) && this.addAgent(sx, sy)) this.backlog[e]--
      }
    })
  }

  private buildHash() {
    this.head.fill(-1)
    for (let i = 0; i < this.n; i++) {
      const hi = Math.min(this.hCols - 1, Math.max(0, Math.floor(this.x[i] / NEIGH_R)))
      const hj = Math.min(this.hRows - 1, Math.max(0, Math.floor(this.y[i] / NEIGH_R)))
      const h = hj * this.hCols + hi
      this.next[i] = this.head[h]
      this.head[h] = i
    }
  }

  /** Advance the simulation by DT seconds. */
  step() {
    if (this.finished) return
    this.spawn()
    this.buildHash()
    const n = this.n
    const ax = this.ax
    const ay = this.ay
    const dir: [number, number] = [0, 0]
    const r2 = NEIGH_R * NEIGH_R
    const dr2 = DENS_R * DENS_R

    for (let i = 0; i < n; i++) {
      const xi = this.x[i]
      const yi = this.y[i]
      const vxi = this.vx[i]
      const vyi = this.vy[i]
      const sp = Math.hypot(vxi, vyi)
      const ex = sp > 0.05 ? vxi / sp : 0
      const ey = sp > 0.05 ? vyi / sp : 0
      let fx = 0
      let fy = 0
      let dens = 1
      const hi = Math.floor(xi / NEIGH_R)
      const hj = Math.floor(yi / NEIGH_R)
      for (let oj = -1; oj <= 1; oj++) {
        const cj = hj + oj
        if (cj < 0 || cj >= this.hRows) continue
        for (let oi = -1; oi <= 1; oi++) {
          const ci = hi + oi
          if (ci < 0 || ci >= this.hCols) continue
          for (let j = this.head[cj * this.hCols + ci]; j !== -1; j = this.next[j]) {
            if (j === i) continue
            let dx = xi - this.x[j]
            let dy = yi - this.y[j]
            let d2 = dx * dx + dy * dy
            if (d2 > r2) continue
            if (d2 < 1e-8) {
              // exact overlap: deterministic tiny separation
              dx = (i < j ? 1 : -1) * 1e-3
              dy = 0
              d2 = 1e-6
            }
            if (d2 < dr2) dens++
            const d = Math.sqrt(d2)
            const nx = dx / d
            const ny = dy / d
            // anisotropy: people react more strongly to those in front
            const cosPhi = -(ex * nx + ey * ny)
            const w = LAMBDA + (1 - LAMBDA) * (1 + cosPhi) * 0.5
            let f = A_SOC * Math.exp((2 * RADIUS - d) / B_SOC) * w
            if (d < 2 * RADIUS) f += K_BODY * (2 * RADIUS - d)
            fx += f * nx
            fy += f * ny
          }
        }
      }
      // local density (persons / m²) smoothed over time
      const rhoNow = dens / (Math.PI * dr2)
      this.rho[i] = this.rho[i] * 0.6 + rhoNow * 0.4
      const vdes = this.v0[i] * Math.min(1, weidmann(this.rho[i]) / 1.34)

      // driving force toward the target exit
      let tgt = this.target[i]
      if (tgt < 0 || !this.fields[tgt]) {
        tgt = this.chooseExit(xi, yi)
        this.target[i] = tgt
      }
      const f = tgt >= 0 ? this.fields[tgt] : null
      if (f && this.sampleDir(f, xi, yi, dir)) {
        fx += (vdes * dir[0] - vxi) / TAU
        fy += (vdes * dir[1] - vyi) / TAU
      } else {
        fx += -vxi / TAU
        fy += -vyi / TAU
      }
      // walls
      const [wd, gx, gy] = this.wallSample(xi, yi)
      if (wd < 0.9) {
        const fw = A_WALL * Math.exp((RADIUS - wd) / B_WALL)
        fx += fw * gx
        fy += fw * gy
      }
      ax[i] = fx
      ay[i] = fy
    }

    // integrate with speed limits and hard wall constraint
    for (let i = 0; i < n; i++) {
      let vx = this.vx[i] + ax[i] * DT
      let vy = this.vy[i] + ay[i] * DT
      const vdes = this.v0[i] * Math.min(1, weidmann(this.rho[i]) / 1.34)
      const vcap = Math.min(V_MAX, Math.max(vdes * 1.3, 0.3))
      const s = Math.hypot(vx, vy)
      if (s > vcap) {
        vx *= vcap / s
        vy *= vcap / s
      }
      const ox = this.x[i]
      const oy = this.y[i]
      this.px[i] = ox
      this.py[i] = oy
      let nx = ox + vx * DT
      let ny = oy + vy * DT
      if (isSolidAt(this.grid, nx, ny)) {
        if (!isSolidAt(this.grid, nx, oy)) {
          ny = oy
          vy = 0
        } else if (!isSolidAt(this.grid, ox, ny)) {
          nx = ox
          vx = 0
        } else {
          nx = ox
          ny = oy
          vx = 0
          vy = 0
        }
      }
      this.x[i] = nx
      this.y[i] = ny
      this.vx[i] = vx
      this.vy[i] = vy
    }

    // exits: token-bucket capacity
    this.venue.exits.forEach((_, k) => {
      const c = this.exitCapacity[k]
      this.tokens[k] = Math.min(Math.max(1, c * 0.5), this.tokens[k] + c * DT)
    })
    for (let i = 0; i < this.n; ) {
      const k = this.exitIndexAt(this.x[i], this.y[i])
      if (k >= 0) {
        const e = this.venue.exits[k]
        if (this.tokens[k] >= 1) {
          this.tokens[k] -= 1
          this.exited++
          this.exitedByExit[e.id]++
          this.exitedThisSecond[e.id]++
          const tt = this.t + DT - this.spawnT[i]
          this.travelSum += tt
          if (tt > this.travelMax) this.travelMax = tt
          this.removeAgent(i)
          continue
        }
        this.holdAtDoor(i, e)
      }
      i++
    }

    // adaptive route choice
    if (this.config.adaptivity > 0) {
      let near: number[] | null = null
      for (let i = 0; i < this.n; i++) {
        if (this.t < this.nextRoute[i]) continue
        this.nextRoute[i] = this.t + 2 + this.rng.next() * 2
        if (this.rng.next() >= this.config.adaptivity) continue
        near ??= this.exitQueueCounts()
        this.reroute(i, near)
      }
    }

    this.steps++
    this.t = Math.round(this.steps * DT * 1000) / 1000
    if (this.steps % 10 === 0) this.sample()
    if (this.t >= this.inflowEndS && this.n === 0 && this.waitingOutside === 0) {
      this.finished = true
      this.clearedAtS = this.t
      if (this.steps % 10 !== 0) this.sample()
    } else if (this.t >= this.config.maxS) {
      this.finished = true
      if (this.steps % 10 !== 0) this.sample()
    }
  }

  private exitIndexAt(x: number, y: number) {
    const ex = this.venue.exits
    for (let k = 0; k < ex.length; k++) {
      if (this.exitCapacity[k] <= 0) continue
      const p = ex[k].portal
      if (x >= p[0] && x <= p[2] && y >= p[1] && y <= p[3]) return k
    }
    return -1
  }

  private holdAtDoor(i: number, e: ExitDef) {
    const p = e.portal
    if (e.outward[1] < 0) {
      this.y[i] = p[3] + 0.01
      if (this.vy[i] < 0) this.vy[i] = 0
    } else if (e.outward[1] > 0) {
      this.y[i] = p[1] - 0.01
      if (this.vy[i] > 0) this.vy[i] = 0
    } else if (e.outward[0] > 0) {
      this.x[i] = p[0] - 0.01
      if (this.vx[i] > 0) this.vx[i] = 0
    } else {
      this.x[i] = p[2] + 0.01
      if (this.vx[i] < 0) this.vx[i] = 0
    }
  }

  private sample() {
    const s = this.series
    s.t.push(Math.round(this.t))
    s.inside.push(this.n)
    s.backlog.push(this.waitingOutside)
    // zones
    const zc: Record<string, number> = {}
    for (const z of this.venue.zones) zc[z.id] = 0
    // density grid
    const dg = this.densityGrid
    dg.fill(0)
    for (let i = 0; i < this.n; i++) {
      const x = this.x[i]
      const y = this.y[i]
      for (const z of this.venue.zones) {
        const r = z.rect
        if (x >= r[0] && x < r[2] && y >= r[1] && y < r[3]) {
          zc[z.id]++
          break
        }
      }
      const di = Math.min(this.densityCols - 1, Math.max(0, Math.floor(x / DENS_CELL)))
      const dj = Math.min(this.densityRows - 1, Math.max(0, Math.floor(y / DENS_CELL)))
      dg[dj * this.densityCols + di] += 1
    }
    let maxD = 0
    for (let k = 0; k < dg.length; k++) {
      dg[k] /= DENS_CELL * DENS_CELL
      if (dg[k] > maxD) maxD = dg[k]
    }
    s.maxDensity.push(Math.round(maxD * 100) / 100)
    for (const z of ZONE_IDS) s.zoneOcc[z].push(zc[z] ?? 0)
    // exit queues: people within QUEUE_R of a door moving slower than 0.5 m/s
    let maxQ = 0
    this.venue.exits.forEach((e, k) => {
      let q = 0
      if (this.exitCapacity[k] > 0) {
        const c = this.exitCenter[k]
        for (let i = 0; i < this.n; i++) {
          const dx = this.x[i] - c[0]
          const dy = this.y[i] - c[1]
          if (dx * dx + dy * dy < QUEUE_R * QUEUE_R && Math.hypot(this.vx[i], this.vy[i]) < 0.5) q++
        }
      }
      this.queueNow[e.id] = q
      s.queueByExit[e.id].push(q)
      if (q > maxQ) maxQ = q
    })
    s.queue.push(maxQ)
    for (const e of EXIT_IDS) {
      s.exitRate[e].push(this.exitedThisSecond[e])
      this.exitedThisSecond[e] = 0
    }
  }

  /** Run until finished (or `maxSteps`), returning metrics. */
  runToEnd(onProgress?: (fraction: number) => void, maxSteps = Infinity) {
    let k = 0
    while (!this.finished && k++ < maxSteps) {
      this.step()
      if (onProgress && this.steps % 300 === 0) onProgress(Math.min(1, this.t / this.config.maxS))
    }
    return this.metrics()
  }

  metrics(): DetailedMetrics {
    return summarize({
      series: this.series,
      densityThreshold: this.config.densityThreshold,
      inflowEndS: this.inflowEndS,
      clearedAtS: this.clearedAtS,
      endS: this.t,
      arrived: this.arrived,
      exited: this.exited,
      travelSumS: this.travelSum,
      travelMaxS: this.travelMax,
      exitedByExit: this.exitedByExit,
    })
  }
}
