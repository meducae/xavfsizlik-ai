/**
 * Floor plan texture: soft ambient occlusion along walls (from the wall
 * distance field), metric grid, zone tints with dashed outlines and labels,
 * exit and entrance markings. Drawn once per configuration / theme / locale.
 */
import { CanvasTexture, SRGBColorSpace, LinearMipmapLinearFilter, LinearFilter } from 'three'
import type { Grid } from '@/sim/grid'
import type { TwinConfig, VenueDef } from '@/sim/types'
import type { ScenePalette } from './palette'

const PX = 20 // pixels per metre

export function drawFloor(venue: VenueDef, grid: Grid, config: TwinConfig, p: ScenePalette, label: (key: string) => string) {
  const W = venue.widthM * PX
  const H = venue.heightM * PX
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = H
  const g = cv.getContext('2d')!
  g.fillStyle = p.floor
  g.fillRect(0, 0, W, H)

  // zone tints
  const tint = p.dark ? 'rgba(114,173,255,0.035)' : 'rgba(47,111,208,0.035)'
  for (const z of venue.zones) {
    const [x0, y0, x1, y1] = z.rect.map((m) => m * PX)
    g.fillStyle = tint
    g.fillRect(x0, y0, x1 - x0, y1 - y0)
  }

  // metric grid
  g.lineWidth = 1
  for (let m = 0; m <= venue.widthM; m++) {
    g.strokeStyle = m % 5 === 0 ? (p.dark ? 'rgba(255,255,255,0.05)' : 'rgba(20,24,30,0.07)') : p.dark ? 'rgba(255,255,255,0.022)' : 'rgba(20,24,30,0.03)'
    g.beginPath()
    g.moveTo(m * PX + 0.5, 0)
    g.lineTo(m * PX + 0.5, H)
    g.stroke()
  }
  for (let m = 0; m <= venue.heightM; m++) {
    g.strokeStyle = m % 5 === 0 ? (p.dark ? 'rgba(255,255,255,0.05)' : 'rgba(20,24,30,0.07)') : p.dark ? 'rgba(255,255,255,0.022)' : 'rgba(20,24,30,0.03)'
    g.beginPath()
    g.moveTo(0, m * PX + 0.5)
    g.lineTo(W, m * PX + 0.5)
    g.stroke()
  }

  // ambient occlusion along walls
  const c = grid.cell * PX
  const aoColor = p.dark ? '0,0,0' : '60,55,45'
  const aoMax = p.dark ? 0.55 : 0.16
  for (let j = 0; j < grid.rows; j++) {
    for (let i = 0; i < grid.cols; i++) {
      const k = j * grid.cols + i
      if (grid.solid[k]) continue
      const d = grid.wallDist[k]
      if (d >= 1.4) continue
      const a = Math.pow(1 - d / 1.4, 2.2) * aoMax
      g.fillStyle = `rgba(${aoColor},${a.toFixed(3)})`
      g.fillRect(i * c, j * c, c, c)
    }
  }

  // zone outlines + labels
  g.setLineDash([10, 8])
  g.lineWidth = 2
  g.strokeStyle = p.dark ? 'rgba(160,172,186,0.22)' : 'rgba(79,89,101,0.28)'
  for (const z of venue.zones) {
    const [x0, y0, x1, y1] = z.rect.map((m) => m * PX)
    g.strokeRect(x0 + 6, y0 + 6, x1 - x0 - 12, y1 - y0 - 12)
  }
  g.setLineDash([])
  g.textBaseline = 'top'
  for (const z of venue.zones) {
    const [x0, y0] = z.rect.map((m) => m * PX)
    g.font = `600 ${z.id === 'Z-WC' || z.id === 'Z-EC' ? 15 : 19}px "Onest Variable", Onest, sans-serif`
    g.fillStyle = p.text3
    const name = label(z.id).toLocaleUpperCase()
    if (z.id === 'Z-WC' || z.id === 'Z-EC') {
      g.save()
      g.translate(x0 + 18, y0 + 160)
      g.rotate(Math.PI / 2)
      g.fillText(name, 0, -22)
      g.restore()
    } else g.fillText(name, x0 + 18, y0 + 16)
    g.font = `500 14px "IBM Plex Mono", monospace`
    g.fillStyle = p.dark ? 'rgba(116,131,148,0.75)' : 'rgba(123,133,145,0.9)'
    if (z.id !== 'Z-WC' && z.id !== 'Z-EC') g.fillText(`${z.id} · ${config.zoneCapacity[z.id]}`, x0 + 18, y0 + 40)
  }

  // exits: chevrons on the floor leading out
  for (const e of venue.exits) {
    const open = config.exits[e.id]
    const [x0, y0, x1, y1] = e.portal.map((m) => m * PX)
    const cx = (x0 + x1) / 2
    const cy = (y0 + y1) / 2
    const [ox, oy] = e.outward
    const col = open ? p.accent : p.critical
    g.save()
    g.translate(cx, cy)
    g.rotate(Math.atan2(oy, ox) + Math.PI / 2)
    const w = e.widthM * PX
    // landing pad
    g.fillStyle = open ? (p.dark ? 'rgba(101,223,190,0.10)' : 'rgba(19,138,108,0.10)') : p.dark ? 'rgba(255,102,109,0.08)' : 'rgba(210,60,69,0.08)'
    roundRect(g, -w / 2, 6, w, 2.6 * PX, 10)
    g.fill()
    if (open) {
      g.strokeStyle = col
      g.globalAlpha = 0.65
      g.lineWidth = 3
      g.lineCap = 'round'
      g.lineJoin = 'round'
      for (let k = 0; k < 3; k++) {
        const yy = 18 + k * 13
        g.beginPath()
        g.moveTo(-10, yy + 8)
        g.lineTo(0, yy)
        g.lineTo(10, yy + 8)
        g.stroke()
      }
    } else {
      g.strokeStyle = col
      g.globalAlpha = 0.5
      g.lineWidth = 2
      for (let k = -w / 2; k < w / 2; k += 10) {
        g.beginPath()
        g.moveTo(k, 8)
        g.lineTo(k + 14, 8 + 2.6 * PX - 4)
        g.stroke()
      }
    }
    g.restore()
    // label
    g.globalAlpha = 1
    g.font = '600 15px "Onest Variable", Onest, sans-serif'
    g.fillStyle = open ? col : p.text3
    const text = `${e.id} · ${label(e.id)}`
    if (e.outward[1] < 0) {
      g.textAlign = 'center'
      g.fillText(text, cx, y1 + 2.9 * PX)
    } else {
      g.textAlign = 'right'
      g.fillText(text, x0 - 3.2 * PX, cy - 8)
    }
    g.textAlign = 'left'
  }

  // entrances: arrows pointing inward
  for (const e of venue.entrances) {
    const [x0, , x1] = e.portal.map((m) => m * PX)
    const cx = (x0 + x1) / 2
    const y = H - 2.2 * PX
    g.strokeStyle = p.info
    g.globalAlpha = 0.6
    g.lineWidth = 3
    g.lineCap = 'round'
    g.lineJoin = 'round'
    for (let k = 0; k < 2; k++) {
      const yy = y - k * 13
      g.beginPath()
      g.moveTo(cx - 10, yy)
      g.lineTo(cx, yy - 8)
      g.lineTo(cx + 10, yy)
      g.stroke()
    }
    g.globalAlpha = 1
    g.font = '600 15px "Onest Variable", Onest, sans-serif'
    g.fillStyle = p.info
    g.textAlign = 'center'
    g.fillText(label(e.id), cx, y - 2.4 * PX)
    g.textAlign = 'left'
  }

  const tex = new CanvasTexture(cv)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 8
  tex.minFilter = LinearMipmapLinearFilter
  tex.magFilter = LinearFilter
  return tex
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath()
  g.moveTo(x + r, y)
  g.arcTo(x + w, y, x + w, y + h, r)
  g.arcTo(x + w, y + h, x, y + h, r)
  g.arcTo(x, y + h, x, y, r)
  g.arcTo(x, y, x + w, y, r)
  g.closePath()
}
