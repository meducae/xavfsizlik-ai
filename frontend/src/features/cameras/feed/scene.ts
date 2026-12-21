/**
 * Synthetic CCTV scene for a simulated camera.
 *
 * World: a ground plane in metres seen by a pinhole camera mounted h metres
 * up. Pedestrian agents live in world coordinates (x lateral, z depth) and are
 * projected to the image every frame. Their number follows the zone's
 * simulated occupancy × this camera's coverage share; their direction and
 * speed follow the zone's simulated heading and walking speed.
 * Nothing here is real video: it is a visualisation of simulator output.
 */
import { mulberry32 } from '@/data/scenarios'

export const Z_NEAR = 13
export const Z_FAR = 78
export const HFOV_DEG = 58
export const CAM_HEIGHT = 7.5
/** Max figures drawn per feed; counts above this are still reported exactly. */
export const MAX_DRAWN = 420

export interface Agent {
  id: number // anonymous, temporary, per-feed only
  x: number
  z: number
  vx: number
  vz: number
  phase: number
  hue: number // clothing tone index
  tall: number // height multiplier
  alpha: number // fade in/out
  leaving: boolean
}

export interface SceneStyle {
  seed: number
  facade: number // 0..1 hue shift for buildings
  lamps: { x: number; z: number }[]
  planters: { x: number; z: number; r: number }[]
}

export interface Projector {
  w: number
  h: number
  f: number
  yH: number // horizon y in px
  camH: number
}

export function makeProjector(w: number, h: number): Projector {
  const f = w / 2 / Math.tan(((HFOV_DEG / 2) * Math.PI) / 180)
  const yH = h * 0.2
  // camera height chosen so the near plane lands at the bottom edge
  const camH = ((h - yH) * Z_NEAR) / f
  return { w, h, f, yH, camH }
}

export const project = (p: Projector, x: number, z: number) => ({
  sx: p.w / 2 + (p.f * x) / z,
  sy: p.yH + (p.f * p.camH) / z,
  s: p.f / z, // px per metre at that depth
})

/** Inverse projection from normalised image coords (0..1) to ground (x, z). */
export function unproject(p: Projector, u: number, v: number) {
  const sy = v * p.h
  const z = (p.f * p.camH) / Math.max(sy - p.yH, 0.5)
  const x = ((u * p.w - p.w / 2) * z) / p.f
  return { x, z }
}

/** Half width of the visible ground at depth z. */
export const halfWidth = (z: number) => z * Math.tan(((HFOV_DEG / 2) * Math.PI) / 180) * 1.04

export function inside(a: { x: number; z: number }) {
  return a.z >= Z_NEAR && a.z <= Z_FAR && Math.abs(a.x) <= halfWidth(a.z)
}

export function hashSeed(id: string) {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export function makeStyle(cameraId: string): SceneStyle {
  const r = mulberry32(hashSeed(cameraId))
  const lamps = Array.from({ length: 5 }, (_, i) => {
    const z = 16 + i * 12 + r() * 4
    return { x: (i % 2 ? 1 : -1) * halfWidth(z) * (0.55 + r() * 0.3), z }
  })
  const planters = Array.from({ length: 2 }, () => {
    const z = 22 + r() * 30
    return { x: (r() - 0.5) * halfWidth(z) * 1.4, z, r: 1.2 + r() * 0.8 }
  })
  return { seed: hashSeed(cameraId), facade: r(), lamps, planters }
}

export class Crowd {
  agents: Agent[] = []
  private rnd: () => number
  private nextId = 1
  constructor(seed: number) {
    this.rnd = mulberry32(seed)
  }

  private velocity(dirRad: number, speed: number) {
    const r = this.rnd
    // 72 % follow the dominant flow, the rest walk against or across it
    const roll = r()
    const base = roll < 0.72 ? dirRad : roll < 0.9 ? dirRad + Math.PI : dirRad + (r() < 0.5 ? 1 : -1) * Math.PI * 0.5
    const a = base + (r() - 0.5) * 0.7
    const s = Math.max(0.15, speed * (0.75 + r() * 0.5))
    return { vx: Math.sin(a) * s, vz: Math.cos(a) * s }
  }

  private spawn(dirRad: number, speed: number, atEdge: boolean): Agent {
    const r = this.rnd
    const v = this.velocity(dirRad, speed)
    const z = Z_NEAR + (Z_FAR - Z_NEAR) * Math.pow(r(), 0.8)
    let a = { x: (r() * 2 - 1) * halfWidth(z), z }
    if (atEdge) {
      // walk backwards until outside, then step just inside the frustum
      const len = Math.hypot(v.vx, v.vz) || 1
      const bx = v.vx / len
      const bz = v.vz / len
      let guard = 0
      while (inside(a) && guard++ < 200) a = { x: a.x - bx, z: a.z - bz }
      a = { x: a.x + bx * 0.6, z: a.z + bz * 0.6 }
      if (!inside(a)) a = { x: (r() * 2 - 1) * halfWidth(z), z }
    }
    return {
      id: this.nextId++,
      ...a,
      ...v,
      phase: r() * Math.PI * 2,
      hue: Math.floor(r() * 6),
      tall: 0.9 + r() * 0.2,
      alpha: atEdge ? 0 : 1,
      leaving: false,
    }
  }

  /**
   * @param target   number of people that should be in view
   * @param dirRad   dominant movement direction relative to the camera axis
   *                 (0 = away from camera, +π/2 = to the right)
   * @param speed    m/s
   */
  update(dt: number, target: number, dirRad: number, speed: number) {
    const want = Math.min(MAX_DRAWN, Math.max(0, Math.round(target)))
    const alive = this.agents.filter((a) => !a.leaving)
    if (this.agents.length === 0 && want > 0) {
      for (let i = 0; i < want; i++) this.agents.push(this.spawn(dirRad, speed, false))
    } else if (alive.length < want) {
      const add = Math.min(want - alive.length, Math.max(1, Math.ceil(want * 0.04)))
      for (let i = 0; i < add; i++) this.agents.push(this.spawn(dirRad, speed, true))
    } else if (alive.length > want) {
      let remove = Math.min(alive.length - want, Math.max(1, Math.ceil(alive.length * 0.04)))
      for (const a of alive) {
        if (remove <= 0) break
        a.leaving = true
        remove--
      }
    }
    const crowding = Math.min(1, this.agents.length / 380)
    for (const a of this.agents) {
      // occasional re-alignment toward the current dominant flow
      if (this.rnd() < dt * 0.08) {
        const v = this.velocity(dirRad, speed)
        a.vx = v.vx
        a.vz = v.vz
      }
      const slow = 1 - crowding * 0.35
      a.x += a.vx * dt * slow
      a.z += a.vz * dt * slow
      a.phase += dt * (2.2 + Math.hypot(a.vx, a.vz) * 2.4)
      a.alpha = a.leaving ? Math.max(0, a.alpha - dt * 1.6) : Math.min(1, a.alpha + dt * 1.8)
      if (!inside(a)) {
        if (a.leaving) {
          a.alpha = 0
        } else {
          // recycle at the opposite edge: same person count, continuous flow
          const n = this.spawn(dirRad, speed, true)
          Object.assign(a, { ...n, id: a.id, alpha: 0.2 })
        }
      }
    }
    this.agents = this.agents.filter((a) => !(a.leaving && a.alpha <= 0))
  }
}

/** Ground-plane density grid (counts per cell) for heat and flow overlays. */
export const GRID_X = 8
export const GRID_Z = 7

export function cellOf(a: { x: number; z: number }) {
  const zi = Math.min(GRID_Z - 1, Math.max(0, Math.floor(((a.z - Z_NEAR) / (Z_FAR - Z_NEAR)) * GRID_Z)))
  const hw = halfWidth(a.z)
  const xi = Math.min(GRID_X - 1, Math.max(0, Math.floor(((a.x + hw) / (2 * hw)) * GRID_X)))
  return { xi, zi }
}

/** Ground area (m²) of a grid cell, for calibrated density. */
export function cellArea(zi: number) {
  const z0 = Z_NEAR + ((Z_FAR - Z_NEAR) * zi) / GRID_Z
  const z1 = Z_NEAR + ((Z_FAR - Z_NEAR) * (zi + 1)) / GRID_Z
  const w = (halfWidth(z0) + halfWidth(z1)) / GRID_X
  return w * (z1 - z0)
}
