/**
 * Boshqaruv markazi — Command Center. Map-first operational picture with
 * the Future View timeline, contextual inspector and compare mode.
 */
import type { Map as MlMap } from 'maplibre-gl'
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useWorld } from '@/data/store'
import { useAppStore } from '@/store/app'
import { useT } from '@/i18n'
import { BottomSheet, useIsMobile } from '@/ui/overlay'
import { panelSpring } from '@/ui/primitives'
import { FutureView } from './FutureView'
import { Inspector } from './Inspector'
import { LocalDemoMap } from './LocalDemoMap'
import { MapLegend } from './MapLegend'
import { MapView } from './map/MapView'
import { hLabel } from './i18n'
import { useCommand } from './state'
import './i18n'

const INSPECTOR_W = 392

export function CommandWorkspace() {
  const mobile = useIsMobile()
  const t = useT('command')
  const locale = useAppStore((s) => s.locale)
  const h = useCommand((s) => s.h)
  const compareOn = useCommand((s) => s.compare)
  const selection = useCommand((s) => s.selection)
  const select = useCommand((s) => s.select)
  const intent = useAppStore((s) => s.intent)
  const [unavailable, setUnavailable] = useState(false)
  const [retry, setRetry] = useState(0)
  const mapRef = useRef<MlMap | null>(null)
  const pendingFly = useRef<{ center: [number, number]; zoom: number } | null>(null)

  const fly = useCallback(
    (center: [number, number], zoom: number) => {
      const m = mapRef.current
      if (!m) {
        pendingFly.current = { center, zoom }
        return
      }
      m.flyTo({ center, zoom: Math.max(m.getZoom(), zoom), duration: 1000, essential: true, padding: mobile ? { bottom: 280, top: 0, left: 0, right: 0 } : { right: INSPECTOR_W, left: 96, top: 60, bottom: 160 } })
    },
    [mobile],
  )

  // navigation intents (search, notifications, other workspaces)
  useEffect(() => {
    if (!intent || intent.workspace !== 'command') return
    const i = useAppStore.getState().consumeIntent()
    if (!i) return
    const venue = useWorld.getState().venue
    if (i.zoneId) {
      const z = venue.zones.find((x) => x.id === i.zoneId)
      if (z) {
        select({ kind: 'zone', id: z.id })
        fly(z.centroid, 16.8)
      }
    } else if (i.cameraId) {
      const c = venue.cameras.find((x) => x.id === i.cameraId)
      if (c) {
        select({ kind: 'camera', id: c.id })
        fly(c.location, 17.2)
      }
    }
  }, [intent, select, fly])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && useCommand.getState().select(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const onMap = useCallback((m: MlMap | null) => {
    mapRef.current = m
    if (m && pendingFly.current) {
      const p = pendingFly.current
      pendingFly.current = null
      m.once('load', () => m.flyTo({ center: p.center, zoom: p.zoom, duration: 1000 }))
    }
  }, [])

  const mapStatus = useAppStore((s) => s.mapStatus)
  const compare = compareOn && !mobile
  const predicted = h > 0.5
  const inspectorOpen = !!selection && !mobile

  const mapLayer = unavailable ? (
    compare ? (
      <div className="absolute inset-0 grid grid-cols-2">
        <div className="relative border-r border-line-2">
          <LocalDemoMap h={0} banner={false} />
        </div>
        <div className="relative">
          <LocalDemoMap h={h} onRetry={() => (setUnavailable(false), setRetry((r) => r + 1))} />
        </div>
      </div>
    ) : (
      <LocalDemoMap h={h} onRetry={() => (setUnavailable(false), setRetry((r) => r + 1))} />
    )
  ) : compare ? (
    // both panes stay fully visible: the grid gives up the inspector's width while it is open
    <div key={`cmp-${retry}`} className="absolute inset-y-0 left-0 grid grid-cols-2" style={{ right: inspectorOpen ? INSPECTOR_W + 24 : 0 }}>
      <div className="relative overflow-hidden border-r border-line-2">
        <MapView h={0} sync onUnavailable={() => setUnavailable(true)} />
        <PaneTag label={t('current')} sub={t('observed')} />
      </div>
      <div className="relative overflow-hidden">
        <MapView h={h} sync onMap={onMap} />
        <PaneTag label={t('predicted')} sub={hLabel(h, locale)} predicted />
      </div>
    </div>
  ) : (
    <MapView key={`single-${retry}`} h={h} onMap={onMap} onUnavailable={() => setUnavailable(true)} />
  )

  return (
    <div className="absolute inset-0 overflow-hidden bg-map">
      {mapLayer}

      <AnimatePresence>
        {mapStatus === 'loading' && !unavailable && (
          <motion.div
            className="pointer-events-none absolute inset-x-0 top-[calc(var(--shell-top)+12px)] z-10 flex justify-center"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22 }}
          >
            <div className="material flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12px] text-text-2" role="status">
              <span className="h-3 w-3 animate-spin rounded-full border-[1.5px] border-line-3 border-t-accent" />
              {t('mapLoading')}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Prediction framing: a calm inset frame tells the operator they are looking at the future. */}
      <AnimatePresence>
        {predicted && !compare && (
          <motion.div
            className="pointer-events-none absolute inset-0 z-[1]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
            style={{ boxShadow: 'inset 0 0 0 2px color-mix(in oklab, var(--sim), transparent 55%)' }}
          />
        )}
      </AnimatePresence>

      {!mobile && (
        <div className="pointer-events-none absolute bottom-3 left-[var(--shell-left)] z-20">
          <MapLegend />
        </div>
      )}

      {/* Future View */}
      <motion.div
        className="pointer-events-none absolute z-20 flex justify-center"
        initial={false}
        animate={
          mobile
            ? { left: 8, right: 8 }
            : { left: 96 + 244, right: inspectorOpen ? INSPECTOR_W + 24 : 12, bottom: 12 }
        }
        style={mobile ? { bottom: 'calc(var(--shell-bottom) + 8px)' } : undefined}
        transition={panelSpring}
      >
        <div className="w-full max-w-[680px]">
          <FutureView compact={mobile} />
        </div>
      </motion.div>

      {/* Inspector */}
      {!mobile && (
        <AnimatePresence>
          {selection && (
            <motion.aside
              key="inspector"
              initial={{ x: INSPECTOR_W + 24, opacity: 0.6 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: INSPECTOR_W + 24, opacity: 0.6 }}
              transition={panelSpring}
              className="material-strong squircle absolute top-[var(--shell-top)] right-3 bottom-3 z-30 overflow-y-auto overscroll-contain rounded-[28px]"
              style={{ width: INSPECTOR_W }}
              aria-label={selection.kind}
            >
              <Inspector onClose={() => select(null)} />
            </motion.aside>
          )}
        </AnimatePresence>
      )}
      {mobile && (
        <BottomSheet open={!!selection} onClose={() => select(null)} label={selection?.kind ?? ''} bottomInset={0} peek={0.5} full={0.9}>
          <Inspector onClose={() => select(null)} />
        </BottomSheet>
      )}
    </div>
  )
}

function PaneTag({ label, sub, predicted }: { label: string; sub: string; predicted?: boolean }) {
  return (
    <div className="pointer-events-none absolute top-[calc(var(--shell-top)+10px)] left-1/2 z-10 -translate-x-1/2">
      <div
        className="material flex items-center gap-2 rounded-full py-1.5 pr-3.5 pl-2"
        style={predicted ? { outline: '1.5px dashed color-mix(in oklab, var(--sim), transparent 30%)', outlineOffset: -1 } : undefined}
      >
        <span className="h-2 w-2 rounded-full" style={{ background: predicted ? 'var(--sim)' : 'var(--accent)' }} />
        <span className="text-[11.5px] font-[650] tracking-[0.08em] text-text-1 uppercase">{label}</span>
        <span className="font-mono text-[11.5px] text-text-3">{sub}</span>
      </div>
    </div>
  )
}
