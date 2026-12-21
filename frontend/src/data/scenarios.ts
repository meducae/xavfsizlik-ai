/**
 * Simulation scenarios. A scenario only defines the *ground truth* drivers
 * (arrivals, dwell times, route choice, physical capacity). The forecaster
 * never sees these: it only receives noisy simulated observations.
 */
import type { ScenarioId } from './types'

export interface ScenarioDef {
  id: ScenarioId
  durationS: number
  clockStart: number // epoch ms shown as wall clock at t = 0
  /** arrivals per minute on 'outside → zone' links */
  arrivals: (t: number) => Record<string, number>
  /** mean dwell time per zone, seconds */
  dwell: (t: number) => Record<string, number>
  /** link share overrides (normalised per origin zone by the engine) */
  shares: (t: number) => Record<string, number>
  /** link capacity overrides, persons / minute */
  capacity: (t: number) => Record<string, number>
  /** ground-truth script, shown only as "scenario" annotations */
  script: { t: number; key: string }[]
}

/** Smooth step between a and b over [t0, t1]. */
const ramp = (t: number, t0: number, t1: number, a: number, b: number) => {
  if (t <= t0) return a
  if (t >= t1) return b
  const x = (t - t0) / (t1 - t0)
  return a + (b - a) * (x * x * (3 - 2 * x))
}

const BASE_DWELL = { 'Z-SAY': 140, 'Z-AMT': 300, 'Z-STG': 600, 'Z-MET': 30, 'Z-CRS': 70, 'Z-YRJ': 45 }

const navruz: ScenarioDef = {
  id: 'navruz-evening',
  durationS: 1800,
  clockStart: Date.UTC(2026, 2, 21, 14, 40, 0), // 19:40 Toshkent vaqti
  arrivals: (t) => {
    const after = t > 930
    return {
      'L-W-SAY': after ? ramp(t, 930, 1100, 165, 75) : ramp(t, 0, 480, 75, 165),
      'L-E-CRS': after ? ramp(t, 930, 1100, 100, 45) : ramp(t, 0, 480, 40, 100),
      'L-YRJ-IN': after ? ramp(t, 930, 1100, 90, 35) : ramp(t, 0, 480, 35, 90),
    }
  },
  dwell: (t) => ({
    ...BASE_DWELL,
    'Z-STG': t < 900 ? 1600 : ramp(t, 900, 960, 1600, 95),
    'Z-AMT': t < 900 ? 360 : 200,
  }),
  shares: (t) =>
    t < 900
      ? { 'L-AMT-STG': 0.46, 'L-AMT-MET': 0.14, 'L-AMT-SAY': 0.2, 'L-AMT-CRS': 0.12, 'L-AMT-YRJ': 0.08, 'L-YRJ-AMT': 1, 'L-YRJ-OUT': 0 }
      : {
          'L-AMT-STG': ramp(t, 900, 960, 0.46, 0.02),
          'L-AMT-MET': ramp(t, 900, 960, 0.14, 0.44),
          'L-AMT-SAY': 0.24,
          'L-AMT-CRS': 0.16,
          'L-AMT-YRJ': ramp(t, 900, 960, 0.08, 0.12),
          'L-YRJ-AMT': 0.15,
          'L-YRJ-OUT': 0.85,
        },
  capacity: () => ({}),
  script: [
    { t: 0, key: 'script.gathering' },
    { t: 900, key: 'script.concertEnds' },
    { t: 1100, key: 'script.arrivalsDrop' },
  ],
}

const normalDay: ScenarioDef = {
  id: 'normal-day',
  durationS: 1800,
  clockStart: Date.UTC(2026, 4, 12, 7, 30, 0), // 12:30
  arrivals: (t) => ({
    'L-W-SAY': 70 + 12 * Math.sin(t / 240),
    'L-E-CRS': 42 + 8 * Math.sin(t / 180 + 1),
    'L-YRJ-IN': 36 + 6 * Math.sin(t / 300 + 2),
  }),
  dwell: () => ({ ...BASE_DWELL, 'Z-STG': 240 }),
  shares: () => ({ 'L-AMT-STG': 0.15, 'L-AMT-MET': 0.3, 'L-AMT-SAY': 0.27, 'L-AMT-CRS': 0.16, 'L-AMT-YRJ': 0.12, 'L-YRJ-AMT': 0.6, 'L-YRJ-OUT': 0.4 }),
  capacity: () => ({}),
  script: [{ t: 0, key: 'script.normal' }],
}

const metroDisruption: ScenarioDef = {
  id: 'metro-disruption',
  durationS: 1800,
  clockStart: Date.UTC(2026, 8, 30, 13, 5, 0), // 18:05
  arrivals: (t) => ({
    'L-W-SAY': ramp(t, 0, 300, 90, 130),
    'L-E-CRS': 70,
    'L-YRJ-IN': 55,
  }),
  dwell: () => ({ ...BASE_DWELL, 'Z-STG': 200 }),
  shares: () => ({ 'L-AMT-STG': 0.08, 'L-AMT-MET': 0.46, 'L-AMT-SAY': 0.2, 'L-AMT-CRS': 0.14, 'L-AMT-YRJ': 0.12, 'L-YRJ-AMT': 0.5, 'L-YRJ-OUT': 0.5 }),
  capacity: (t): Record<string, number> => (t >= 420 && t < 1020 ? { 'L-MET-OUT': 34, 'L-YRJ-OUT': 40 } : {}),
  script: [
    { t: 0, key: 'script.evening' },
    { t: 420, key: 'script.trainDelay' },
    { t: 1020, key: 'script.serviceRestored' },
  ],
}

export const SCENARIOS: Record<ScenarioId, ScenarioDef> = {
  'navruz-evening': navruz,
  'normal-day': normalDay,
  'metro-disruption': metroDisruption,
}

// --- Seeded randomness -------------------------------------------------------
export function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export class Rng {
  private r: () => number
  private spare: number | null = null
  constructor(seed: number) {
    this.r = mulberry32(seed)
  }
  uniform() {
    return this.r()
  }
  normal() {
    if (this.spare !== null) {
      const s = this.spare
      this.spare = null
      return s
    }
    let u = 0
    let v = 0
    while (u === 0) u = this.r()
    v = this.r()
    const mag = Math.sqrt(-2 * Math.log(u))
    this.spare = mag * Math.sin(2 * Math.PI * v)
    return mag * Math.cos(2 * Math.PI * v)
  }
  /** Poisson sample; normal approximation for large lambda. */
  poisson(lambda: number) {
    if (lambda <= 0) return 0
    if (lambda > 30) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * this.normal()))
    const L = Math.exp(-lambda)
    let k = 0
    let p = 1
    do {
      k++
      p *= this.r()
    } while (p > L)
    return k - 1
  }
}
