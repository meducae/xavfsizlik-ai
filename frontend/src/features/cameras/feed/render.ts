/**
 * Canvas renderer for the synthetic CCTV scene. Pure drawing, no React.
 */
import {
  GRID_X,
  GRID_Z,
  Z_FAR,
  Z_NEAR,
  cellArea,
  cellOf,
  halfWidth,
  project,
  type Agent,
  type Crowd,
  type Projector,
  type SceneStyle,
} from './scene'

export type Light = 'day' | 'dusk' | 'night'

export interface Layers {
  boxes: boolean
  heat: boolean
  flow: boolean
}

export interface DrawOpts {
  light: Light
  anonymize: boolean
  analysis: boolean
  layers: Layers
  degraded: boolean
  showIds: boolean
  accent: string
  dpr: number
}

const PAL = {
  night: {
    skyTop: '#0a0e13',
    skyBottom: '#1a212b',
    facade: ['#121820', '#151c25', '#10151c'],
    window: 'rgba(243, 196, 120, 0.16)',
    groundFar: '#141a21',
    groundNear: '#1d242d',
    paving: 'rgba(255,255,255,0.035)',
    kerb: 'rgba(255,255,255,0.06)',
    lamp: 'rgba(255, 214, 150, 0.11)',
    lampPost: '#2a313b',
    cloth: ['#3a4351', '#56483f', '#2e3935', '#626670', '#463c51', '#6e604f'],
    skin: '#9c8576',
    shadow: 'rgba(0,0,0,0.38)',
    vignette: 'rgba(0,0,0,0.55)',
  },
  dusk: {
    skyTop: '#232a37',
    skyBottom: '#4a4c57',
    facade: ['#2a3039', '#2f353e', '#262b33'],
    window: 'rgba(243, 196, 120, 0.12)',
    groundFar: '#3a3d42',
    groundNear: '#30343a',
    paving: 'rgba(255,255,255,0.04)',
    kerb: 'rgba(255,255,255,0.07)',
    lamp: 'rgba(255, 214, 150, 0.07)',
    lampPost: '#3b4049',
    cloth: ['#4a5260', '#6a584c', '#3b4843', '#787c84', '#574b63', '#82725f'],
    skin: '#ad9483',
    shadow: 'rgba(0,0,0,0.32)',
    vignette: 'rgba(0,0,0,0.42)',
  },
  day: {
    skyTop: '#8f979c',
    skyBottom: '#b3b7b6',
    facade: ['#6f767b', '#7b8186', '#667075'],
    window: 'rgba(30, 40, 50, 0.22)',
    groundFar: '#8b8d8a',
    groundNear: '#777a77',
    paving: 'rgba(0,0,0,0.06)',
    kerb: 'rgba(0,0,0,0.1)',
    lamp: 'rgba(0,0,0,0)',
    lampPost: '#4b5156',
    cloth: ['#3d4652', '#6b5446', '#34433d', '#5d6168', '#4e4359', '#86735c'],
    skin: '#b39887',
    shadow: 'rgba(0,0,0,0.22)',
    vignette: 'rgba(0,0,0,0.3)',
  },
} as const

/** Static background: sky, facades, ground, paving, lamps. Cached per size + light. */
export function renderBackground(p: Projector, style: SceneStyle, light: Light, dpr: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(p.w * dpr))
  c.height = Math.max(1, Math.round(p.h * dpr))
  const g = c.getContext('2d')!
  g.scale(dpr, dpr)
  const pal = PAL[light]
  // sky
  const sky = g.createLinearGradient(0, 0, 0, p.yH)
  sky.addColorStop(0, pal.skyTop)
  sky.addColorStop(1, pal.skyBottom)
  g.fillStyle = sky
  g.fillRect(0, 0, p.w, p.yH + 1)
  // facades along the far edge of the plaza
  let x = -10
  let i = 0
  const r = (n: number) => {
    const s = Math.sin(style.seed * 0.0001 + n * 12.9898) * 43758.5453
    return s - Math.floor(s)
  }
  while (x < p.w + 10) {
    const bw = p.w * (0.08 + r(i) * 0.14)
    const bh = p.yH * (0.45 + r(i + 7) * 0.75)
    g.fillStyle = pal.facade[i % 3]
    g.fillRect(x, p.yH - bh, bw + 1, bh + 2)
    // windows
    g.fillStyle = pal.window
    const cols = Math.max(2, Math.floor(bw / 9))
    const rows = Math.max(2, Math.floor(bh / 9))
    for (let cx = 0; cx < cols; cx++)
      for (let cy = 0; cy < rows; cy++) {
        if (r(i * 100 + cx * 7 + cy) > (light === 'day' ? 0.35 : 0.55)) {
          g.fillRect(x + 3 + (cx * (bw - 6)) / cols, p.yH - bh + 3 + (cy * (bh - 6)) / rows, Math.max(1.5, bw / cols - 4), Math.max(1.5, bh / rows - 5))
        }
      }
    x += bw
    i++
  }
  // ground
  const ground = g.createLinearGradient(0, p.yH, 0, p.h)
  ground.addColorStop(0, pal.groundFar)
  ground.addColorStop(1, pal.groundNear)
  g.fillStyle = ground
  g.fillRect(0, p.yH, p.w, p.h - p.yH)
  // paving: lines of constant depth + converging lines
  g.strokeStyle = pal.paving
  g.lineWidth = 1
  for (let z = Z_NEAR; z <= Z_FAR; z += z < 24 ? 2.5 : z < 44 ? 5 : 10) {
    const a = project(p, -halfWidth(z) * 1.3, z)
    g.beginPath()
    g.moveTo(0, a.sy)
    g.lineTo(p.w, a.sy)
    g.stroke()
  }
  for (let xm = -90; xm <= 90; xm += 4) {
    const a = project(p, xm, Z_NEAR * 0.6)
    const b = project(p, xm, Z_FAR * 2)
    g.beginPath()
    g.moveTo(a.sx, a.sy)
    g.lineTo(b.sx, b.sy)
    g.stroke()
  }
  // kerb near the facades
  g.strokeStyle = pal.kerb
  g.lineWidth = 1.5
  const k = project(p, 0, Z_FAR)
  g.beginPath()
  g.moveTo(0, k.sy)
  g.lineTo(p.w, k.sy)
  g.stroke()
  // lamp pools + posts
  for (const l of style.lamps) {
    const q = project(p, l.x, l.z)
    if (light !== 'day') {
      const rad = q.s * 7
      const pool = g.createRadialGradient(q.sx, q.sy, 0, q.sx, q.sy, rad)
      pool.addColorStop(0, pal.lamp)
      pool.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = pool
      g.save()
      g.translate(q.sx, q.sy)
      g.scale(1, 0.35)
      g.beginPath()
      g.arc(0, 0, rad, 0, Math.PI * 2)
      g.restore()
      g.fill()
    }
    g.strokeStyle = pal.lampPost
    g.lineWidth = Math.max(1, q.s * 0.14)
    g.beginPath()
    g.moveTo(q.sx, q.sy)
    g.lineTo(q.sx, q.sy - q.s * 4.2)
    g.stroke()
    g.fillStyle = light === 'day' ? pal.lampPost : 'rgba(255, 222, 170, 0.75)'
    g.beginPath()
    g.arc(q.sx, q.sy - q.s * 4.2, Math.max(1.2, q.s * 0.22), 0, Math.PI * 2)
    g.fill()
  }
  // planters (rounded concrete)
  for (const pl of style.planters) {
    const q = project(p, pl.x, pl.z)
    g.fillStyle = light === 'day' ? 'rgba(70,75,72,0.55)' : 'rgba(40,48,46,0.9)'
    g.beginPath()
    g.ellipse(q.sx, q.sy, q.s * pl.r, q.s * pl.r * 0.32, 0, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = light === 'day' ? 'rgba(80,98,82,0.7)' : 'rgba(42,62,52,0.9)'
    g.beginPath()
    g.ellipse(q.sx, q.sy - q.s * 0.5, q.s * pl.r * 0.85, q.s * pl.r * 0.42, 0, 0, Math.PI * 2)
    g.fill()
  }
  // soft vignette
  const v = g.createRadialGradient(p.w / 2, p.h * 0.55, Math.min(p.w, p.h) * 0.3, p.w / 2, p.h * 0.55, Math.max(p.w, p.h) * 0.8)
  v.addColorStop(0, 'rgba(0,0,0,0)')
  v.addColorStop(1, pal.vignette)
  g.fillStyle = v
  g.fillRect(0, 0, p.w, p.h)
  return c
}

export interface Scratch {
  head?: HTMLCanvasElement
  heat?: HTMLCanvasElement
}

/** Draw one frame. Returns the number of person boxes drawn. */
export function drawFrame(ctx: CanvasRenderingContext2D, p: Projector, bg: HTMLCanvasElement, crowd: Crowd, o: DrawOpts, scratch: Scratch) {
  const { dpr } = o
  const pal = PAL[o.light]
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.drawImage(bg, 0, 0)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

  const agents = crowd.agents.filter((a) => a.alpha > 0.01).sort((a, b) => b.z - a.z)

  // heads go to a separate layer so they can be blurred (face anonymisation)
  const headLayer = (scratch.head ??= document.createElement('canvas'))
  if (headLayer.width !== ctx.canvas.width || headLayer.height !== ctx.canvas.height) {
    headLayer.width = ctx.canvas.width
    headLayer.height = ctx.canvas.height
  }
  const hg = headLayer.getContext('2d')!
  hg.setTransform(1, 0, 0, 1, 0, 0)
  hg.clearRect(0, 0, headLayer.width, headLayer.height)
  hg.setTransform(dpr, 0, 0, dpr, 0, 0)

  for (const a of agents) drawPerson(ctx, hg, p, a, pal)

  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  if (o.anonymize) ctx.filter = `blur(${Math.round(2.5 * dpr)}px)`
  ctx.drawImage(headLayer, 0, 0)
  ctx.restore()

  if (o.degraded) drawGrain(ctx, p)

  if (!o.analysis) return 0
  if (o.layers.heat) drawHeat(ctx, p, agents, o, scratch)
  if (o.layers.flow) drawFlow(ctx, p, agents)
  return o.layers.boxes ? drawBoxes(ctx, p, agents, o) : 0
}

function drawPerson(ctx: CanvasRenderingContext2D, hg: CanvasRenderingContext2D, p: Projector, a: Agent, pal: (typeof PAL)[Light]) {
  const q = project(p, a.x, a.z)
  const H = 1.72 * a.tall * q.s
  if (q.sy < p.yH || H < 1.4) return
  ctx.globalAlpha = a.alpha
  // contact shadow
  ctx.fillStyle = pal.shadow
  ctx.beginPath()
  ctx.ellipse(q.sx, q.sy, H * 0.17, H * 0.05, 0, 0, Math.PI * 2)
  ctx.fill()
  const cloth = pal.cloth[a.hue]
  const bodyW = H * 0.24
  if (H < 9) {
    ctx.fillStyle = cloth
    roundRect(ctx, q.sx - bodyW / 2, q.sy - H * 0.86, bodyW, H * 0.86, bodyW / 2)
    ctx.fill()
  } else {
    // legs (swing with walking phase)
    const swing = Math.sin(a.phase) * H * 0.07
    ctx.strokeStyle = cloth
    ctx.lineCap = 'round'
    ctx.lineWidth = Math.max(1, H * 0.075)
    ctx.beginPath()
    ctx.moveTo(q.sx - bodyW * 0.2, q.sy - H * 0.45)
    ctx.lineTo(q.sx - bodyW * 0.2 + swing, q.sy - H * 0.02)
    ctx.moveTo(q.sx + bodyW * 0.2, q.sy - H * 0.45)
    ctx.lineTo(q.sx + bodyW * 0.2 - swing, q.sy - H * 0.02)
    ctx.stroke()
    // torso (rounded capsule)
    ctx.fillStyle = cloth
    roundRect(ctx, q.sx - bodyW / 2, q.sy - H * 0.82, bodyW, H * 0.42, bodyW * 0.42)
    ctx.fill()
    // subtle top light on shoulders
    ctx.fillStyle = 'rgba(255,255,255,0.06)'
    roundRect(ctx, q.sx - bodyW / 2, q.sy - H * 0.82, bodyW, H * 0.1, bodyW * 0.4)
    ctx.fill()
  }
  ctx.globalAlpha = 1
  // head → separate layer
  hg.globalAlpha = a.alpha
  hg.fillStyle = pal.skin
  hg.beginPath()
  hg.arc(q.sx, q.sy - H * 0.9, Math.max(0.8, H * 0.075), 0, Math.PI * 2)
  hg.fill()
  hg.globalAlpha = 1
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2))
}

function drawGrain(ctx: CanvasRenderingContext2D, p: Projector) {
  ctx.fillStyle = 'rgba(255,255,255,0.05)'
  for (let i = 0; i < (p.w * p.h) / 900; i++) ctx.fillRect(Math.random() * p.w, Math.random() * p.h, 1, 1)
  ctx.fillStyle = 'rgba(0,0,0,0.08)'
  const y = (performance.now() / 18) % p.h
  ctx.fillRect(0, y, p.w, 2)
}

function drawBoxes(ctx: CanvasRenderingContext2D, p: Projector, agents: Agent[], o: DrawOpts) {
  // Restrained: only reasonably sized, nearest figures get a box.
  // box budget scales with tile width so small tiles stay legible
  const near = agents.filter((a) => a.alpha > 0.6).slice(-Math.max(10, Math.min(48, Math.round(p.w / (o.dpr * 18)))))
  let n = 0
  ctx.lineWidth = 1
  ctx.strokeStyle = o.accent
  ctx.font = `500 9px 'IBM Plex Mono', monospace`
  for (const a of near) {
    const q = project(p, a.x, a.z)
    const H = 1.72 * a.tall * q.s
    if (H < 16) continue
    const w = H * 0.36
    ctx.globalAlpha = 0.5 * a.alpha
    ctx.beginPath()
    ctx.roundRect(Math.round(q.sx - w / 2) + 0.5, Math.round(q.sy - H * 1.0) + 0.5, Math.round(w), Math.round(H * 1.02), 2)
    ctx.stroke()
    if (o.showIds && H > 34 && n % 3 === 0) {
      ctx.globalAlpha = 0.7 * a.alpha
      ctx.fillStyle = o.accent
      ctx.fillText(`#${a.id}`, Math.round(q.sx - w / 2) + 1, Math.round(q.sy - H * 1.0) - 3)
    }
    n++
  }
  ctx.globalAlpha = 1
  return n
}

function drawHeat(ctx: CanvasRenderingContext2D, p: Projector, agents: Agent[], o: DrawOpts, scratch: Scratch) {
  const counts = Array.from({ length: GRID_Z }, () => new Array(GRID_X).fill(0) as number[])
  for (const a of agents) {
    const c = cellOf(a)
    counts[c.zi][c.xi] += 1
  }
  let maxD = 0.0001
  const dens = counts.map((row, zi) => row.map((n) => n / cellArea(zi)))
  for (const row of dens) for (const d of row) maxD = Math.max(maxD, d)
  const scale = 1 / 6
  const heatLayer = (scratch.heat ??= document.createElement('canvas'))
  const hw = Math.max(1, Math.round(p.w * scale))
  const hh = Math.max(1, Math.round(p.h * scale))
  if (heatLayer.width !== hw || heatLayer.height !== hh) {
    heatLayer.width = hw
    heatLayer.height = hh
  }
  const g = heatLayer.getContext('2d')!
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.clearRect(0, 0, hw, hh)
  g.setTransform(scale, 0, 0, scale, 0, 0)
  for (let zi = 0; zi < GRID_Z; zi++) {
    const z0 = Z_NEAR + ((Z_FAR - Z_NEAR) * zi) / GRID_Z
    const z1 = Z_NEAR + ((Z_FAR - Z_NEAR) * (zi + 1)) / GRID_Z
    for (let xi = 0; xi < GRID_X; xi++) {
      const v = dens[zi][xi] / maxD
      if (v < 0.08) continue
      const corners = [
        [z0, xi],
        [z0, xi + 1],
        [z1, xi + 1],
        [z1, xi],
      ].map(([z, xx]) => project(p, -halfWidth(z) + (2 * halfWidth(z) * xx) / GRID_X, z))
      g.fillStyle = heatColor(v)
      g.beginPath()
      g.moveTo(corners[0].sx, corners[0].sy)
      for (const c of corners.slice(1)) g.lineTo(c.sx, c.sy)
      g.closePath()
      g.fill()
    }
  }
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.globalAlpha = 0.5
  ctx.globalCompositeOperation = 'screen'
  ctx.filter = `blur(${Math.round(6 * o.dpr)}px)`
  ctx.drawImage(heatLayer, 0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.restore()
}

/** accent → warning → critical, low alpha. */
function heatColor(v: number) {
  const stops = [
    [101, 223, 190],
    [243, 184, 96],
    [255, 102, 109],
  ]
  const t = Math.min(1, Math.max(0, v)) * 2
  const i = Math.min(1, Math.floor(t))
  const f = t - i
  const a = stops[i]
  const b = stops[i + 1]
  const c = a.map((x, k) => Math.round(x + (b[k] - x) * f))
  return `rgba(${c[0]},${c[1]},${c[2]},${0.25 + 0.6 * v})`
}

function drawFlow(ctx: CanvasRenderingContext2D, p: Projector, agents: Agent[]) {
  const acc = Array.from({ length: GRID_Z }, () => Array.from({ length: GRID_X }, () => ({ vx: 0, vz: 0, n: 0, x: 0, z: 0 })))
  for (const a of agents) {
    const c = cellOf(a)
    const cell = acc[c.zi][c.xi]
    cell.vx += a.vx
    cell.vz += a.vz
    cell.x += a.x
    cell.z += a.z
    cell.n++
  }
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const row of acc)
    for (const c of row) {
      if (c.n < 5) continue
      const x = c.x / c.n
      const z = c.z / c.n
      const vx = c.vx / c.n
      const vz = c.vz / c.n
      const sp = Math.hypot(vx, vz)
      if (sp < 0.12) continue
      const a = project(p, x, z)
      const k = 3.2 / Math.max(sp, 0.4)
      const b = project(p, x + vx * k, z + vz * k)
      const len = Math.hypot(b.sx - a.sx, b.sy - a.sy)
      if (len < 6) continue
      const ang = Math.atan2(b.sy - a.sy, b.sx - a.sx)
      ctx.strokeStyle = 'rgba(243,246,250,0.6)'
      ctx.lineWidth = 1.4
      ctx.beginPath()
      ctx.moveTo(a.sx, a.sy)
      ctx.lineTo(b.sx, b.sy)
      const hl = Math.min(7, len * 0.4)
      ctx.moveTo(b.sx - hl * Math.cos(ang - 0.5), b.sy - hl * Math.sin(ang - 0.5))
      ctx.lineTo(b.sx, b.sy)
      ctx.lineTo(b.sx - hl * Math.cos(ang + 0.5), b.sy - hl * Math.sin(ang + 0.5))
      ctx.stroke()
    }
}

