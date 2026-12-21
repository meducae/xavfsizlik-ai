/**
 * Interpretable occupancy forecaster.
 *
 * Baseline flow balance:  N(t + h) = N(t) + (Qin − Qout) · h
 * State x = [N, q] (persons, net flow persons/s) estimated with a
 * constant-velocity Kalman filter from noisy occupancy counts and noisy
 * entry/exit counts. A shrunk, saturating trend on q adds curvature.
 * Forecast variance grows with horizon (process noise integrated over h).
 */
import type { Confidence, Factor, ForecastPoint, Zone, ZoneForecast, ZoneObservation } from './types'

export const MODEL_VERSION = 'flow-kalman 1.0.0'
export const HORIZONS = Array.from({ length: 31 }, (_, i) => i * 10) // 0..300 s
const SIGMA_A = 0.06 // process noise on net flow, persons / s²
const Z80 = 1.2816
const Z95 = 1.96

export interface KalmanState {
  x: [number, number]
  P: [[number, number], [number, number]]
  qHist: { t: number; q: number }[]
  n: number // updates seen
}

export function initKalman(): KalmanState {
  return { x: [0, 0], P: [[400, 0], [0, 4]], qHist: [], n: 0 }
}

/** One predict + update step with dt = 1 s. Mutates and returns state. */
export function kalmanStep(k: KalmanState, obs: ZoneObservation, sigmaRel: number): KalmanState {
  const dt = 1
  if (k.n === 0) {
    k.x = [obs.occupancy, (obs.qIn - obs.qOut) / 60]
    k.P = [[Math.pow(sigmaRel * obs.occupancy + 3, 2), 0], [0, 0.5]]
    k.n = 1
    k.qHist.push({ t: obs.t, q: k.x[1] })
    return k
  }
  // predict
  const [n, q] = k.x
  const x0 = n + q * dt
  const x1 = q
  const [[p00, p01], [p10, p11]] = k.P
  const q2 = SIGMA_A * SIGMA_A
  let P00 = p00 + dt * (p10 + p01) + dt * dt * p11 + (q2 * dt ** 3) / 3
  let P01 = p01 + dt * p11 + (q2 * dt ** 2) / 2
  let P10 = p10 + dt * p11 + (q2 * dt ** 2) / 2
  let P11 = p11 + q2 * dt

  // update with z = [occupancy, qNet]
  const r0 = Math.pow(sigmaRel * Math.max(obs.occupancy, 10) + 2, 2)
  const r1 = 0.35 * 0.35
  const z0 = obs.occupancy - x0
  const z1 = (obs.qIn - obs.qOut) / 60 - x1
  // S = P + R (H = I)
  const s00 = P00 + r0
  const s01 = P01
  const s10 = P10
  const s11 = P11 + r1
  const det = s00 * s11 - s01 * s10
  const i00 = s11 / det
  const i01 = -s01 / det
  const i10 = -s10 / det
  const i11 = s00 / det
  // K = P S^-1
  const k00 = P00 * i00 + P01 * i10
  const k01 = P00 * i01 + P01 * i11
  const k10 = P10 * i00 + P11 * i10
  const k11 = P10 * i01 + P11 * i11
  k.x = [Math.max(0, x0 + k00 * z0 + k01 * z1), x1 + k10 * z0 + k11 * z1]
  // P = (I - K) P
  const n00 = (1 - k00) * P00 - k01 * P10
  const n01 = (1 - k00) * P01 - k01 * P11
  const n10 = -k10 * P00 + (1 - k11) * P10
  const n11 = -k10 * P01 + (1 - k11) * P11
  P00 = n00
  P01 = (n01 + n10) / 2
  P10 = P01
  P11 = n11
  k.P = [[P00, P01], [P10, P11]]
  k.n++
  k.qHist.push({ t: obs.t, q: k.x[1] })
  if (k.qHist.length > 90) k.qHist.shift()
  return k
}

/** Least-squares slope of q over the last 60 s, shrunk toward 0. */
export function qTrend(k: KalmanState): number {
  const pts = k.qHist.slice(-60)
  if (pts.length < 20) return 0
  const mt = pts.reduce((s, p) => s + p.t, 0) / pts.length
  const mq = pts.reduce((s, p) => s + p.q, 0) / pts.length
  let num = 0
  let den = 0
  for (const p of pts) {
    num += (p.t - mt) * (p.q - mq)
    den += (p.t - mt) ** 2
  }
  const b = den > 0 ? (num / den) * 0.35 : 0
  return Math.max(-0.01, Math.min(0.01, b))
}

/** Trend integral: q grows by b per second for at most 30 s, then holds. */
const trendGain = (h: number) => (h <= 30 ? (h * h) / 2 : 450 + 30 * (h - 30))

export function normCdf(x: number) {
  // Abramowitz–Stegun 7.1.26
  const s = x < 0 ? -1 : 1
  const z = Math.abs(x) / Math.SQRT2
  const t = 1 / (1 + 0.3275911 * z)
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z)
  return 0.5 * (1 + s * y)
}

/**
 * Forecast of the *observed* count at horizon h. Variance = state uncertainty
 * propagated over h + integrated process noise + trend uncertainty +
 * measurement noise of the future observation (sigmaRel).
 */
export function forecastPoint(k: KalmanState, b: number, h: number, jam: number, sigmaRel = 0.03): ForecastPoint {
  const [n, q] = k.x
  const p00 = k.P[0][0]
  const p01 = k.P[0][1]
  const p11 = k.P[1][1]
  const g = trendGain(h)
  const mean = Math.min(jam, Math.max(0, n + q * h + b * g))
  const varH = p00 + 2 * h * p01 + h * h * p11 + (SIGMA_A * SIGMA_A * h ** 3) / 3 + Math.pow(0.5 * b * g, 2) + Math.pow(sigmaRel * mean + 2, 2)
  const sd = Math.sqrt(Math.max(varH, 0))
  const clamp = (v: number) => Math.min(jam * 1.05, Math.max(0, v))
  return {
    h,
    mean,
    lo80: clamp(mean - Z80 * sd),
    hi80: clamp(mean + Z80 * sd),
    lo95: clamp(mean - Z95 * sd),
    hi95: clamp(mean + Z95 * sd),
  }
}

/** Probability that occupancy reaches `thr` at some horizon ≤ maxH (max over grid). */
export function exceedProbability(curve: ForecastPoint[], thr: number, maxH = 120) {
  let p = 0
  for (const f of curve) {
    if (f.h > maxH) break
    const sd = Math.max((f.hi95 - f.lo95) / (2 * Z95), 1e-6)
    p = Math.max(p, 1 - normCdf((thr - f.mean) / sd))
  }
  return p
}

/** First horizon (1 s resolution) at which the mean forecast reaches thr. */
export function timeToThreshold(k: KalmanState, b: number, thr: number, jam: number, maxH = 300): number | null {
  if (k.x[0] >= thr) return 0
  for (let h = 1; h <= maxH; h++) {
    if (Math.min(jam, k.x[0] + k.x[1] * h + b * trendGain(h)) >= thr) return h
  }
  return null
}

export interface ForecastContext {
  zone: Zone
  t: number
  windowS: number
  lastObs: ZoneObservation
  cameraDegraded: boolean
  calibrated: boolean
  sigmaRel: number
  downstreamLoad: number | null // max load of zones this zone drains into
}

export function buildForecast(k: KalmanState, ctx: ForecastContext): ZoneForecast {
  const { zone, t, windowS, lastObs } = ctx
  const jam = zone.capacity * 1.25
  const b = qTrend(k)
  const curve = HORIZONS.map((h) => forecastPoint(k, b, h, jam, ctx.sigmaRel))
  const warnThr = zone.capacity * zone.warnRatio
  const critThr = zone.capacity * zone.criticalRatio
  const pWarn = exceedProbability(curve, warnThr)
  const pCritical = exceedProbability(curve, critThr)

  const reasons: string[] = []
  let confidence: Confidence = 'high'
  const ref = curve[12] // 120 s
  const relHalfWidth = (ref.hi80 - ref.lo80) / 2 / Math.max(ref.mean, 60)
  if (windowS < 20) {
    confidence = 'insufficient'
    reasons.push('reason.warmup')
  } else {
    if (windowS < 120) {
      confidence = 'low'
      reasons.push('reason.shortWindow')
    }
    if (relHalfWidth > 0.4) {
      confidence = 'low'
      reasons.push('reason.wideInterval')
    } else if (relHalfWidth > 0.2 && confidence === 'high') {
      confidence = 'medium'
      reasons.push('reason.moderateInterval')
    }
    if (ctx.cameraDegraded) {
      if (confidence === 'high') confidence = 'medium'
      reasons.push('reason.cameraDegraded')
    }
    if (!ctx.calibrated) reasons.push('reason.noDensity')
    if (reasons.length === 0) reasons.push('reason.stable')
  }

  const H = 120
  const factors: Factor[] = [
    { key: 'factor.inflow', value: lastObs.qIn, unit: 'p/min', effect: (lastObs.qIn / 60) * H },
    { key: 'factor.outflow', value: lastObs.qOut, unit: 'p/min', effect: -(lastObs.qOut / 60) * H },
    { key: 'factor.netFlow', value: k.x[1] * 60, unit: 'p/min', effect: k.x[1] * H },
    { key: 'factor.trend', value: b * 3600, unit: 'p/min²', effect: b * trendGain(H) },
    { key: 'factor.speed', value: lastObs.speedMps, unit: 'm/s', effect: 0 },
  ]
  if (ctx.downstreamLoad !== null)
    factors.push({ key: 'factor.downstreamLoad', value: ctx.downstreamLoad * 100, unit: '%', effect: 0 })

  return {
    zoneId: zone.id,
    madeAt: t,
    provenance: 'predicted',
    curve,
    pWarn,
    pCritical,
    timeToWarn: timeToThreshold(k, b, warnThr, jam),
    timeToCritical: timeToThreshold(k, b, critThr, jam),
    confidence,
    reasons,
    factors,
    modelVersion: MODEL_VERSION,
    dataAgeS: Math.max(0, t - lastObs.t),
    windowS,
    state: { n: k.x[0], qNet: k.x[1] * 60, qIn: lastObs.qIn, qOut: lastObs.qOut },
  }
}

export function unavailableForecast(zone: Zone, t: number, reason: string): ZoneForecast {
  return {
    zoneId: zone.id,
    madeAt: t,
    provenance: 'unavailable',
    curve: [],
    pWarn: 0,
    pCritical: 0,
    timeToWarn: null,
    timeToCritical: null,
    confidence: 'insufficient',
    reasons: [reason],
    factors: [],
    modelVersion: MODEL_VERSION,
    dataAgeS: 0,
    windowS: 0,
    state: { n: 0, qNet: 0, qIn: 0, qOut: 0 },
  }
}

/** Linear interpolation of a forecast curve at arbitrary horizon h (seconds). */
export function interpolate(curve: ForecastPoint[], h: number): ForecastPoint | null {
  if (curve.length === 0) return null
  if (h <= curve[0].h) return curve[0]
  for (let i = 1; i < curve.length; i++) {
    const b = curve[i]
    if (h <= b.h) {
      const a = curve[i - 1]
      const w = (h - a.h) / (b.h - a.h)
      const lerp = (x: number, y: number) => x + (y - x) * w
      return {
        h,
        mean: lerp(a.mean, b.mean),
        lo80: lerp(a.lo80, b.lo80),
        hi80: lerp(a.hi80, b.hi80),
        lo95: lerp(a.lo95, b.lo95),
        hi95: lerp(a.hi95, b.hi95),
      }
    }
  }
  return curve[curve.length - 1]
}
