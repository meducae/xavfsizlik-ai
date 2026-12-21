import { describe, expect, it } from 'vitest'
import { CrowdSim, DT, weidmann } from './engine'
import { buildFlowField, buildGrid, cellAt, isSolidAt } from './grid'
import { delta, summarize } from './metrics'
import { INTERVENTIONS, interventionById } from './interventions'
import { DEFAULT_CONFIG, EXIT_IDS, VENUE, cloneConfig } from './venue'
import type { TimeSeries, TwinConfig } from './types'

const cfg = (mod?: (c: TwinConfig) => void) => {
  const c = cloneConfig(DEFAULT_CONFIG)
  mod?.(c)
  return c
}

describe('grid & flow fields', () => {
  it('marks walls, closed exits and closed corridors as solid', () => {
    const open = buildGrid(VENUE, cfg())
    const closed = buildGrid(VENUE, cfg((c) => ((c.exits.X1 = false), (c.corridors.west = false))))
    expect(isSolidAt(open, 0.2, 20)).toBe(true) // west outer wall
    expect(isSolidAt(open, 41.7, 0.25)).toBe(false) // X1 portal open
    expect(isSolidAt(closed, 41.7, 0.25)).toBe(true) // X1 closed
    expect(isSolidAt(open, 4, 40.25)).toBe(false) // west corridor gate open
    expect(isSolidAt(closed, 4, 40.25)).toBe(true) // west corridor gate closed
    expect(isSolidAt(open, 20, 16)).toBe(true) // column
  })

  it('distance decreases along the field and reaches the exit from both entrances', () => {
    const grid = buildGrid(VENUE, cfg())
    const ex = VENUE.exits[0]
    const f = buildFlowField(grid, ex.portal, ex.id, ex.outward)
    for (const start of [
      [23, 54],
      [61, 54],
    ]) {
      let [x, y] = start
      let reached = false
      let last = Infinity
      for (let k = 0; k < 2000; k++) {
        const c = cellAt(grid, x, y)
        expect(grid.solid[c]).toBe(0)
        const d = f.dist[c]
        expect(Number.isFinite(d)).toBe(true)
        if (d === 0) {
          reached = true
          break
        }
        expect(d).toBeLessThanOrEqual(last + 1.5) // monotone up to cell-crossing noise
        last = Math.min(last, d)
        x += f.dx[c] * 0.2
        y += f.dy[c] * 0.2
      }
      expect(reached).toBe(true)
    }
  })

  it('closing the west corridor makes the west exit unreachable', () => {
    const grid = buildGrid(VENUE, cfg((c) => (c.corridors.west = false)))
    const ex = VENUE.exits[1] // X2 at the north end of the west corridor
    const f = buildFlowField(grid, ex.portal, ex.id, ex.outward)
    expect(f.dist[cellAt(grid, 23, 50)]).toBe(Infinity)
  })
})

describe('fundamental diagram', () => {
  it('Weidmann speed falls monotonically with density', () => {
    expect(weidmann(0.3)).toBeGreaterThan(1.3)
    expect(weidmann(1)).toBeGreaterThan(weidmann(2))
    expect(weidmann(2)).toBeGreaterThan(weidmann(4))
    expect(weidmann(5.4)).toBe(0)
  })
})

describe('CrowdSim', () => {
  it('conserves people: arrived = spawned + waiting, spawned = inside + exited', () => {
    const sim = new CrowdSim(cfg(), 11)
    for (let k = 0; k < 2500; k++) {
      sim.step()
      expect(sim.arrived).toBe(sim.spawned + sim.waitingOutside)
      expect(sim.spawned).toBe(sim.inside + sim.exited)
    }
    expect(sim.exited).toBeGreaterThan(0)
  })

  it('never places a person inside a wall or a closed door', () => {
    const sim = new CrowdSim(
      cfg((c) => {
        c.corridors.west = false
        c.inflowPmin = 700
      }),
      5,
    )
    let bad = 0
    let checked = 0
    for (let k = 0; k < 2200; k++) {
      sim.step()
      for (let i = 0; i < sim.n; i++) {
        checked++
        if (isSolidAt(sim.grid, sim.x[i], sim.y[i])) bad++
      }
    }
    expect(checked).toBeGreaterThan(100_000)
    expect(bad).toBe(0)
  })

  it('respects exit capacity (persons / metre / second)', () => {
    const c = cfg((c) => {
      c.inflowPmin = 900
      c.exitFlowPms = 1.0
    })
    const sim = new CrowdSim(c, 3)
    sim.runToEnd()
    const W = 10
    VENUE.exits.forEach((e) => {
      const cap = c.exits[e.id] ? e.widthM * c.exitFlowPms : 0
      const rate = sim.series.exitRate[e.id]
      for (let s = 0; s + W <= rate.length; s++) {
        const out = rate.slice(s, s + W).reduce((a, b) => a + b, 0)
        expect(out).toBeLessThanOrEqual(Math.ceil(cap * W + Math.max(1, cap * 0.5)))
      }
    })
    expect(sim.exitedByExit.X4).toBe(0) // reserve exit closed by default
  })

  it('is deterministic for a seed and differs across seeds', () => {
    const a = new CrowdSim(cfg(), 42)
    const b = new CrowdSim(cfg(), 42)
    const c = new CrowdSim(cfg(), 43)
    for (let k = 0; k < 900; k++) {
      a.step()
      b.step()
      c.step()
    }
    expect(a.n).toBe(b.n)
    for (let i = 0; i < a.n; i++) {
      expect(a.x[i]).toBe(b.x[i])
      expect(a.y[i]).toBe(b.y[i])
    }
    expect(a.metrics()).toEqual(b.metrics())
    expect(c.arrived === a.arrived && c.exited === a.exited && c.n === a.n).toBe(false)
  })

  it('uses common random numbers: same arrivals in A and B for the same inflow', () => {
    const a = new CrowdSim(cfg(), 9).runToEnd()
    const b = new CrowdSim(interventionById('open-reserve').apply(cfg()), 9).runToEnd()
    expect(b.arrived).toBe(a.arrived)
  })

  it('finishes cleared once inflow stops and everyone has left', () => {
    const sim = new CrowdSim(cfg((c) => ((c.inflowPmin = 120), (c.inflowDurationS = 30))), 2)
    const m = sim.runToEnd()
    expect(sim.finished).toBe(true)
    expect(m.cleared).toBe(true)
    expect(sim.inside).toBe(0)
    expect(m.exited).toBe(m.arrived)
    expect(m.clearanceS).toBeGreaterThan(0)
    expect(sim.t).toBeCloseTo(sim.series.t.length * 1, -1)
  })

  it('reports a lower bound when the venue cannot clear (all exits closed)', () => {
    const c = cfg((c) => {
      for (const e of EXIT_IDS) c.exits[e] = false
      c.inflowDurationS = 20
      c.maxS = 60
    })
    const m = new CrowdSim(c, 1).runToEnd()
    expect(m.cleared).toBe(false)
    expect(m.exited).toBe(0)
    expect(m.clearanceS).toBeCloseTo(40, 0)
  })

  it('opening the reserve exit does not make the default scenario worse', () => {
    const a = new CrowdSim(cfg(), 7).runToEnd()
    const b = new CrowdSim(interventionById('open-reserve').apply(cfg()), 7).runToEnd()
    expect(b.clearanceS).toBeLessThanOrEqual(a.clearanceS)
    expect(b.peakOccupancy).toBeLessThanOrEqual(a.peakOccupancy)
    expect(b.exitedByExit.X4).toBeGreaterThan(0)
  })

  it('every approved intervention produces a runnable configuration', () => {
    for (const iv of INTERVENTIONS) {
      const c = iv.apply(cfg((c) => ((c.inflowDurationS = 20), (c.maxS = 200))))
      const m = new CrowdSim(c, 4).runToEnd()
      expect(m.arrived).toBeGreaterThan(0)
    }
    // metering keeps the expected number of arrivals (same total people)
    const base = cfg()
    const metered = interventionById('meter-inflow').apply(base)
    expect(Math.abs(metered.inflowPmin * metered.inflowDurationS - base.inflowPmin * base.inflowDurationS)).toBeLessThan(base.inflowPmin)
  })

  it('uses a fixed time step', () => {
    const sim = new CrowdSim(cfg(), 1)
    for (let k = 0; k < 25; k++) sim.step()
    expect(sim.t).toBeCloseTo(25 * DT, 6)
  })
})

describe('metrics', () => {
  const series = (): TimeSeries => ({
    t: [1, 2, 3, 4, 5, 6],
    inside: [10, 40, 80, 60, 20, 0],
    backlog: [0, 0, 0, 0, 0, 0],
    maxDensity: [0.5, 1.8, 2.6, 3.1, 1.2, 0],
    queue: [0, 5, 12, 9, 2, 0],
    queueByExit: { X1: [0, 5, 12, 9, 2, 0], X2: [0, 0, 0, 0, 0, 0], X3: [0, 0, 0, 0, 0, 0], X4: [0, 0, 0, 0, 0, 0] },
    zoneOcc: { 'Z-ENT': [10, 30, 20, 5, 0, 0], 'Z-HALL': [0, 10, 60, 55, 20, 0], 'Z-WC': [0, 0, 0, 0, 0, 0], 'Z-EC': [0, 0, 0, 0, 0, 0], 'Z-LOB': [0, 0, 0, 0, 0, 0] },
    exitRate: { X1: [0, 0, 0, 0, 0, 0], X2: [0, 0, 0, 0, 0, 0], X3: [0, 0, 0, 0, 0, 0], X4: [0, 0, 0, 0, 0, 0] },
  })
  const base = {
    densityThreshold: 2.5,
    inflowEndS: 3,
    arrived: 80,
    exited: 80,
    travelSumS: 800,
    travelMaxS: 31,
    exitedByExit: { X1: 80, X2: 0, X3: 0, X4: 0 },
  }

  it('computes peak, queue, congestion and clearance from samples', () => {
    const m = summarize({ series: series(), clearedAtS: 6, endS: 6, ...base })
    expect(m.peakOccupancy).toBe(80)
    expect(m.maxQueue).toBe(12)
    expect(m.congestionS).toBe(2) // 2.6 and 3.1 ≥ 2.5
    expect(m.clearanceS).toBe(3)
    expect(m.cleared).toBe(true)
    expect(m.peakZone['Z-HALL']).toBe(60)
    expect(m.meanTravelS).toBe(10)
  })

  it('flags runs that did not clear', () => {
    const m = summarize({ series: series(), clearedAtS: null, endS: 9, ...base })
    expect(m.cleared).toBe(false)
    expect(m.clearanceS).toBe(6)
  })

  it('computes relative deltas', () => {
    expect(delta(100, 80)).toBeCloseTo(-20)
    expect(delta(0, 0)).toBe(0)
    expect(delta(0, 5)).toBeNull()
  })
})
