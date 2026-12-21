/**
 * useWorld — the single live data source for every workspace.
 *
 *   const zones = useWorld((s) => s.zones)
 *   const t = useWorld((s) => s.t)
 *   useWorld.getState().play()
 *
 * The engine steps in simulated seconds; `speed` maps real seconds to
 * simulated seconds. Snapshots are published at ~4 Hz.
 */
import { create } from 'zustand'
import { WorldEngine, type WorldSnapshot } from './engine'
import { interpolate } from './forecast'
import { SCENARIOS } from './scenarios'
import { VENUE } from './venue'
import type { Calibration, DecisionAction, ForecastPoint, RiskLevel, ScenarioId } from './types'
import { useAppStore } from '@/store/app'

export const SPEEDS = [1, 2, 5, 10, 30] as const
export type Speed = (typeof SPEEDS)[number]

interface WorldActions {
  running: boolean
  speed: Speed
  seed: number
  /** Monotonic counter, increments on each publish. */
  version: number
  play: () => void
  pause: () => void
  setSpeed: (s: Speed) => void
  reset: (scenario?: ScenarioId, seed?: number) => void
  decide: (incidentId: string, action: DecisionAction, note?: string) => void
  setThresholds: (zoneId: string, warnRatio: number, criticalRatio: number) => void
  setCalibration: (cameraId: string, calibration: Calibration) => void
}

export type WorldState = WorldSnapshot & WorldActions

let engine = new WorldEngine(VENUE, 'navruz-evening')
// Warm up 45 simulated seconds so the first screen already has a forecast.
for (let i = 0; i < 45; i++) engine.step()

export const useWorld = create<WorldState>()((set, get) => ({
  ...engine.snapshot(),
  running: true,
  speed: 1,
  seed: engine.seed,
  version: 0,
  play: () => {
    if (engine.finished) return
    set({ running: true })
  },
  pause: () => set({ running: false }),
  setSpeed: (speed) => set({ speed }),
  reset: (scenario, seed) => {
    const id = scenario ?? get().scenario.id
    engine = new WorldEngine(VENUE, id, seed ?? get().seed)
    for (let i = 0; i < 45; i++) engine.step()
    useAppStore.getState().logAudit('simulation.reset', id, `seed=${engine.seed}`)
    set({ ...engine.snapshot(), seed: engine.seed, running: true, version: get().version + 1 })
  },
  decide: (incidentId, action, note = '') => {
    const user = useAppStore.getState().user
    engine.decide(incidentId, action, user?.name ?? 'operator', note)
    useAppStore.getState().logAudit(`incident.${action}`, incidentId, note)
    publish()
  },
  setThresholds: (zoneId, warnRatio, criticalRatio) => {
    engine.setThresholds(zoneId, warnRatio, criticalRatio)
    useAppStore.getState().logAudit('zone.thresholds', zoneId, `warn=${warnRatio} critical=${criticalRatio}`)
    publish()
  },
  setCalibration: (cameraId, calibration) => {
    engine.setCalibration(cameraId, calibration)
    useAppStore.getState().logAudit('camera.calibration', cameraId, calibration.status)
    publish()
  },
}))

function publish() {
  useWorld.setState({ ...engine.snapshot(), version: useWorld.getState().version + 1 })
}

// --- real-time driver -----------------------------------------------------------
let acc = 0
let last = performance.now()
const PUBLISH_MS = 250
if (typeof window !== 'undefined') {
  window.setInterval(() => {
    const now = performance.now()
    const dtReal = Math.min(1, (now - last) / 1000)
    last = now
    const s = useWorld.getState()
    if (!s.running) return
    acc += dtReal * s.speed
    let stepped = false
    while (acc >= 1) {
      engine.step()
      acc -= 1
      stepped = true
      if (engine.finished) break
    }
    if (stepped) {
      useWorld.setState({ ...engine.snapshot(), version: s.version + 1, running: !engine.finished })
    }
  }, PUBLISH_MS)
}

// --- selectors / helpers -----------------------------------------------------------

/** Simulated wall-clock Date for simulation second t. */
export function simClock(t: number, clockStart = useWorld.getState().scenario.clockStart) {
  return new Date(clockStart + t * 1000)
}

/** hh:mm:ss in Tashkent time (UTC+5) for a simulation second. */
export function fmtSimTime(t: number, clockStart = useWorld.getState().scenario.clockStart) {
  const d = new Date(clockStart + t * 1000 + 5 * 3600 * 1000)
  return d.toISOString().slice(11, 19)
}

export function scenarioScript(id: ScenarioId) {
  return SCENARIOS[id].script
}

export interface NetworkZoneAt {
  zoneId: string
  provenance: 'simulated' | 'predicted' | 'unavailable'
  point: ForecastPoint | null // occupancy at horizon (h = 0 → observed)
  load: number | null
  risk: RiskLevel
}

/**
 * Zone network state at horizon h seconds (0 = now, observed).
 * Used by Future View on the map. Link rates at h scale with the origin
 * zone's predicted occupancy, capped by link capacity.
 */
export function networkAt(s: WorldSnapshot, h: number) {
  const zones: NetworkZoneAt[] = s.venue.zones.map((z) => {
    const rt = s.zones[z.id]
    if (!rt.obs) return { zoneId: z.id, provenance: 'unavailable', point: null, load: null, risk: 'unknown' }
    if (h <= 0) {
      const o = rt.obs.occupancy
      return { zoneId: z.id, provenance: 'simulated', point: { h: 0, mean: o, lo80: o, hi80: o, lo95: o, hi95: o }, load: o / z.capacity, risk: rt.risk }
    }
    const p = interpolate(rt.forecast.curve, h)
    if (!p) return { zoneId: z.id, provenance: 'unavailable', point: null, load: null, risk: 'unknown' }
    const load = p.mean / z.capacity
    const risk: RiskLevel = load >= z.criticalRatio ? 'critical' : load >= z.warnRatio ? 'warning' : load >= 0.55 ? 'elevated' : 'normal'
    return { zoneId: z.id, provenance: 'predicted', point: p, load, risk }
  })
  const byId = Object.fromEntries(zones.map((z) => [z.zoneId, z]))
  const flows = s.venue.links.map((l) => {
    const now = s.links[l.id]
    let rate = now.ratePmin
    if (h > 0 && l.from !== 'outside') {
      const o = s.zones[l.from].obs?.occupancy
      const p = byId[l.from]?.point?.mean
      if (o && p !== undefined) rate = Math.min(l.capacityPmin, now.ratePmin * (p / Math.max(o, 1)))
    }
    return { linkId: l.id, ratePmin: rate, saturation: rate / l.capacityPmin, provenance: h > 0 ? ('predicted' as const) : ('simulated' as const) }
  })
  return { h, zones, flows }
}
