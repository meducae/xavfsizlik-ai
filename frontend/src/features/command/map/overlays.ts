/**
 * Operational overlays on MapLibre. Data comes from `networkAt(snapshot, h)`:
 * observed state (h = 0) is drawn solid, predictions dashed + translucent,
 * zones without data are hatched. Nothing here invents values.
 */
import type * as GeoJSON from 'geojson'
import type { GeoJSONSource, Map as MlMap } from 'maplibre-gl'
import type { networkAt } from '@/data/store'
import type { WorldSnapshot } from '@/data/engine'
import type { LngLat } from '@/data/types'
import { RISK_HEX } from '@/ui/risk'
import type { Selection } from '../state'
import { along, closeRing, fovWedge, offsetM, pathLength, samplePolygon, scalePolygon } from './geo'

type Net = ReturnType<typeof networkAt>
type Theme = 'dark' | 'light'
type FC = GeoJSON.FeatureCollection

const SRC = ['vq-heat', 'vq-zones', 'vq-halo', 'vq-links', 'vq-particles', 'vq-heading', 'vq-cams', 'vq-fov'] as const

const empty = (): FC => ({ type: 'FeatureCollection', features: [] })

function makeArrow(): ImageData {
  const s = 64
  const c = document.createElement('canvas')
  c.width = c.height = s
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'
  g.beginPath()
  g.moveTo(32, 6)
  g.lineTo(54, 50)
  g.quadraticCurveTo(32, 38, 10, 50)
  g.closePath()
  g.fill()
  return g.getImageData(0, 0, s, s)
}

function makeHatch(theme: Theme): ImageData {
  const s = 16
  const c = document.createElement('canvas')
  c.width = c.height = s
  const g = c.getContext('2d')!
  g.strokeStyle = theme === 'dark' ? 'rgba(160,172,186,0.32)' : 'rgba(80,90,101,0.28)'
  g.lineWidth = 1.5
  for (let i = -s; i < s * 2; i += 6) {
    g.beginPath()
    g.moveTo(i, s)
    g.lineTo(i + s, 0)
    g.stroke()
  }
  return g.getImageData(0, 0, s, s)
}

/** Adds sources, images and layers (idempotent per style load). */
export function installOverlays(map: MlMap, theme: Theme) {
  for (const id of SRC) if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: empty() })
  if (!map.hasImage('vq-arrow')) map.addImage('vq-arrow', makeArrow(), { sdf: true, pixelRatio: 2 })
  if (map.hasImage('vq-hatch')) map.removeImage('vq-hatch')
  map.addImage('vq-hatch', makeHatch(theme), { pixelRatio: 2 })
  const dark = theme === 'dark'
  const add = (l: Parameters<MlMap['addLayer']>[0]) => {
    if (!map.getLayer(l.id)) map.addLayer(l)
  }
  add({
    id: 'vq-heat',
    type: 'heatmap',
    source: 'vq-heat',
    paint: {
      'heatmap-weight': ['get', 'w'],
      'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 14, 0.5, 17, 1.1],
      'heatmap-radius': ['interpolate', ['exponential', 2], ['zoom'], 14, 6, 16, 22, 18, 80],
      'heatmap-opacity': dark ? 0.5 : 0.42,
      'heatmap-color': [
        'interpolate',
        ['linear'],
        ['heatmap-density'],
        0,
        'rgba(0,0,0,0)',
        0.18,
        dark ? 'rgba(101,223,190,0.18)' : 'rgba(19,138,108,0.14)',
        0.45,
        dark ? 'rgba(114,173,255,0.4)' : 'rgba(47,111,208,0.32)',
        0.7,
        dark ? 'rgba(243,184,96,0.62)' : 'rgba(185,119,14,0.5)',
        0.92,
        dark ? 'rgba(255,102,109,0.78)' : 'rgba(210,60,69,0.62)',
      ],
    },
  })
  add({
    id: 'vq-zone-fill',
    type: 'fill',
    source: 'vq-zones',
    filter: ['!=', ['get', 'prov'], 'unavailable'],
    paint: {
      'fill-color': ['get', 'color'],
      'fill-opacity': ['case', ['==', ['get', 'prov'], 'predicted'], dark ? 0.1 : 0.12, dark ? 0.15 : 0.16],
    },
  })
  add({ id: 'vq-zone-hatch', type: 'fill', source: 'vq-zones', filter: ['==', ['get', 'prov'], 'unavailable'], paint: { 'fill-pattern': 'vq-hatch', 'fill-opacity': 0.9 } })
  add({
    id: 'vq-halo',
    type: 'line',
    source: 'vq-halo',
    layout: { 'line-join': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': 1.1, 'line-opacity': 0.55, 'line-dasharray': [1, 2.4] },
  })
  add({
    id: 'vq-zone-line-obs',
    type: 'line',
    source: 'vq-zones',
    filter: ['==', ['get', 'prov'], 'simulated'],
    layout: { 'line-join': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['get', 'selected'], 2.6, 1.5], 'line-opacity': 0.95 },
  })
  add({
    id: 'vq-zone-line-pred',
    type: 'line',
    source: 'vq-zones',
    filter: ['==', ['get', 'prov'], 'predicted'],
    layout: { 'line-join': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['get', 'selected'], 2.4, 1.6], 'line-dasharray': [2.2, 1.6] },
  })
  add({
    id: 'vq-zone-line-na',
    type: 'line',
    source: 'vq-zones',
    filter: ['==', ['get', 'prov'], 'unavailable'],
    paint: { 'line-color': dark ? '#748394' : '#7B8591', 'line-width': ['case', ['get', 'selected'], 2, 1.2], 'line-dasharray': [1, 2] },
  })
  add({
    id: 'vq-link-line',
    type: 'line',
    source: 'vq-links',
    filter: ['==', ['get', 'pred'], false],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'width'], 'line-opacity': dark ? 0.34 : 0.4 },
  })
  add({
    id: 'vq-link-line-pred',
    type: 'line',
    source: 'vq-links',
    filter: ['==', ['get', 'pred'], true],
    layout: { 'line-join': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'width'], 'line-opacity': dark ? 0.42 : 0.48, 'line-dasharray': [1.6, 1.4] },
  })
  add({
    id: 'vq-particles',
    type: 'circle',
    source: 'vq-particles',
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 1.2, 17, 2.6],
      'circle-color': ['get', 'color'],
      'circle-opacity': ['get', 'o'],
      'circle-blur': 0.2,
    },
  })
  add({
    id: 'vq-heading',
    type: 'symbol',
    source: 'vq-heading',
    minzoom: 15,
    layout: {
      'icon-image': 'vq-arrow',
      'icon-size': ['get', 'size'],
      'icon-rotate': ['get', 'rot'],
      'icon-rotation-alignment': 'map',
      'icon-pitch-alignment': 'map',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
    paint: { 'icon-color': ['get', 'color'], 'icon-opacity': ['get', 'o'] },
  })
  add({
    id: 'vq-fov',
    type: 'fill',
    source: 'vq-fov',
    paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['case', ['get', 'selected'], 0.16, 0.05] },
  })
  add({
    id: 'vq-cams',
    type: 'circle',
    source: 'vq-cams',
    minzoom: 14.5,
    paint: {
      'circle-radius': ['case', ['get', 'selected'], 7.5, 5.5],
      'circle-color': dark ? '#10151B' : '#FBFAF8',
      'circle-stroke-color': ['get', 'color'],
      'circle-stroke-width': ['case', ['get', 'selected'], 3, 2.2],
      'circle-stroke-opacity': ['case', ['==', ['get', 'status'], 'offline'], 0.6, 1],
    },
  })
  add({
    id: 'vq-cams-core',
    type: 'circle',
    source: 'vq-cams',
    minzoom: 14.5,
    filter: ['!=', ['get', 'status'], 'offline'],
    paint: { 'circle-radius': 2, 'circle-color': ['get', 'color'] },
  })
}

/** Static per-zone heat sample points (computed once per venue). */
const heatCache = new Map<string, LngLat[]>()
function heatPoints(id: string, poly: LngLat[]) {
  let p = heatCache.get(id)
  if (!p) {
    p = samplePolygon(poly, 9, id.length * 97 + 13)
    heatCache.set(id, p)
  }
  return p
}

export interface OverlayInput {
  s: WorldSnapshot
  net: Net
  theme: Theme
  selection: Selection
  layers: { heat: boolean; flows: boolean; cameras: boolean }
}

export function updateOverlays(map: MlMap, { s, net, theme, selection, layers }: OverlayInput) {
  const hex = RISK_HEX[theme]
  const set = (id: string, fc: FC) => (map.getSource(id) as GeoJSONSource | undefined)?.setData(fc)
  const zoneById = Object.fromEntries(s.venue.zones.map((z) => [z.id, z]))
  const pred = net.h > 0

  const zones: GeoJSON.Feature[] = []
  const halos: GeoJSON.Feature[] = []
  const heat: GeoJSON.Feature[] = []
  const heading: GeoJSON.Feature[] = []
  for (const nz of net.zones) {
    const z = zoneById[nz.zoneId]
    const color = hex[nz.risk]
    const selected = selection?.kind === 'zone' && selection.id === z.id
    zones.push({
      type: 'Feature',
      properties: { id: z.id, color, prov: nz.provenance, selected, risk: nz.risk },
      geometry: { type: 'Polygon', coordinates: [closeRing(z.polygon)] },
    })
    if (nz.point && pred) {
      // Uncertainty halo: polygon scaled by the 95% interval width relative to capacity.
      const spread = Math.min(0.55, (nz.point.hi95 - nz.point.lo95) / (2 * z.capacity))
      if (spread > 0.01)
        halos.push({ type: 'Feature', properties: { color }, geometry: { type: 'Polygon', coordinates: [closeRing(scalePolygon(z.polygon, z.centroid, 1 + spread))] } })
    }
    if (nz.load !== null && layers.heat) {
      const w = Math.min(1.3, nz.load) * (pred ? 0.85 : 1)
      for (const p of heatPoints(z.id, z.polygon)) heat.push({ type: 'Feature', properties: { w }, geometry: { type: 'Point', coordinates: p } })
    }
    const rt = s.zones[z.id]
    if (rt.obs && layers.flows) {
      const spd = rt.obs.speedMps
      heading.push({
        type: 'Feature',
        properties: { rot: rt.obs.headingDeg, size: 0.28 + Math.min(1.4, spd) * 0.18, color, o: pred ? 0.45 : 0.9 },
        geometry: { type: 'Point', coordinates: offsetM(z.centroid, 0, z.kind === 'street' ? 0 : -14) },
      })
    }
  }
  set('vq-zones', { type: 'FeatureCollection', features: zones })
  set('vq-halo', { type: 'FeatureCollection', features: halos })
  set('vq-heat', { type: 'FeatureCollection', features: heat })
  set('vq-heading', { type: 'FeatureCollection', features: heading })

  const links: GeoJSON.Feature[] = []
  if (layers.flows) {
    for (const f of net.flows) {
      const l = s.venue.links.find((x) => x.id === f.linkId)!
      if (l.path.length < 2 || f.ratePmin < 1) continue
      const sat = f.saturation
      const color = sat >= 0.92 ? hex.critical : sat >= 0.75 ? hex.warning : theme === 'dark' ? '#A0ACBA' : '#4F5965'
      links.push({
        type: 'Feature',
        properties: { id: l.id, color, width: 1 + Math.min(7, f.ratePmin / 40), pred },
        geometry: { type: 'LineString', coordinates: l.path },
      })
    }
  }
  set('vq-links', { type: 'FeatureCollection', features: links })

  const cams: GeoJSON.Feature[] = []
  const fov: GeoJSON.Feature[] = []
  if (layers.cameras) {
    for (const c of s.venue.cameras) {
      const color = c.status === 'online' ? hex.normal : c.status === 'degraded' ? hex.warning : hex.unknown
      const selected = selection?.kind === 'camera' && selection.id === c.id
      cams.push({ type: 'Feature', properties: { id: c.id, color, status: c.status, selected }, geometry: { type: 'Point', coordinates: c.location } })
      if (c.status !== 'offline' || selected)
        fov.push({ type: 'Feature', properties: { color, selected }, geometry: { type: 'Polygon', coordinates: [fovWedge(c.location, c.bearingDeg, c.fovDeg, selected ? 70 : 46)] } })
    }
  }
  set('vq-cams', { type: 'FeatureCollection', features: cams })
  set('vq-fov', { type: 'FeatureCollection', features: fov })
}

/** Flow particles moving along links. Speed slows as links saturate. */
export class FlowParticles {
  private phase = new Map<string, number>()
  private links: { id: string; path: LngLat[]; len: number; rate: number; sat: number; color: string }[] = []
  private raf = 0
  private last = 0
  private map: MlMap
  private reduced: boolean
  constructor(map: MlMap, reduced: boolean) {
    this.map = map
    this.reduced = reduced
  }

  setFlows(input: OverlayInput) {
    const hex = RISK_HEX[input.theme]
    this.links = input.layers.flows
      ? input.net.flows
          .map((f) => {
            const l = input.s.venue.links.find((x) => x.id === f.linkId)!
            const color = f.saturation >= 0.92 ? hex.critical : f.saturation >= 0.75 ? hex.warning : input.theme === 'dark' ? '#E2E8EF' : '#2B323A'
            return { id: l.id, path: l.path, len: pathLength(l.path), rate: f.ratePmin, sat: f.saturation, color }
          })
          .filter((l) => l.path.length >= 2 && l.rate >= 2)
      : []
    if (this.reduced) this.draw(0)
  }

  start() {
    if (this.reduced) return
    const loop = (ts: number) => {
      this.raf = requestAnimationFrame(loop)
      if (ts - this.last < 33) return
      const dt = this.last ? (ts - this.last) / 1000 : 0
      this.last = ts
      this.draw(dt)
    }
    this.raf = requestAnimationFrame(loop)
  }

  stop() {
    cancelAnimationFrame(this.raf)
  }

  private draw(dt: number) {
    const feats: GeoJSON.Feature[] = []
    for (const l of this.links) {
      // walking speed ~1.3 m/s, slowed by saturation; scaled up for legibility
      const mps = 14 * Math.max(0.18, 1.1 - Math.min(1, l.sat))
      const ph = ((this.phase.get(l.id) ?? 0) + (dt * mps) / Math.max(l.len, 1)) % 1
      this.phase.set(l.id, ph)
      const k = Math.max(1, Math.min(9, Math.round(l.rate / 22)))
      for (let i = 0; i < k; i++) {
        const f = (ph + i / k) % 1
        const fade = Math.min(1, f * 6, (1 - f) * 6)
        feats.push({ type: 'Feature', properties: { color: l.color, o: 0.85 * fade }, geometry: { type: 'Point', coordinates: along(l.path, f) } })
      }
    }
    ;(this.map.getSource('vq-particles') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: feats })
  }
}

export const INTERACTIVE_LAYERS = ['vq-cams', 'vq-zone-fill', 'vq-zone-hatch'] as const
