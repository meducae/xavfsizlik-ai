/**
 * VOQEA AI shared data contract.
 *
 * In this MVP every value comes from the deterministic crowd-flow simulator in
 * `src/data/engine.ts` ("Simulyatsiya rejimi"). Forecasts, risk levels,
 * incidents and evaluation metrics are genuinely *computed* from the simulated
 * observations; nothing is hardcoded. The UI must label it as simulated.
 * A real backend can later implement the same shapes.
 */

export type LngLat = [number, number]
/** Normalised image coordinate, 0..1 on both axes (origin top-left). */
export type ImgPt = [number, number]

/** Where a value comes from. Used for visual encoding (solid vs dashed). */
export type Provenance = 'simulated' | 'predicted' | 'propagated' | 'unavailable'

export type RiskLevel = 'normal' | 'elevated' | 'warning' | 'critical' | 'unknown'
export type Confidence = 'high' | 'medium' | 'low' | 'insufficient'

export type ZoneKind = 'plaza' | 'street' | 'transit' | 'entrance' | 'corridor'

export interface Zone {
  id: string
  name: string
  kind: ZoneKind
  polygon: LngLat[] // closed ring not required
  centroid: LngLat
  areaM2: number
  /** Safe operating capacity, persons. */
  capacity: number
  /** Thresholds as a fraction of capacity, configurable per zone. */
  warnRatio: number
  criticalRatio: number
  cameraIds: string[]
}

export interface ZoneLink {
  id: string
  from: string // zone id or 'outside'
  to: string // zone id or 'outside'
  /** Fraction of the origin zone's outflow routed through this link (0..1). */
  share: number
  /** Physical throughput limit, persons per minute. */
  capacityPmin: number
  path: LngLat[]
  open: boolean
}

export interface CountLine {
  id: string
  name: string
  a: ImgPt
  b: ImgPt
  /** Which side of a→b counts as "inside" the zone. */
  inSide: 'left' | 'right'
}

export interface CalibZone {
  id: string
  name: string
  polygon: ImgPt[]
  capacity: number
}

export interface Calibration {
  zones: CalibZone[]
  lines: CountLine[]
  /** Reference distance used for metric scale; null = not calibrated. */
  reference: { a: ImgPt; b: ImgPt; meters: number } | null
  status: 'valid' | 'incomplete' | 'invalid'
  issues: string[] // i18n keys
  updatedAt: number | null // epoch ms
}

export interface Camera {
  id: string // e.g. 'CAM-01'
  name: string
  zoneId: string
  location: LngLat
  bearingDeg: number // direction the camera looks, 0 = north
  fovDeg: number
  status: 'online' | 'degraded' | 'offline'
  source: 'simulated'
  calibration: Calibration
}

export interface Venue {
  id: string
  name: string
  city: string
  center: LngLat
  zoom: number
  zones: Zone[]
  links: ZoneLink[]
  cameras: Camera[]
}

/** One 1-second observation of a zone. All counts are simulated detections. */
export interface ZoneObservation {
  t: number // simulation seconds since scenario start
  occupancy: number // persons (detected, noisy)
  qIn: number // persons / minute
  qOut: number // persons / minute
  speedMps: number // mean walking speed
  headingDeg: number // dominant movement direction on the map, 0 = north
  /** persons / m², only when the zone's camera is calibrated, else null. */
  density: number | null
}

export interface ForecastPoint {
  h: number // horizon, seconds
  mean: number
  lo80: number
  hi80: number
  lo95: number
  hi95: number
}

export interface Factor {
  key: string // i18n key, e.g. 'factor.netInflow'
  value: number
  unit: string // 'p/min' | 'p' | 'm/s' | '%' | 's'
  /** Signed contribution to predicted change at the reference horizon, persons. */
  effect: number
}

export interface ZoneForecast {
  zoneId: string
  madeAt: number // sim seconds
  provenance: 'predicted' | 'propagated' | 'unavailable'
  /** h = 0..300 s at 10 s resolution. Empty when unavailable. */
  curve: ForecastPoint[]
  pWarn: number // P(occupancy ≥ warn threshold) within 120 s
  pCritical: number
  timeToWarn: number | null // seconds from now, mean estimate
  timeToCritical: number | null
  confidence: Confidence
  reasons: string[] // i18n keys explaining the confidence
  factors: Factor[]
  modelVersion: string
  dataAgeS: number
  windowS: number // seconds of observation history used
  /** Kalman state, exposed for the explanation panel. */
  state: { n: number; qNet: number; qIn: number; qOut: number }
}

export interface ZoneRuntime {
  zoneId: string
  obs: ZoneObservation | null // null = no camera data
  history: ZoneObservation[] // ring buffer, oldest first, up to 1800 s
  forecast: ZoneForecast
  risk: RiskLevel
  /** occupancy / capacity using latest observation (or forecast for propagated) */
  load: number | null
}

export interface LinkRuntime {
  linkId: string
  ratePmin: number // current simulated flow
  saturation: number // ratePmin / capacityPmin
}

export type IncidentType = 'congestion_forecast' | 'threshold_crossed' | 'inflow_surge' | 'outflow_drop'
export type IncidentStatus = 'open' | 'acknowledged' | 'resolved' | 'dismissed'
export type DecisionAction = 'acknowledge' | 'dispatch' | 'dismiss' | 'resolve' | 'escalate'

export interface SystemEvent {
  id: string
  t: number // sim seconds
  zoneId: string | null
  incidentId: string | null
  kind:
    | 'scenario_started'
    | 'inflow_increase'
    | 'outflow_decrease'
    | 'risk_detected'
    | 'alert_sent'
    | 'threshold_crossed'
    | 'operator_decision'
    | 'risk_cleared'
    | 'capacity_change'
  severity: 'info' | 'warning' | 'critical'
  /** i18n key `event.<kind>` + params for interpolation */
  params: Record<string, string | number>
}

export interface Incident {
  id: string // INC-0001
  type: IncidentType
  zoneId: string
  cameraIds: string[]
  severity: 'warning' | 'critical'
  status: IncidentStatus
  detectedAt: number // sim seconds
  /** Seconds between the warning and the (predicted or observed) crossing. */
  leadTimeS: number | null
  confidence: Confidence
  pAtDetection: number
  forecastAtDetection: ForecastPoint[]
  evidence: {
    window: ZoneObservation[] // observations up to detection
    tStart: number // related camera segment, sim seconds
    tEnd: number
  }
  suggestedActions: string[] // i18n keys; never executed automatically
  decisions: { action: DecisionAction; by: string; at: number; note: string }[]
  eventIds: string[]
  crossedAt: number | null // when the observed threshold crossing happened
  resolvedAt: number | null
}

export interface HorizonMetrics {
  h: number
  n: number
  mae: number
  rmse: number
  mape: number
  bias: number
  coverage80: number
  coverage95: number
}

export interface EvalSummary {
  horizons: HorizonMetrics[]
  /** Recorded (made before the outcome was known) prediction vs outcome pairs. */
  pairs: { zoneId: string; madeAt: number; h: number; predicted: number; lo80: number; hi80: number; lo95: number; hi95: number; actual: number }[]
  pending: number
  alerts: { total: number; truePositive: number; falseAlerts: number; missedCrossings: number; leadTimesS: number[] }
  stepMs: { p50: number; p95: number } // measured engine step time
}

export type ScenarioId = 'navruz-evening' | 'normal-day' | 'metro-disruption'

export interface ScenarioInfo {
  id: ScenarioId
  durationS: number
  /** Simulated wall-clock time at t = 0 (epoch ms), for display only. */
  clockStart: number
}
