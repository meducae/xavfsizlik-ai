import { describe, expect, it } from 'vitest'
import { WorldEngine } from './engine'
import { exceedProbability, forecastPoint, initKalman, interpolate, kalmanStep, normCdf, timeToThreshold } from './forecast'
import { Rng } from './scenarios'
import { VENUE, polygonAreaM2, bearing, circle } from './venue'
import type { ZoneObservation } from './types'

const obs = (t: number, occupancy: number, qIn: number, qOut: number): ZoneObservation => ({
  t,
  occupancy,
  qIn,
  qOut,
  speedMps: 1.2,
  headingDeg: 0,
  density: null,
})

describe('forecast math', () => {
  it('normCdf matches known values', () => {
    expect(normCdf(0)).toBeCloseTo(0.5, 6)
    expect(normCdf(1.96)).toBeCloseTo(0.975, 3)
    expect(normCdf(-1.2816)).toBeCloseTo(0.1, 3)
  })

  it('Kalman converges to a constant net inflow and projects N + q·h', () => {
    const k = initKalman()
    // occupancy rises by exactly 1 person / s: qIn 120 p/min, qOut 60 p/min
    for (let t = 0; t < 300; t++) kalmanStep(k, obs(t, 200 + t, 120, 60), 0.03)
    expect(k.x[1]).toBeCloseTo(1, 1)
    const p = forecastPoint(k, 0, 60, 10_000)
    expect(p.mean).toBeGreaterThan(499 + 55)
    expect(p.mean).toBeLessThan(499 + 65)
  })

  it('forecast intervals widen with horizon and are ordered', () => {
    const k = initKalman()
    for (let t = 0; t < 120; t++) kalmanStep(k, obs(t, 400, 60, 60), 0.03)
    let prevWidth = 0
    for (const h of [0, 30, 60, 120, 300]) {
      const p = forecastPoint(k, 0, h, 10_000)
      expect(p.lo95).toBeLessThanOrEqual(p.lo80)
      expect(p.lo80).toBeLessThanOrEqual(p.mean)
      expect(p.mean).toBeLessThanOrEqual(p.hi80)
      expect(p.hi80).toBeLessThanOrEqual(p.hi95)
      const w = p.hi95 - p.lo95
      expect(w).toBeGreaterThanOrEqual(prevWidth)
      prevWidth = w
    }
  })

  it('never forecasts negative occupancy and respects the jam limit', () => {
    const k = initKalman()
    for (let t = 0; t < 100; t++) kalmanStep(k, obs(t, Math.max(0, 100 - 2 * t), 0, 120), 0.03)
    expect(forecastPoint(k, 0, 300, 1000).mean).toBeGreaterThanOrEqual(0)
    const k2 = initKalman()
    for (let t = 0; t < 100; t++) kalmanStep(k2, obs(t, 500 + 5 * t, 400, 100), 0.03)
    expect(forecastPoint(k2, 0, 300, 1250).mean).toBeLessThanOrEqual(1250)
  })

  it('time-to-threshold solves the flow balance', () => {
    const k = initKalman()
    k.x = [100, 2] // 100 persons, +2 p/s
    k.n = 10
    expect(timeToThreshold(k, 0, 300, 10_000)).toBe(100)
    expect(timeToThreshold(k, 0, 50, 10_000)).toBe(0)
    k.x = [100, -1]
    expect(timeToThreshold(k, 0, 300, 10_000)).toBeNull()
  })

  it('exceedance probability is monotone in the threshold', () => {
    const k = initKalman()
    for (let t = 0; t < 200; t++) kalmanStep(k, obs(t, 300 + t, 90, 30), 0.03)
    const curve = [0, 30, 60, 90, 120].map((h) => forecastPoint(k, 0, h, 10_000))
    const pLow = exceedProbability(curve, 450)
    const pHigh = exceedProbability(curve, 700)
    expect(pLow).toBeGreaterThan(pHigh)
    expect(pLow).toBeGreaterThan(0.5)
    expect(pHigh).toBeLessThan(0.5)
  })

  it('interpolates between horizons', () => {
    const curve = [
      { h: 0, mean: 100, lo80: 100, hi80: 100, lo95: 100, hi95: 100 },
      { h: 10, mean: 200, lo80: 180, hi80: 220, lo95: 170, hi95: 230 },
    ]
    expect(interpolate(curve, 5)!.mean).toBe(150)
    expect(interpolate([], 5)).toBeNull()
  })
})

describe('venue geometry', () => {
  it('computes polygon area and bearings', () => {
    const c = circle([69.28, 41.31], 100, 256)
    expect(polygonAreaM2(c)).toBeGreaterThan(Math.PI * 100 * 100 * 0.98)
    expect(polygonAreaM2(c)).toBeLessThan(Math.PI * 100 * 100 * 1.01)
    expect(bearing([69.28, 41.31], [69.28, 41.32])).toBeCloseTo(0, 3)
    expect(bearing([69.28, 41.31], [69.29, 41.31])).toBeCloseTo(90, 3)
  })
})

describe('world engine', () => {
  it('is deterministic for a given seed', () => {
    const a = new WorldEngine(VENUE, 'navruz-evening', 42)
    const b = new WorldEngine(VENUE, 'navruz-evening', 42)
    for (let i = 0; i < 300; i++) {
      a.step()
      b.step()
    }
    const sa = a.snapshot()
    const sb = b.snapshot()
    for (const z of VENUE.zones) expect(sa.zones[z.id].obs?.occupancy).toBe(sb.zones[z.id].obs?.occupancy)
  })

  it('conserves people: initial + arrivals − departures = total occupancy', () => {
    const e = new WorldEngine(VENUE, 'navruz-evening', 3)
    for (let i = 0; i < 1800; i++) {
      e.step()
      expect(e.trueTotal()).toBe(e.totals.initial + e.totals.arrived - e.totals.departed)
    }
    expect(e.totals.arrived).toBeGreaterThan(0)
    expect(e.totals.departed).toBeGreaterThan(0)
  })

  it('offline cameras yield no observations and an unavailable forecast', () => {
    const e = new WorldEngine(VENUE, 'navruz-evening', 1)
    for (let i = 0; i < 60; i++) e.step()
    const s = e.snapshot()
    expect(s.zones['Z-YRJ'].obs).toBeNull()
    expect(s.zones['Z-YRJ'].forecast.provenance).toBe('unavailable')
    expect(s.zones['Z-YRJ'].risk).toBe('unknown')
  })

  it('records predictions before outcomes and scores them later (blind evaluation)', () => {
    const e = new WorldEngine(VENUE, 'navruz-evening', 9)
    for (let i = 0; i < 400; i++) e.step()
    const ev = e.snapshot().evaluation
    const h30 = ev.horizons.find((h) => h.h === 30)!
    expect(h30.n).toBeGreaterThan(0)
    for (const p of ev.pairs) expect(p.madeAt + p.h).toBeLessThanOrEqual(400 + 1)
    expect(ev.horizons.find((h) => h.h === 300)!.n).toBeGreaterThan(0)
  })

  it('density is only reported for calibrated cameras', () => {
    const e = new WorldEngine(VENUE, 'normal-day', 5)
    for (let i = 0; i < 30; i++) e.step()
    const s = e.snapshot()
    expect(s.zones['Z-SAY'].obs?.density).not.toBeNull()
  })

  it('the Navruz scenario produces an early warning before the observed crossing', () => {
    const e = new WorldEngine(VENUE, 'navruz-evening', 20260321)
    for (let i = 0; i < 1800; i++) e.step()
    const s = e.snapshot()
    const early = s.incidents.filter((i) => i.type === 'congestion_forecast' && i.crossedAt !== null)
    expect(early.length).toBeGreaterThan(0)
    for (const i of early) expect(i.leadTimeS!).toBeGreaterThan(0)
  })
})

describe('rng', () => {
  it('poisson mean is close to lambda', () => {
    const r = new Rng(1)
    let s = 0
    for (let i = 0; i < 20_000; i++) s += r.poisson(3.5)
    expect(s / 20_000).toBeCloseTo(3.5, 1)
  })
})
