/**
 * MapLibre map with VOQEA basemap + operational overlays at horizon `h`.
 * Reports tile availability; falls back to the labelled local environment.
 */
import { Map as MapCtor, setWorkerUrl, type Map as MlMap, type MapMouseEvent } from 'maplibre-gl'
// MapLibre spawns its worker as an ES module; let Vite bundle and serve it.
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { useReducedMotion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { networkAt, useWorld } from '@/data/store'
import { useAppStore } from '@/store/app'
import { useCommand } from '../state'
import { buildStyle } from './style'
import { FlowParticles, INTERACTIVE_LAYERS, installOverlays, updateOverlays } from './overlays'
import { ZoneLabels } from './ZoneLabels'

setWorkerUrl(maplibreWorkerUrl)

/** Maps that move together (compare mode). */
const syncGroup = new Set<MlMap>()
let syncing = false

export const INITIAL_VIEW = { pitch: 42, bearing: -16 }

export function MapView({
  h,
  sync = false,
  onMap,
  onUnavailable,
  showLabels = true,
}: {
  h: number
  sync?: boolean
  onMap?: (m: MlMap | null) => void
  onUnavailable?: () => void
  showLabels?: boolean
}) {
  const el = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<MlMap | null>(null)
  const [ready, setReady] = useState(0) // increments on each style load
  const particles = useRef<FlowParticles | null>(null)
  const theme = useAppStore((s) => s.theme)
  const reduce = useReducedMotion()
  const version = useWorld((s) => s.version)
  const t = useWorld((s) => s.t)
  const selection = useCommand((s) => s.selection)
  const layers = useCommand((s) => s.layers)
  const select = useCommand((s) => s.select)
  const themeRef = useRef(theme)
  themeRef.current = theme

  // create map once
  useEffect(() => {
    if (!el.current) return
    const venue = useWorld.getState().venue
    const forceOffline = new URLSearchParams(window.location.search).get('map') === 'offline'
    const m = new MapCtor({
      container: el.current,
      style: buildStyle(themeRef.current),
      center: venue.center,
      zoom: window.innerWidth < 768 ? 15.4 : venue.zoom,
      pitch: INITIAL_VIEW.pitch,
      bearing: INITIAL_VIEW.bearing,
      maxPitch: 62,
      minZoom: 11,
      maxZoom: 19,
      attributionControl: { compact: true },
      fadeDuration: 180,
      transformRequest: (url: string) => (forceOffline && url.includes('openfreemap') ? { url: 'http://127.0.0.1:9/offline' } : { url }),
    })
    m.dragRotate.enable()
    m.touchZoomRotate.enableRotation()
    // keep the venue centred in the area left free by the floating chrome (nav rail, top bar, Future View);
    // compare panes share one padding so the same place sits at the same spot in both
    const mobile = window.innerWidth < 768
    m.setPadding(mobile ? { top: 60, bottom: 230, left: 0, right: 0 } : { top: 40, bottom: 170, left: sync ? 0 : 96, right: 0 })
    setMap(m)
    onMap?.(m)

    let ok = false
    let errors = 0
    const status = useAppStore.getState().setMapStatus
    status('loading')
    const fail = () => {
      if (ok) return
      status('unavailable')
      onUnavailable?.()
    }
    const timer = window.setTimeout(fail, forceOffline ? 1500 : 12000)
    m.on('sourcedata', (e) => {
      if (!ok && e.sourceId === 'omt' && e.isSourceLoaded && m.isSourceLoaded('omt')) {
        ok = true
        window.clearTimeout(timer)
        status('ok')
      }
    })
    m.on('error', (e) => {
      const src = (e as unknown as { sourceId?: string }).sourceId
      if (src === 'omt' || /fetch|tile|style/i.test(String(e.error?.message ?? ''))) {
        errors++
        if (errors >= 3 || src === 'omt') window.setTimeout(fail, 1200)
      }
    })
    m.on('style.load', () => {
      installOverlays(m, themeRef.current)
      setReady((r) => r + 1)
    })
    const onMove = (e: { originalEvent?: unknown }) => {
      if (!sync || syncing || !e.originalEvent) return
      syncing = true
      const view = { center: m.getCenter(), zoom: m.getZoom(), bearing: m.getBearing(), pitch: m.getPitch() }
      for (const other of syncGroup) if (other !== m) other.jumpTo(view)
      syncing = false
    }
    if (sync) syncGroup.add(m)
    m.on('move', onMove)
    return () => {
      window.clearTimeout(timer)
      syncGroup.delete(m)
      particles.current?.stop()
      onMap?.(null)
      m.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // theme switch → restyle, overlays reinstall on style.load
  const firstTheme = useRef(true)
  useEffect(() => {
    if (!map) return
    if (firstTheme.current) {
      firstTheme.current = false
      return
    }
    map.setStyle(buildStyle(theme), { diff: false })
  }, [theme, map])

  // particles lifecycle
  useEffect(() => {
    if (!map || !ready) return
    particles.current?.stop()
    particles.current = new FlowParticles(map, !!reduce)
    particles.current.start()
    return () => particles.current?.stop()
  }, [map, ready, reduce])

  // data → overlays
  const net = useMemo(() => networkAt(useWorld.getState(), h), [version, h]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!map || !ready) return
    const input = { s: useWorld.getState(), net, theme, selection, layers }
    updateOverlays(map, input)
    particles.current?.setFlows(input)
  }, [map, ready, net, theme, selection, layers])

  // interactions
  useEffect(() => {
    if (!map) return
    const click = (e: MapMouseEvent) => {
      const layersPresent = INTERACTIVE_LAYERS.filter((l) => map.getLayer(l))
      const f = map.queryRenderedFeatures(e.point, { layers: layersPresent as unknown as string[] })[0]
      if (!f) return select(null)
      const id = f.properties?.id as string
      select(f.layer.id === 'vq-cams' ? { kind: 'camera', id } : { kind: 'zone', id })
    }
    const move = (e: MapMouseEvent) => {
      const layersPresent = INTERACTIVE_LAYERS.filter((l) => map.getLayer(l))
      const hit = map.queryRenderedFeatures(e.point, { layers: layersPresent as unknown as string[] }).length > 0
      map.getCanvas().style.cursor = hit ? 'pointer' : ''
    }
    map.on('click', click)
    map.on('mousemove', move)
    return () => {
      map.off('click', click)
      map.off('mousemove', move)
    }
  }, [map, select])

  return (
    <div className="absolute inset-0">
      {/* inline position: MapLibre's unlayered .maplibregl-map{position:relative} beats Tailwind's layered utilities */}
      <div ref={el} className="vq-map" style={{ position: 'absolute', inset: 0 }} />
      {map && showLabels && <ZoneLabels map={map} net={net} t={t} />}
    </div>
  )
}
