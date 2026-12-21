/** Small planar geometry helpers for overlays (local equirectangular metres). */
import type { LngLat } from '@/data/types'

const KY = 111_320
const kx = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180)

export function scalePolygon(poly: LngLat[], c: LngLat, s: number): LngLat[] {
  return poly.map(([x, y]) => [c[0] + (x - c[0]) * s, c[1] + (y - c[1]) * s])
}

export function closeRing(poly: LngLat[]): LngLat[] {
  const a = poly[0]
  const b = poly[poly.length - 1]
  return a[0] === b[0] && a[1] === b[1] ? poly : [...poly, a]
}

export function pointInPolygon(p: LngLat, poly: LngLat[]) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Deterministic jittered grid samples inside a polygon (~spacingM apart). */
export function samplePolygon(poly: LngLat[], spacingM: number, seed = 1): LngLat[] {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of poly) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  const lat = (minY + maxY) / 2
  const dx = spacingM / kx(lat)
  const dy = spacingM / KY
  let s = seed
  const rnd = () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
  const out: LngLat[] = []
  for (let y = minY; y <= maxY; y += dy) {
    for (let x = minX; x <= maxX; x += dx) {
      const p: LngLat = [x + (rnd() - 0.5) * dx * 0.8, y + (rnd() - 0.5) * dy * 0.8]
      if (pointInPolygon(p, poly)) out.push(p)
    }
  }
  return out
}

export function pathLength(path: LngLat[]) {
  let L = 0
  for (let i = 1; i < path.length; i++) L += distM(path[i - 1], path[i])
  return L
}

export function distM(a: LngLat, b: LngLat) {
  return Math.hypot((b[0] - a[0]) * kx(a[1]), (b[1] - a[1]) * KY)
}

/** Point at fraction f (0..1) along a polyline. */
export function along(path: LngLat[], f: number): LngLat {
  if (path.length === 1) return path[0]
  const total = pathLength(path)
  let target = Math.max(0, Math.min(1, f)) * total
  for (let i = 1; i < path.length; i++) {
    const d = distM(path[i - 1], path[i])
    if (target <= d || i === path.length - 1) {
      const w = d > 0 ? Math.min(1, target / d) : 0
      const a = path[i - 1]
      const b = path[i]
      return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w]
    }
    target -= d
  }
  return path[path.length - 1]
}

/** Field-of-view wedge polygon for a camera. */
export function fovWedge(loc: LngLat, bearingDeg: number, fovDeg: number, rangeM: number, steps = 14): LngLat[] {
  const out: LngLat[] = [loc]
  for (let i = 0; i <= steps; i++) {
    const a = ((bearingDeg - fovDeg / 2 + (fovDeg * i) / steps) * Math.PI) / 180
    out.push([loc[0] + (Math.sin(a) * rangeM) / kx(loc[1]), loc[1] + (Math.cos(a) * rangeM) / KY])
  }
  out.push(loc)
  return out
}

/** Offset a point by metres east/north. */
export function offsetM(p: LngLat, eastM: number, northM: number): LngLat {
  return [p[0] + eastM / kx(p[1]), p[1] + northM / KY]
}
