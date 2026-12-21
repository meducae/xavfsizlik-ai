/**
 * WorldEngine — deterministic crowd-flow simulation ("Simulyatsiya rejimi").
 *
 * Ground truth: a zone network with conserved flow. Each zone drains at
 * N/τ along its links, limited by link capacity and by free space in the
 * downstream zone (so congestion spills back upstream).
 * Sensors: simulated cameras produce noisy counts (with occlusion under-count
 * at high density). The forecaster, alert rules and evaluation only ever use
 * those observations, strictly up to the current simulation second, and every
 * prediction is recorded before its outcome is observed.
 */
import { buildForecast, initKalman, kalmanStep, unavailableForecast, type KalmanState } from './forecast'
import { Rng, SCENARIOS, type ScenarioDef } from './scenarios'
import { bearing } from './venue'
import type {
  Calibration,
  DecisionAction,
  EvalSummary,
  Incident,
  LinkRuntime,
  RiskLevel,
  ScenarioId,
  ScenarioInfo,
  SystemEvent,
  Venue,
  Zone,
  ZoneForecast,
  ZoneObservation,
  ZoneRuntime,
} from './types'

const HISTORY_S = 1800
const EVAL_HORIZONS = [30, 60, 120, 300]
const COUNT_WINDOW = 15

export interface WorldSnapshot {
  t: number
  scenario: ScenarioInfo
  finished: boolean
  venue: Venue
  zones: Record<string, ZoneRuntime>
  links: Record<string, LinkRuntime>
  incidents: Incident[]
  events: SystemEvent[]
  evaluation: EvalSummary
  script: { t: number; key: string }[]
}

interface PendingPrediction {
  zoneId: string
  madeAt: number
  h: number
  predicted: number
  lo80: number
  hi80: number
  lo95: number
  hi95: number
}

const weidmann = (rho: number) => {
  const r = Math.max(rho, 0.05)
  if (r >= 5.4) return 0.05
  return Math.max(0.05, 1.34 * (1 - Math.exp(-1.913 * (1 / r - 1 / 5.4))))
}

export function riskOf(zone: Zone, load: number | null, f: ZoneForecast): RiskLevel {
  if (load === null) return 'unknown'
  if (load >= zone.criticalRatio || f.pCritical >= 0.6) return 'critical'
  if (load >= zone.warnRatio || f.pWarn >= 0.6) return 'warning'
  if (load >= 0.55 || f.pWarn >= 0.3) return 'elevated'
  return 'normal'
}

export class WorldEngine {
  readonly venue: Venue
  readonly def: ScenarioDef
  readonly seed: number
  t = 0
  private rng: Rng
  private N: Record<string, number> = {}
  private kalman: Record<string, KalmanState> = {}
  private hist: Record<string, ZoneObservation[]> = {}
  private forecasts: Record<string, ZoneForecast> = {}
  private risk: Record<string, RiskLevel> = {}
  private inWin: Record<string, number[]> = {}
  private outWin: Record<string, number[]> = {}
  private headingVec: Record<string, [number, number]> = {}
  private linkRate: Record<string, number> = {}
  private linkSat: Record<string, number> = {}
  private incidents: Incident[] = []
  private events: SystemEvent[] = []
  private pending: PendingPrediction[] = []
  private pairs: EvalSummary['pairs'] = []
  private stepTimes: number[] = []
  private lastEventAt: Record<string, number> = {}
  private calmSince: Record<string, number | null> = {}
  private evalCache: EvalSummary | null = null
  private seq = { inc: 0, ev: 0 }
  /** Cumulative boundary crossings (instrumentation only; no effect on dynamics). */
  readonly totals = { arrived: 0, departed: 0, initial: 0 }

  constructor(venue: Venue, scenarioId: ScenarioId = 'navruz-evening', seed = 20260321) {
    this.venue = structuredClone(venue)
    this.def = SCENARIOS[scenarioId]
    this.seed = seed
    this.rng = new Rng(seed)
    const initial: Record<string, number> = {
      'Z-SAY': 260,
      'Z-AMT': 620,
      'Z-STG': 240,
      'Z-MET': 40,
      'Z-CRS': 60,
      'Z-YRJ': 30,
    }
    for (const z of this.venue.zones) {
      this.N[z.id] = scenarioId === 'normal-day' ? Math.round((initial[z.id] ?? 50) * 0.6) : (initial[z.id] ?? 50)
      this.kalman[z.id] = initKalman()
      this.hist[z.id] = []
      this.inWin[z.id] = []
      this.outWin[z.id] = []
      this.headingVec[z.id] = [0, 0]
      this.calmSince[z.id] = null
      this.forecasts[z.id] = unavailableForecast(z, 0, 'reason.warmup')
      this.risk[z.id] = 'unknown'
    }
    this.totals.initial = Object.values(this.N).reduce((a, b) => a + b, 0)
    for (const l of this.venue.links) {
      this.linkRate[l.id] = 0
      this.linkSat[l.id] = 0
    }
    this.emit({ kind: 'scenario_started', zoneId: null, severity: 'info', params: { scenario: scenarioId } })
  }

  /** True total occupancy across zones (ground truth; for tests and audits). */
  trueTotal() {
    return Object.values(this.N).reduce((a, b) => a + b, 0)
  }

  get finished() {
    return this.t >= this.def.durationS
  }

  zone(id: string) {
    return this.venue.zones.find((z) => z.id === id)!
  }

  private zoneCameras(z: Zone) {
    return this.venue.cameras.filter((c) => c.zoneId === z.id)
  }

  /** Advance the world by one simulated second. */
  step() {
    if (this.finished) return
    const t0 = performance.now()
    const t = this.t
    const def = this.def
    const arrivals = def.arrivals(t)
    const dwell = def.dwell(t)
    const shareOv = def.shares(t)
    const capOv = def.capacity(t)

    // effective link parameters
    const links = this.venue.links.map((l) => ({
      l,
      share: shareOv[l.id] ?? l.share,
      cap: l.open ? (capOv[l.id] ?? l.capacityPmin) / 60 : 0,
    }))
    const shareSum: Record<string, number> = {}
    for (const e of links) if (e.l.from !== 'outside' && e.cap > 0) shareSum[e.l.from] = (shareSum[e.l.from] ?? 0) + e.share

    // desired flows (persons / s)
    const desired: Record<string, number> = {}
    for (const e of links) {
      if (e.l.from === 'outside') {
        desired[e.l.id] = Math.min((arrivals[e.l.id] ?? 0) / 60, e.cap)
      } else {
        const ss = shareSum[e.l.from] ?? 0
        if (ss <= 0 || e.cap <= 0) {
          desired[e.l.id] = 0
          continue
        }
        const leave = this.N[e.l.from] / Math.max(dwell[e.l.from] ?? 120, 5)
        desired[e.l.id] = Math.min(leave * (e.share / ss), e.cap)
      }
    }
    // downstream free space limits (spill-back)
    const incoming: Record<string, number> = {}
    for (const e of links) if (e.l.to !== 'outside') incoming[e.l.to] = (incoming[e.l.to] ?? 0) + desired[e.l.id]
    const scaleTo: Record<string, number> = {}
    for (const z of this.venue.zones) {
      const jam = z.capacity * 1.25
      const space = Math.max(0, jam - this.N[z.id])
      const inc = incoming[z.id] ?? 0
      scaleTo[z.id] = inc > space ? space / inc : 1
    }
    // sample integer moves
    const moved: Record<string, number> = {}
    const outTotal: Record<string, number> = {}
    for (const e of links) {
      const s = e.l.to === 'outside' ? 1 : scaleTo[e.l.to]
      const n = this.rng.poisson(desired[e.l.id] * s)
      moved[e.l.id] = n
      if (e.l.from !== 'outside') outTotal[e.l.from] = (outTotal[e.l.from] ?? 0) + n
    }
    // conservation: never move more people than a zone holds
    for (const z of this.venue.zones) {
      const tot = outTotal[z.id] ?? 0
      if (tot > this.N[z.id] && tot > 0) {
        const f = this.N[z.id] / tot
        for (const e of links) if (e.l.from === z.id) moved[e.l.id] = Math.floor(moved[e.l.id] * f)
      }
    }
    const inCount: Record<string, number> = {}
    const outCount: Record<string, number> = {}
    const hv: Record<string, [number, number]> = {}
    for (const e of links) {
      const n = moved[e.l.id]
      if (e.l.from !== 'outside') {
        this.N[e.l.from] -= n
        outCount[e.l.from] = (outCount[e.l.from] ?? 0) + n
        if (e.l.path.length >= 2 && n > 0) {
          const br = (bearing(e.l.path[0], e.l.path[e.l.path.length - 1]) * Math.PI) / 180
          const v = (hv[e.l.from] ??= [0, 0])
          v[0] += Math.sin(br) * n
          v[1] += Math.cos(br) * n
        }
      }
      if (e.l.to !== 'outside') {
        this.N[e.l.to] += n
        inCount[e.l.to] = (inCount[e.l.to] ?? 0) + n
      }
      if (e.l.from === 'outside') this.totals.arrived += n
      if (e.l.to === 'outside') this.totals.departed += n
      this.linkRate[e.l.id] = this.linkRate[e.l.id] * 0.88 + n * 60 * 0.12
      this.linkSat[e.l.id] = e.cap > 0 ? this.linkRate[e.l.id] / (e.cap * 60) : 0
    }

    this.t = t + 1
    const now = this.t

    // --- sensing + forecasting ------------------------------------------------
    for (const z of this.venue.zones) {
      const cams = this.zoneCameras(z)
      const live = cams.filter((c) => c.status !== 'offline')
      const hvz = hv[z.id]
      if (hvz) {
        const h = this.headingVec[z.id]
        h[0] = h[0] * 0.9 + hvz[0] * 0.1
        h[1] = h[1] * 0.9 + hvz[1] * 0.1
      }
      if (live.length === 0) {
        this.forecasts[z.id] = unavailableForecast(z, now, 'reason.noCamera')
        this.risk[z.id] = 'unknown'
        continue
      }
      const degraded = live.every((c) => c.status === 'degraded')
      const sigma = degraded ? 0.07 : 0.03
      const trueN = this.N[z.id]
      const rho = trueN / z.areaM2
      const occlusion = trueN * 0.06 * Math.min(1, Math.max(0, (rho - 1) / 1.5))
      const occ = Math.max(0, Math.round(trueN * (1 + sigma * this.rng.normal()) - occlusion + 1.5 * this.rng.normal()))
      const ci = Math.max(0, Math.round((inCount[z.id] ?? 0) * (1 + 0.05 * this.rng.normal())))
      const co = Math.max(0, Math.round((outCount[z.id] ?? 0) * (1 + 0.05 * this.rng.normal())))
      const iw = this.inWin[z.id]
      const ow = this.outWin[z.id]
      iw.push(ci)
      ow.push(co)
      if (iw.length > COUNT_WINDOW) iw.shift()
      if (ow.length > COUNT_WINDOW) ow.shift()
      const qIn = (iw.reduce((a, b) => a + b, 0) / iw.length) * 60
      const qOut = (ow.reduce((a, b) => a + b, 0) / ow.length) * 60
      const hvec = this.headingVec[z.id]
      const heading = ((Math.atan2(hvec[0], hvec[1]) * 180) / Math.PI + 360) % 360
      const calibrated = live.some((c) => c.calibration.reference !== null && c.calibration.status === 'valid')
      const obs: ZoneObservation = {
        t: now,
        occupancy: occ,
        qIn,
        qOut,
        speedMps: Math.max(0.05, weidmann(rho) * (1 + 0.04 * this.rng.normal())),
        headingDeg: heading,
        density: calibrated ? occ / z.areaM2 : null,
      }
      const hist = this.hist[z.id]
      hist.push(obs)
      if (hist.length > HISTORY_S) hist.shift()
      const k = kalmanStep(this.kalman[z.id], obs, sigma)
      const downstream = this.venue.links
        .filter((l) => l.from === z.id && l.to !== 'outside')
        .map((l) => this.zone(l.to))
        .map((dz) => {
          const h = this.hist[dz.id]
          return h.length ? h[h.length - 1].occupancy / dz.capacity : null
        })
        .filter((v): v is number => v !== null)
      const f = buildForecast(k, {
        zone: z,
        t: now,
        windowS: hist.length,
        lastObs: obs,
        cameraDegraded: degraded,
        calibrated,
        sigmaRel: sigma,
        downstreamLoad: downstream.length ? Math.max(...downstream) : null,
      })
      this.forecasts[z.id] = f
      this.risk[z.id] = f.confidence === 'insufficient' ? riskOf(z, occ / z.capacity, { ...f, pWarn: 0, pCritical: 0 }) : riskOf(z, occ / z.capacity, f)

      // blind evaluation: record now, score later
      if (now % 5 === 0 && f.confidence !== 'insufficient') {
        for (const h of EVAL_HORIZONS) {
          const p = f.curve.find((c) => c.h === h)!
          this.pending.push({ zoneId: z.id, madeAt: now, h, predicted: p.mean, lo80: p.lo80, hi80: p.hi80, lo95: p.lo95, hi95: p.hi95 })
        }
      }
      this.detect(z, obs, f)
    }
    this.resolvePending()
    if (now % 5 === 0) this.evalCache = null

    const dt = performance.now() - t0
    this.stepTimes.push(dt)
    if (this.stepTimes.length > 600) this.stepTimes.shift()
  }

  // --- events, alerts and incidents --------------------------------------------
  private emit(e: Omit<SystemEvent, 'id' | 't' | 'incidentId'> & { incidentId?: string | null }) {
    const ev: SystemEvent = { id: `EV-${++this.seq.ev}`, t: this.t, incidentId: e.incidentId ?? null, ...e }
    this.events.push(ev)
    if (this.events.length > 2000) this.events.shift()
    return ev
  }

  private rateLimited(key: string, gap: number) {
    const last = this.lastEventAt[key]
    if (last !== undefined && this.t - last < gap) return true
    this.lastEventAt[key] = this.t
    return false
  }

  private openIncident(zoneId: string) {
    return this.incidents.find((i) => i.zoneId === zoneId && (i.status === 'open' || i.status === 'acknowledged') && i.resolvedAt === null)
  }

  private suggestedActions(z: Zone, surge: boolean): string[] {
    const outSat = Math.max(0, ...this.venue.links.filter((l) => l.from === z.id).map((l) => this.linkSat[l.id] ?? 0))
    const acts: string[] = []
    if (outSat > 0.85) acts.push('action.redirectFlow', 'action.openReserveExit')
    if (surge || z.kind === 'street' || z.kind === 'corridor') acts.push('action.meterInflow')
    acts.push('action.dispatchStewards', 'action.announce')
    return [...new Set(acts)]
  }

  private detect(z: Zone, obs: ZoneObservation, f: ZoneForecast) {
    const hist = this.hist[z.id]
    const now = this.t
    let surge = false
    // inflow increase / outflow decrease on smoothed counts
    if (hist.length >= 150) {
      const mean = (a: ZoneObservation[], k: 'qIn' | 'qOut') => a.reduce((s, o) => s + o[k], 0) / a.length
      const recent = hist.slice(-30)
      const base = hist.slice(-150, -30)
      const inR = mean(recent, 'qIn')
      const inB = mean(base, 'qIn')
      if (inR > 18 && inR > inB * 1.3 && !this.rateLimited(`${z.id}:in`, 120)) {
        surge = true
        this.emit({ kind: 'inflow_increase', zoneId: z.id, severity: 'info', params: { zone: z.name, from: Math.round(inB), to: Math.round(inR) }, incidentId: this.openIncident(z.id)?.id })
      }
      const outR = mean(recent, 'qOut')
      const outB = mean(base, 'qOut')
      if (outB > 18 && outR < outB * 0.75 && !this.rateLimited(`${z.id}:out`, 120)) {
        this.emit({ kind: 'outflow_decrease', zoneId: z.id, severity: 'warning', params: { zone: z.name, from: Math.round(outB), to: Math.round(outR) }, incidentId: this.openIncident(z.id)?.id })
      }
    }
    if (f.confidence === 'insufficient') return

    const warnThr = z.capacity * z.warnRatio
    const critThr = z.capacity * z.criticalRatio
    let inc = this.openIncident(z.id)

    // early warning from forecast
    if (!inc && f.pWarn >= 0.6 && f.timeToWarn !== null && f.timeToWarn > 0 && f.timeToWarn <= 120) {
      inc = this.createIncident(z, 'congestion_forecast', f, surge)
      const e1 = this.emit({ kind: 'risk_detected', zoneId: z.id, severity: 'warning', incidentId: inc.id, params: { zone: z.name, p: Math.round(f.pWarn * 100), eta: Math.round(f.timeToWarn) } })
      const e2 = this.emit({ kind: 'alert_sent', zoneId: z.id, severity: 'warning', incidentId: inc.id, params: { zone: z.name, id: inc.id } })
      inc.eventIds.push(e1.id, e2.id)
    }
    // observed crossing
    if (obs.occupancy >= warnThr) {
      if (!inc) {
        inc = this.createIncident(z, 'threshold_crossed', f, surge)
        const e = this.emit({ kind: 'threshold_crossed', zoneId: z.id, severity: 'warning', incidentId: inc.id, params: { zone: z.name, n: obs.occupancy, thr: Math.round(warnThr) } })
        const e2 = this.emit({ kind: 'alert_sent', zoneId: z.id, severity: 'warning', incidentId: inc.id, params: { zone: z.name, id: inc.id } })
        inc.eventIds.push(e.id, e2.id)
        inc.crossedAt = now
        inc.leadTimeS = 0
      } else if (inc.crossedAt === null) {
        inc.crossedAt = now
        inc.leadTimeS = now - inc.detectedAt
        const e = this.emit({ kind: 'threshold_crossed', zoneId: z.id, severity: 'warning', incidentId: inc.id, params: { zone: z.name, n: obs.occupancy, thr: Math.round(warnThr) } })
        inc.eventIds.push(e.id)
      }
    }
    if (!inc) return
    // escalation
    if (inc.severity === 'warning' && (f.pCritical >= 0.6 || obs.occupancy >= critThr)) {
      inc.severity = 'critical'
      const e = this.emit({ kind: 'risk_detected', zoneId: z.id, severity: 'critical', incidentId: inc.id, params: { zone: z.name, p: Math.round(f.pCritical * 100), eta: Math.round(f.timeToCritical ?? 0) } })
      inc.eventIds.push(e.id)
    }
    // calm detection (system never closes an incident; operator resolves it)
    const calm = obs.occupancy < warnThr * 0.85 && f.pWarn < 0.2
    if (calm) {
      this.calmSince[z.id] ??= now
      if (now - (this.calmSince[z.id] ?? now) >= 60 && !inc.eventIds.some((id) => this.events.find((e) => e.id === id)?.kind === 'risk_cleared')) {
        const e = this.emit({ kind: 'risk_cleared', zoneId: z.id, severity: 'info', incidentId: inc.id, params: { zone: z.name } })
        inc.eventIds.push(e.id)
      }
    } else {
      this.calmSince[z.id] = null
    }
  }

  private createIncident(z: Zone, type: Incident['type'], f: ZoneForecast, surge: boolean): Incident {
    const inc: Incident = {
      id: `INC-${String(++this.seq.inc).padStart(4, '0')}`,
      type,
      zoneId: z.id,
      cameraIds: [...z.cameraIds],
      severity: f.pCritical >= 0.6 && f.timeToCritical !== null && f.timeToCritical <= 120 ? 'critical' : 'warning',
      status: 'open',
      detectedAt: this.t,
      leadTimeS: null,
      confidence: f.confidence,
      pAtDetection: f.pWarn,
      forecastAtDetection: f.curve.slice(),
      evidence: { window: this.hist[z.id].slice(-120), tStart: Math.max(0, this.t - 60), tEnd: this.t + 120 },
      suggestedActions: this.suggestedActions(z, surge),
      decisions: [],
      eventIds: [],
      crossedAt: null,
      resolvedAt: null,
    }
    this.incidents.push(inc)
    return inc
  }

  decide(incidentId: string, action: DecisionAction, by: string, note: string) {
    const inc = this.incidents.find((i) => i.id === incidentId)
    if (!inc) return
    inc.decisions.push({ action, by, at: this.t, note })
    if (action === 'acknowledge' || action === 'dispatch') inc.status = 'acknowledged'
    if (action === 'dismiss') {
      inc.status = 'dismissed'
      inc.resolvedAt = this.t
    }
    if (action === 'resolve') {
      inc.status = 'resolved'
      inc.resolvedAt = this.t
    }
    if (action === 'escalate') inc.severity = 'critical'
    const z = this.zone(inc.zoneId)
    const e = this.emit({ kind: 'operator_decision', zoneId: inc.zoneId, severity: 'info', incidentId: inc.id, params: { zone: z.name, action, by } })
    inc.eventIds.push(e.id)
  }

  setThresholds(zoneId: string, warnRatio: number, criticalRatio: number) {
    const z = this.zone(zoneId)
    z.warnRatio = warnRatio
    z.criticalRatio = criticalRatio
  }

  setCalibration(cameraId: string, calibration: Calibration) {
    const c = this.venue.cameras.find((x) => x.id === cameraId)
    if (c) c.calibration = calibration
  }

  // --- evaluation ------------------------------------------------------------------
  private resolvePending() {
    const now = this.t
    const keep: PendingPrediction[] = []
    for (const p of this.pending) {
      const target = p.madeAt + p.h
      if (target > now) {
        keep.push(p)
        continue
      }
      const hist = this.hist[p.zoneId]
      const o = hist.find((x) => x.t === target)
      if (o) this.pairs.push({ zoneId: p.zoneId, madeAt: p.madeAt, h: p.h, predicted: p.predicted, lo80: p.lo80, hi80: p.hi80, lo95: p.lo95, hi95: p.hi95, actual: o.occupancy })
    }
    this.pending = keep
    if (this.pairs.length > 12000) this.pairs.splice(0, this.pairs.length - 12000)
  }

  evaluation(): EvalSummary {
    if (this.evalCache) return this.evalCache
    const horizons = EVAL_HORIZONS.map((h) => {
      const ps = this.pairs.filter((p) => p.h === h)
      const n = ps.length
      if (n === 0) return { h, n, mae: 0, rmse: 0, mape: 0, bias: 0, coverage80: 0, coverage95: 0 }
      let ae = 0
      let se = 0
      let ape = 0
      let bias = 0
      let c80 = 0
      for (const p of ps) {
        const e = p.predicted - p.actual
        ae += Math.abs(e)
        se += e * e
        ape += Math.abs(e) / Math.max(p.actual, 20)
        bias += e
        if (p.actual >= p.lo80 && p.actual <= p.hi80) c80++
      }
      let c95 = 0
      for (const p of ps) if (p.actual >= p.lo95 && p.actual <= p.hi95) c95++
      return { h, n, mae: ae / n, rmse: Math.sqrt(se / n), mape: (ape / n) * 100, bias: bias / n, coverage80: c80 / n, coverage95: c95 / n }
    })
    const fc = this.incidents.filter((i) => i.type === 'congestion_forecast')
    const tp = fc.filter((i) => i.crossedAt !== null)
    const falseAlerts = fc.filter((i) => i.crossedAt === null && this.t - i.detectedAt > 240)
    const missed = this.incidents.filter((i) => i.type === 'threshold_crossed')
    const sorted = [...this.stepTimes].sort((a, b) => a - b)
    const q = (p: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : 0)
    this.evalCache = {
      horizons,
      pairs: this.pairs.slice(-4000),
      pending: this.pending.length,
      alerts: {
        total: this.incidents.length,
        truePositive: tp.length,
        falseAlerts: falseAlerts.length,
        missedCrossings: missed.length,
        leadTimesS: tp.map((i) => i.leadTimeS ?? 0),
      },
      stepMs: { p50: q(0.5), p95: q(0.95) },
    }
    return this.evalCache
  }

  snapshot(): WorldSnapshot {
    const zones: Record<string, ZoneRuntime> = {}
    for (const z of this.venue.zones) {
      const h = this.hist[z.id]
      const live = this.zoneCameras(z).some((c) => c.status !== 'offline')
      const obs = live && h.length ? h[h.length - 1] : null
      zones[z.id] = {
        zoneId: z.id,
        obs,
        history: h.slice(),
        forecast: this.forecasts[z.id],
        risk: this.risk[z.id],
        load: obs ? obs.occupancy / z.capacity : null,
      }
    }
    const links: Record<string, LinkRuntime> = {}
    for (const l of this.venue.links) links[l.id] = { linkId: l.id, ratePmin: this.linkRate[l.id], saturation: this.linkSat[l.id] }
    return {
      t: this.t,
      scenario: { id: this.def.id, durationS: this.def.durationS, clockStart: this.def.clockStart },
      finished: this.finished,
      venue: structuredClone(this.venue),
      zones,
      links,
      incidents: this.incidents.map((i) => ({ ...i, decisions: [...i.decisions], eventIds: [...i.eventIds] })),
      events: this.events.slice(),
      evaluation: this.evaluation(),
      script: this.def.script,
    }
  }
}
