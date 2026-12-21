/**
 * Fraction of its zone each simulated camera sees (field-of-view coverage).
 * People in view = zone occupancy (simulated) × coverage. Configuration of
 * the simulated sensor layout, not a measurement.
 */
export const COVERAGE: Record<string, number> = {
  'CAM-01': 0.3,
  'CAM-02': 0.42,
  'CAM-03': 0.38,
  'CAM-04': 0.9,
  'CAM-05': 0.45,
  'CAM-06': 0.85,
  'CAM-07': 0.8,
}

export const coverageOf = (cameraId: string) => COVERAGE[cameraId] ?? 0.5

/** Time of day lighting from the simulated clock (Tashkent, UTC+5). */
export function lightAt(clockStart: number, t: number): 'day' | 'dusk' | 'night' {
  const hour = new Date(clockStart + t * 1000 + 5 * 3600 * 1000).getUTCHours()
  if (hour >= 19 || hour < 6) return 'night'
  if (hour >= 17) return 'dusk'
  return 'day'
}
