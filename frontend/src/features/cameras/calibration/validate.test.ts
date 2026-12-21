import { describe, expect, it } from 'vitest'
import type { Calibration } from '@/data/types'
import { lineTouchesPolygon, polygonArea, selfIntersects, validateCalibration } from './validate'

const base = (): Calibration => ({
  zones: [{ id: 'z', name: 'Z', polygon: [[0.1, 0.4], [0.9, 0.4], [0.95, 0.95], [0.05, 0.95]], capacity: 300 }],
  lines: [{ id: 'l', name: 'L', a: [0.15, 0.7], b: [0.85, 0.7], inSide: 'left' }],
  reference: { a: [0.2, 0.9], b: [0.8, 0.9], meters: 14 },
  status: 'incomplete',
  issues: [],
  updatedAt: null,
})

describe('calibration geometry', () => {
  it('computes polygon area (unit square = 1)', () => {
    expect(polygonArea([[0, 0], [1, 0], [1, 1], [0, 1]])).toBeCloseTo(1)
  })
  it('detects a bow-tie polygon', () => {
    expect(selfIntersects([[0, 0], [1, 1], [1, 0], [0, 1]])).toBe(true)
    expect(selfIntersects([[0, 0], [1, 0], [1, 1], [0, 1]])).toBe(false)
  })
  it('knows whether a line touches the polygon', () => {
    const sq: [number, number][] = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]]
    expect(lineTouchesPolygon([0.1, 0.5], [0.9, 0.5], sq)).toBe(true)
    expect(lineTouchesPolygon([0.0, 0.05], [0.9, 0.1], sq)).toBe(false)
  })
})

describe('validateCalibration', () => {
  it('accepts a complete calibration', () => {
    const v = validateCalibration(base())
    expect(v.status).toBe('valid')
    expect(v.issues).toEqual([])
  })
  it('is incomplete without a reference distance (no physical density)', () => {
    const v = validateCalibration({ ...base(), reference: null })
    expect(v.status).toBe('incomplete')
    expect(v.issues).toContain('calib.noReference')
  })
  it('is invalid for a self-intersecting polygon', () => {
    const c = base()
    c.zones[0].polygon = [[0.1, 0.4], [0.9, 0.95], [0.9, 0.4], [0.1, 0.95]]
    expect(validateCalibration(c).status).toBe('invalid')
  })
  it('is invalid when the counting line misses the zone', () => {
    const c = base()
    c.lines[0] = { ...c.lines[0], a: [0.1, 0.1], b: [0.9, 0.12] }
    expect(validateCalibration(c).issues).toContain('calib.lineOutside')
  })
  it('rejects absurd reference lengths and capacities', () => {
    const c = base()
    c.reference = { ...c.reference!, meters: 0 }
    c.zones[0].capacity = 0
    const v = validateCalibration(c)
    expect(v.status).toBe('invalid')
    expect(v.issues).toEqual(expect.arrayContaining(['calib.refMeters', 'calib.capacity']))
  })
})
