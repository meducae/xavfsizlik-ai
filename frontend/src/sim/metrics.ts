/**
 * Run metrics, computed only from recorded simulation samples.
 *
 *  peakOccupancy  max people inside the venue (1 s samples)
 *  maxQueue       max people waiting near a single exit (within 8 m, speed < 0.5 m/s)
 *  congestionS    seconds during which at least one 2×2 m cell exceeded the density threshold
 *  clearanceS     seconds from the end of inflow until the venue was empty
 *                 (if not empty by the end of the run: elapsed time, flagged `cleared: false`)
 */
import type { DetailedMetrics, ExitId, TimeSeries, ZoneId } from './types'

export interface SummaryInput {
  series: TimeSeries
  densityThreshold: number
  inflowEndS: number
  clearedAtS: number | null
  endS: number
  arrived: number
  exited: number
  travelSumS: number
  travelMaxS: number
  exitedByExit: Record<ExitId, number>
}

const max = (a: number[]) => a.reduce((m, v) => (v > m ? v : m), 0)

export function summarize(i: SummaryInput): DetailedMetrics {
  const s = i.series
  const peakZone = {} as Record<ZoneId, number>
  for (const z of Object.keys(s.zoneOcc) as ZoneId[]) peakZone[z] = max(s.zoneOcc[z])
  const congestionS = s.maxDensity.filter((d) => d >= i.densityThreshold).length
  const cleared = i.clearedAtS !== null
  const clearanceS = cleared ? Math.max(0, (i.clearedAtS as number) - i.inflowEndS) : Math.max(0, i.endS - i.inflowEndS)
  return {
    peakOccupancy: max(s.inside),
    maxQueue: max(s.queue),
    congestionS,
    clearanceS: Math.round(clearanceS * 10) / 10,
    cleared,
    peakDensity: max(s.maxDensity),
    peakZone,
    arrived: i.arrived,
    exited: i.exited,
    meanTravelS: i.exited > 0 ? i.travelSumS / i.exited : 0,
    maxTravelS: i.travelMaxS,
    exitedByExit: { ...i.exitedByExit },
    durationS: Math.round(i.endS * 10) / 10,
  }
}

/** Relative change B vs A in percent (negative = B lower). Null when A is 0. */
export function delta(a: number, b: number) {
  if (a === 0) return b === 0 ? 0 : null
  return ((b - a) / a) * 100
}
