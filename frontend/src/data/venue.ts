/**
 * Demonstration venue: Amir Temur xiyoboni area, Tashkent.
 * Geometry is approximate and generated from centres/paths so it can be tuned
 * against the rendered basemap. Cameras are SIMULATED sources.
 */
import type { Calibration, Camera, LngLat, Venue, Zone, ZoneLink } from './types'

const M_PER_DEG_LAT = 111_320
const mPerDegLng = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180)

export function circle(center: LngLat, radiusM: number, steps = 40, squash = 1): LngLat[] {
  const [lng, lat] = center
  const out: LngLat[] = []
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2
    out.push([lng + (Math.cos(a) * radiusM) / mPerDegLng(lat), lat + (Math.sin(a) * radiusM * squash) / M_PER_DEG_LAT])
  }
  return out
}

/** Buffer a polyline into a band polygon of `widthM` metres. */
export function band(path: LngLat[], widthM: number): LngLat[] {
  const lat0 = path[0][1]
  const kx = mPerDegLng(lat0)
  const ky = M_PER_DEG_LAT
  const left: LngLat[] = []
  const right: LngLat[] = []
  for (let i = 0; i < path.length; i++) {
    const p = path[i]
    const a = path[Math.max(0, i - 1)]
    const b = path[Math.min(path.length - 1, i + 1)]
    const dx = (b[0] - a[0]) * kx
    const dy = (b[1] - a[1]) * ky
    const len = Math.hypot(dx, dy) || 1
    const nx = (-dy / len) * (widthM / 2)
    const ny = (dx / len) * (widthM / 2)
    left.push([p[0] + nx / kx, p[1] + ny / ky])
    right.push([p[0] - nx / kx, p[1] - ny / ky])
  }
  return [...left, ...right.reverse()]
}

export function polygonAreaM2(poly: LngLat[]): number {
  const lat0 = poly[0][1]
  const kx = mPerDegLng(lat0)
  let s = 0
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i]
    const [x2, y2] = poly[(i + 1) % poly.length]
    s += x1 * kx * (y2 * M_PER_DEG_LAT) - x2 * kx * (y1 * M_PER_DEG_LAT)
  }
  return Math.abs(s) / 2
}

export function centroidOf(poly: LngLat[]): LngLat {
  let x = 0
  let y = 0
  for (const p of poly) {
    x += p[0]
    y += p[1]
  }
  return [x / poly.length, y / poly.length]
}

/** Bearing in degrees (0 = north, clockwise) from a to b. */
export function bearing(a: LngLat, b: LngLat): number {
  const dx = (b[0] - a[0]) * mPerDegLng(a[1])
  const dy = (b[1] - a[1]) * M_PER_DEG_LAT
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360
}

function calib(opts: { calibrated: boolean; capacity: number; name: string }): Calibration {
  return {
    zones: [
      {
        id: 'roi-1',
        name: opts.name,
        polygon: [
          [0.06, 0.42],
          [0.94, 0.42],
          [1.0, 0.98],
          [0.0, 0.98],
        ],
        capacity: opts.capacity,
      },
    ],
    lines: [{ id: 'line-1', name: 'Kirish chizig‘i', a: [0.12, 0.74], b: [0.88, 0.74], inSide: 'left' }],
    reference: opts.calibrated ? { a: [0.2, 0.9], b: [0.8, 0.9], meters: 14 } : null,
    status: opts.calibrated ? 'valid' : 'incomplete',
    issues: opts.calibrated ? [] : ['calib.noReference'],
    updatedAt: opts.calibrated ? Date.UTC(2026, 2, 18, 9, 30) : null,
  }
}

// --- Geometry (approximate; tune against the basemap) ----------------------
const MONUMENT: LngLat = [69.27966, 41.31115]
const P_SQUARE = circle(MONUMENT, 88, 48)
const P_STAGE = circle([69.27935, 41.31205], 42, 36, 0.8)
const P_METRO = circle([69.28175, 41.31205], 26, 28)
const P_CROSSING = band(
  [
    [69.28085, 41.31085],
    [69.28205, 41.31055],
    [69.28305, 41.31035],
  ],
  22,
)
const P_YR_EXIT = circle([69.28105, 41.30965], 24, 28)
const SAYILGOH_PATH: LngLat[] = [
  [69.27855, 41.31135],
  [69.27715, 41.31175],
  [69.27545, 41.31215],
  [69.2738, 41.31252],
]
const P_SAYILGOH = band(SAYILGOH_PATH, 26)

function zone(z: Omit<Zone, 'centroid' | 'areaM2'> & { areaM2?: number }): Zone {
  return { ...z, centroid: centroidOf(z.polygon), areaM2: Math.round(z.areaM2 ?? polygonAreaM2(z.polygon)) }
}

export const ZONES: Zone[] = [
  zone({
    id: 'Z-SAY',
    areaM2: 800, // usable walking area; capacity = 2 p/m²
    name: 'Sayilgoh ko‘chasi',
    kind: 'street',
    polygon: P_SAYILGOH,
    capacity: 1600,
    warnRatio: 0.72,
    criticalRatio: 0.9,
    cameraIds: ['CAM-01'],
  }),
  zone({
    id: 'Z-AMT',
    areaM2: 1300, // usable walking area; capacity = 2 p/m²
    name: 'Amir Temur xiyoboni',
    kind: 'plaza',
    polygon: P_SQUARE,
    capacity: 2600,
    warnRatio: 0.72,
    criticalRatio: 0.9,
    cameraIds: ['CAM-02', 'CAM-03'],
  }),
  zone({
    id: 'Z-STG',
    areaM2: 750, // usable walking area; capacity = 2 p/m²
    name: 'Sahna oldi maydoni',
    kind: 'plaza',
    polygon: P_STAGE,
    capacity: 1500,
    warnRatio: 0.78,
    criticalRatio: 0.92,
    cameraIds: ['CAM-05'],
  }),
  zone({
    id: 'Z-MET',
    areaM2: 160, // usable walking area; capacity = 2 p/m²
    name: 'Amir Temur xiyoboni metro kirishi',
    kind: 'transit',
    polygon: P_METRO,
    capacity: 320,
    warnRatio: 0.7,
    criticalRatio: 0.88,
    cameraIds: ['CAM-04'],
  }),
  zone({
    id: 'Z-CRS',
    areaM2: 190, // usable walking area; capacity = 2 p/m²
    name: 'Amir Temur ko‘chasi o‘tish joyi',
    kind: 'corridor',
    polygon: P_CROSSING,
    capacity: 380,
    warnRatio: 0.72,
    criticalRatio: 0.9,
    cameraIds: ['CAM-06'],
  }),
  zone({
    id: 'Z-YRJ',
    areaM2: 150, // usable walking area; capacity = 2 p/m²
    name: 'Yunus Rajabiy bekati chiqishi',
    kind: 'transit',
    polygon: P_YR_EXIT,
    capacity: 300,
    warnRatio: 0.72,
    criticalRatio: 0.9,
    cameraIds: ['CAM-07'],
  }),
]

const C = Object.fromEntries(ZONES.map((z) => [z.id, z.centroid])) as Record<string, LngLat>
const OUT_WEST: LngLat = [69.2733, 41.3127]
const OUT_EAST: LngLat = [69.2838, 41.3102]
const OUT_METRO: LngLat = [69.28205, 41.31245]
const OUT_YRJ: LngLat = [69.28125, 41.3093]

function link(id: string, from: string, to: string, share: number, capacityPmin: number, path?: LngLat[]): ZoneLink {
  const a = from === 'outside' ? undefined : C[from]
  const b = to === 'outside' ? undefined : C[to]
  return { id, from, to, share, capacityPmin, open: true, path: path ?? ([a, b].filter(Boolean) as LngLat[]) }
}

export const LINKS: ZoneLink[] = [
  // arrivals
  link('L-W-SAY', 'outside', 'Z-SAY', 1, 400, [OUT_WEST, C['Z-SAY']]),
  link('L-E-CRS', 'outside', 'Z-CRS', 1, 260, [OUT_EAST, C['Z-CRS']]),
  link('L-YRJ-IN', 'outside', 'Z-YRJ', 1, 160, [OUT_YRJ, C['Z-YRJ']]),
  // street / crossing / station exit into the square
  link('L-SAY-AMT', 'Z-SAY', 'Z-AMT', 0.75, 360),
  link('L-SAY-W', 'Z-SAY', 'outside', 0.25, 400, [C['Z-SAY'], OUT_WEST]),
  link('L-CRS-AMT', 'Z-CRS', 'Z-AMT', 0.7, 220),
  link('L-CRS-E', 'Z-CRS', 'outside', 0.3, 260, [C['Z-CRS'], OUT_EAST]),
  link('L-YRJ-AMT', 'Z-YRJ', 'Z-AMT', 1, 160),
  // square distribution
  link('L-AMT-STG', 'Z-AMT', 'Z-STG', 0.35, 300),
  link('L-AMT-MET', 'Z-AMT', 'Z-MET', 0.25, 240),
  link('L-AMT-SAY', 'Z-AMT', 'Z-SAY', 0.2, 300),
  link('L-AMT-CRS', 'Z-AMT', 'Z-CRS', 0.12, 200),
  link('L-AMT-YRJ', 'Z-AMT', 'Z-YRJ', 0.08, 120),
  link('L-STG-AMT', 'Z-STG', 'Z-AMT', 1, 320),
  // departures
  link('L-MET-OUT', 'Z-MET', 'outside', 1, 130, [C['Z-MET'], OUT_METRO]),
  link('L-YRJ-OUT', 'Z-YRJ', 'outside', 0, 100, [C['Z-YRJ'], OUT_YRJ]),
]

export const CAMERAS: Camera[] = [
  {
    id: 'CAM-01',
    name: 'Sayilgoh — g‘arbiy kirish',
    zoneId: 'Z-SAY',
    location: [69.2768, 41.31192],
    bearingDeg: 105,
    fovDeg: 70,
    status: 'online',
    source: 'simulated',
    calibration: calib({ calibrated: true, capacity: 420, name: 'Piyodalar yo‘lagi' }),
  },
  {
    id: 'CAM-02',
    name: 'Xiyobon — shimoliy kuzatuv',
    zoneId: 'Z-AMT',
    location: [69.27955, 41.31185],
    bearingDeg: 180,
    fovDeg: 80,
    status: 'online',
    source: 'simulated',
    calibration: calib({ calibrated: true, capacity: 900, name: 'Shimoliy sektor' }),
  },
  {
    id: 'CAM-03',
    name: 'Xiyobon — janubiy kuzatuv',
    zoneId: 'Z-AMT',
    location: [69.2798, 41.3104],
    bearingDeg: 0,
    fovDeg: 80,
    status: 'online',
    source: 'simulated',
    calibration: calib({ calibrated: false, capacity: 900, name: 'Janubiy sektor' }),
  },
  {
    id: 'CAM-04',
    name: 'Metro kirish vestibyuli',
    zoneId: 'Z-MET',
    location: [69.28155, 41.3119],
    bearingDeg: 60,
    fovDeg: 65,
    status: 'online',
    source: 'simulated',
    calibration: calib({ calibrated: true, capacity: 320, name: 'Vestibyul' }),
  },
  {
    id: 'CAM-05',
    name: 'Sahna oldi — umumiy reja',
    zoneId: 'Z-STG',
    location: [69.2791, 41.3117],
    bearingDeg: 350,
    fovDeg: 75,
    status: 'online',
    source: 'simulated',
    calibration: calib({ calibrated: true, capacity: 600, name: 'Sahna oldi' }),
  },
  {
    id: 'CAM-06',
    name: 'O‘tish joyi — sharqiy',
    zoneId: 'Z-CRS',
    location: [69.2827, 41.3106],
    bearingDeg: 250,
    fovDeg: 70,
    status: 'degraded',
    source: 'simulated',
    calibration: calib({ calibrated: true, capacity: 380, name: 'O‘tish joyi' }),
  },
  {
    id: 'CAM-07',
    name: 'Yunus Rajabiy — chiqish',
    zoneId: 'Z-YRJ',
    location: [69.28085, 41.3099],
    bearingDeg: 20,
    fovDeg: 70,
    status: 'offline',
    source: 'simulated',
    calibration: calib({ calibrated: false, capacity: 300, name: 'Chiqish' }),
  },
]

export const VENUE: Venue = {
  id: 'tashkent-amir-temur',
  name: 'Amir Temur xiyoboni',
  city: 'Toshkent',
  center: [69.2797, 41.3114],
  zoom: 16.2,
  zones: ZONES,
  links: LINKS,
  cameras: CAMERAS,
}
