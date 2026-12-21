/**
 * Calibration validation. Pure geometry on normalised image coordinates.
 * Issue keys are translated under the `cameras` namespace (`calib.*`).
 */
import type { Calibration, ImgPt } from '@/data/types'

export function polygonArea(poly: ImgPt[]) {
  let s = 0
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i]
    const [x2, y2] = poly[(i + 1) % poly.length]
    s += x1 * y2 - x2 * y1
  }
  return Math.abs(s) / 2
}

function orient(a: ImgPt, b: ImgPt, c: ImgPt) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
}

/** Proper intersection of segments ab and cd (shared endpoints excluded). */
export function segmentsIntersect(a: ImgPt, b: ImgPt, c: ImgPt, d: ImgPt) {
  const o1 = orient(a, b, c)
  const o2 = orient(a, b, d)
  const o3 = orient(c, d, a)
  const o4 = orient(c, d, b)
  return o1 * o2 < 0 && o3 * o4 < 0
}

export function selfIntersects(poly: ImgPt[]) {
  const n = poly.length
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (Math.abs(i - j) <= 1 || (i === 0 && j === n - 1)) continue
      if (segmentsIntersect(poly[i], poly[(i + 1) % n], poly[j], poly[(j + 1) % n])) return true
    }
  }
  return false
}

export function pointInPolygon(p: ImgPt, poly: ImgPt[]) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** True if segment ab crosses the polygon boundary or lies inside it. */
export function lineTouchesPolygon(a: ImgPt, b: ImgPt, poly: ImgPt[]) {
  if (pointInPolygon(a, poly) || pointInPolygon(b, poly)) return true
  for (let i = 0; i < poly.length; i++) if (segmentsIntersect(a, b, poly[i], poly[(i + 1) % poly.length])) return true
  return false
}

const dist = (a: ImgPt, b: ImgPt) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** Validate a calibration and return it with `status` and `issues` filled in. */
export function validateCalibration(c: Calibration): Calibration {
  const issues: string[] = []
  let invalid = false
  const zone = c.zones[0]
  if (!zone || zone.polygon.length < 3) {
    issues.push('calib.noPolygon')
  } else {
    if (selfIntersects(zone.polygon)) {
      issues.push('calib.selfIntersect')
      invalid = true
    }
    if (polygonArea(zone.polygon) < 0.02) {
      issues.push('calib.polygonSmall')
      invalid = true
    }
    if (!(zone.capacity > 0) || !Number.isFinite(zone.capacity)) {
      issues.push('calib.capacity')
      invalid = true
    }
  }
  const line = c.lines[0]
  if (!line) {
    issues.push('calib.noLine')
  } else {
    if (dist(line.a, line.b) < 0.05) {
      issues.push('calib.lineShort')
      invalid = true
    }
    if (zone && zone.polygon.length >= 3 && !lineTouchesPolygon(line.a, line.b, zone.polygon)) {
      issues.push('calib.lineOutside')
      invalid = true
    }
  }
  if (!c.reference) {
    issues.push('calib.noReference')
  } else {
    if (dist(c.reference.a, c.reference.b) < 0.04) {
      issues.push('calib.refShort')
      invalid = true
    }
    if (!(c.reference.meters >= 0.5 && c.reference.meters <= 200)) {
      issues.push('calib.refMeters')
      invalid = true
    }
  }
  const status: Calibration['status'] = invalid ? 'invalid' : issues.length ? 'incomplete' : 'valid'
  return { ...c, status, issues }
}
