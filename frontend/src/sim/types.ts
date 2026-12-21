/**
 * Digital Twin simulation types. Pure data, no DOM.
 * Coordinates are metres: x to the east, y to the south (y = 0 is the north wall).
 */

export type ExitId = 'X1' | 'X2' | 'X3' | 'X4'
export type EntranceId = 'E1' | 'E2'
export type CorridorId = 'west' | 'east'
export type ZoneId = 'Z-ENT' | 'Z-HALL' | 'Z-WC' | 'Z-EC' | 'Z-LOB'

/** Axis-aligned rectangle [x0, y0, x1, y1] in metres. */
export type Rect = [number, number, number, number]

export interface ExitDef {
  id: ExitId
  /** Opening in the outer wall; agents inside it are leaving the building. */
  portal: Rect
  /** Unit vector pointing out of the building through the portal. */
  outward: [number, number]
  widthM: number
  reserve: boolean
}

export interface EntranceDef {
  id: EntranceId
  portal: Rect
  /** Where arriving people appear, just inside the opening. */
  spawn: Rect
}

export interface ZoneDef {
  id: ZoneId
  rect: Rect
}

export interface GateDef {
  /** Cells that become solid when the corridor is closed. */
  id: string
  corridor: CorridorId
  rect: Rect
}

export interface WallDef {
  rect: Rect
  /** Rendering hint: wall height in metres. */
  height: number
  kind: 'outer' | 'inner' | 'block' | 'desk' | 'podium'
}

export interface ColumnDef {
  x: number
  y: number
  r: number
}

export interface VenueDef {
  id: string
  widthM: number
  heightM: number
  cellM: number
  walls: WallDef[]
  columns: ColumnDef[]
  exits: ExitDef[]
  entrances: EntranceDef[]
  zones: ZoneDef[]
  gates: GateDef[]
}

/** Scenario configuration — everything an operator can change. */
export interface TwinConfig {
  /** Total arrivals per minute across all entrances. */
  inflowPmin: number
  /** Seconds during which people keep arriving. */
  inflowDurationS: number
  /** Fraction of arrivals using entrance E1 (rest use E2). */
  entranceSplit: number
  exits: Record<ExitId, boolean>
  corridors: Record<CorridorId, boolean>
  /** Specific exit capacity, persons per metre of opening per second. */
  exitFlowPms: number
  /** Initial route choice weights (movement distribution). */
  routeWeights: Record<ExitId, number>
  /** Probability that a person re-evaluates their exit every few seconds (0..1). */
  adaptivity: number
  /** Local density (persons/m²) above which a 2×2 m cell counts as congested. */
  densityThreshold: number
  /** Safe capacity per zone, persons. */
  zoneCapacity: Record<ZoneId, number>
  /** Hard stop for a run, seconds. */
  maxS: number
}

/** Shape persisted to localStorage['voqea.twin.results'] (read by Analytics). */
export interface Metrics {
  peakOccupancy: number
  maxQueue: number
  congestionS: number
  clearanceS: number
}

export interface DetailedMetrics extends Metrics {
  /** False when the venue had not emptied by `maxS`; clearanceS is then a lower bound. */
  cleared: boolean
  peakDensity: number
  peakZone: Record<ZoneId, number>
  arrived: number
  exited: number
  meanTravelS: number
  maxTravelS: number
  exitedByExit: Record<ExitId, number>
  durationS: number
}

export interface TwinResult {
  at: number
  scenarioA: { label: string; config?: TwinConfig; cleared?: boolean }
  scenarioB: { label: string; interventionId?: string; config?: TwinConfig; cleared?: boolean }
  metricsA: Metrics
  metricsB: Metrics
  seed?: number
}

export const TWIN_RESULTS_KEY = 'voqea.twin.results'

/** One sample per simulated second. */
export interface TimeSeries {
  t: number[]
  inside: number[]
  backlog: number[]
  maxDensity: number[]
  queue: number[] // largest exit queue, persons
  queueByExit: Record<ExitId, number[]>
  zoneOcc: Record<ZoneId, number[]>
  exitRate: Record<ExitId, number[]> // persons that left in that second
}
