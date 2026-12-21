/**
 * <CameraFeed cameraId compact? t? />
 *
 * Synthetic CCTV view of a SIMULATED camera. Figures, counts, direction and
 * speed follow the zone's simulated observations (this camera's coverage
 * share). When `t` is given the feed shows the recorded simulation state at
 * that second instead of live.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAppStore } from '@/store/app'
import { useWorld, fmtSimTime } from '@/data/store'
import type { Calibration, ImgPt, ZoneObservation } from '@/data/types'
import { useT } from '@/i18n'
import { cx } from '@/ui/primitives'
import { riskVar } from '@/ui/risk'
import { Crowd, makeProjector, makeStyle, type Projector } from './scene'
import { drawFrame, renderBackground, type Layers } from './render'
import { coverageOf, lightAt } from './coverage'
import '../i18n'

export interface FeedLayers extends Layers {
  lines: boolean
  zones: boolean
}

export const DEFAULT_LAYERS: FeedLayers = { boxes: true, heat: false, flow: true, lines: true, zones: true }

export interface CameraFeedProps {
  cameraId: string
  compact?: boolean
  /** Recorded simulation second; omit for live. */
  t?: number
  analysis?: boolean
  layers?: Partial<FeedLayers>
  /** Fill the parent instead of keeping 16:9. */
  fill?: boolean
  hud?: boolean
  /** Draft calibration to draw instead of the saved one (calibration editor). */
  calibration?: Calibration
  className?: string
  children?: ReactNode
}

/** Pick the observation for a recorded time (exact second or nearest earlier). */
export function obsAt(history: ZoneObservation[], t: number | undefined) {
  if (t === undefined) return history.length ? history[history.length - 1] : null
  for (let i = history.length - 1; i >= 0; i--) if (history[i].t <= t) return history[i].t >= t - 2 ? history[i] : null
  return null
}

export function CameraFeed({
  cameraId,
  compact = false,
  t,
  analysis = true,
  layers,
  fill = false,
  hud = true,
  calibration,
  className,
  children,
}: CameraFeedProps) {
  const tr = useT('cameras')
  const tc = useT('common')
  const camera = useWorld((s) => s.venue.cameras.find((c) => c.id === cameraId))
  const zoneId = camera?.zoneId ?? ''
  const rt = useWorld((s) => s.zones[zoneId])
  const now = useWorld((s) => s.t)
  const clockStart = useWorld((s) => s.scenario.clockStart)
  const anonymize = useAppStore((s) => s.faceAnonymization)
  const L = { ...DEFAULT_LAYERS, ...layers }

  const recorded = t !== undefined
  const shownT = recorded ? t : now
  const offline = !camera || camera.status === 'offline'
  const obs = offline || !rt ? null : obsAt(rt.history, t)
  const cov = coverageOf(cameraId)
  const inView = obs ? Math.round(obs.occupancy * cov) : null
  const cal = calibration ?? camera?.calibration
  const calibrated = !!cal && cal.status === 'valid' && cal.reference !== null
  const light = lightAt(clockStart, shownT)

  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [perf, setPerf] = useState({ fps: 0, ms: 0, boxes: 0 })

  // live parameters read by the render loop
  const params = useRef({ target: 0, dir: 0, speed: 1.2, analysis, layers: L, anonymize, degraded: false, light, compact })
  params.current = {
    target: inView ?? 0,
    dir: obs && camera ? (((obs.headingDeg - camera.bearingDeg) * Math.PI) / 180) : 0,
    speed: obs?.speedMps ?? 1.1,
    analysis,
    layers: L,
    anonymize,
    degraded: camera?.status === 'degraded',
    light,
    compact,
  }

  const style = useMemo(() => makeStyle(cameraId), [cameraId])
  const crowdRef = useRef<Crowd | null>(null)
  if (!crowdRef.current) crowdRef.current = new Crowd(style.seed)

  // jump (respawn) when scrubbing to a distant recorded time
  const lastT = useRef<number | undefined>(t)
  useEffect(() => {
    if (lastT.current !== t && (t === undefined || lastT.current === undefined || Math.abs(t - lastT.current) > 4)) {
      crowdRef.current!.agents = []
    }
    lastT.current = t
  }, [t])

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => {
      const r = e.contentRect
      setSize({ w: Math.round(r.width), h: Math.round(r.height) })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (offline || size.w < 10 || size.h < 10) return
    const canvas = canvasRef.current!
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(size.w * dpr)
    canvas.height = Math.round(size.h * dpr)
    const ctx = canvas.getContext('2d')!
    const proj: Projector = makeProjector(size.w, size.h)
    let bg = renderBackground(proj, style, params.current.light, dpr)
    let bgLight = params.current.light
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#65dfbe'
    let raf = 0
    let last = performance.now()
    let lastDraw = 0
    let frames = 0
    let msSum = 0
    let windowStart = last
    let visible = true
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting))
    io.observe(canvas)
    let boxes = 0
    const scratch = {}
    const loop = (ts: number) => {
      raf = requestAnimationFrame(loop)
      const p = params.current
      const interval = p.degraded ? 1000 / 10 : 1000 / 26
      if (!visible || document.hidden || ts - lastDraw < interval) return
      const dt = Math.min(0.12, (ts - last) / 1000)
      last = ts
      lastDraw = ts
      const t0 = performance.now()
      if (p.light !== bgLight) {
        bg = renderBackground(proj, style, p.light, dpr)
        bgLight = p.light
      }
      crowdRef.current!.update(dt, p.target, p.dir, p.speed)
      boxes = drawFrame(ctx, proj, bg, crowdRef.current!, {
        light: p.light,
        anonymize: p.anonymize,
        analysis: p.analysis,
        layers: p.layers,
        degraded: p.degraded,
        showIds: !p.compact && size.w > 720,
        accent,
        dpr,
      }, scratch)
      msSum += performance.now() - t0
      frames++
      if (ts - windowStart >= 1000) {
        setPerf({ fps: Math.round((frames * 1000) / (ts - windowStart)), ms: msSum / Math.max(frames, 1), boxes })
        frames = 0
        msSum = 0
        windowStart = ts
      }
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      io.disconnect()
    }
  }, [offline, size.w, size.h, style])

  const risk = rt?.risk ?? 'unknown'
  const hot = risk === 'warning' || risk === 'critical'

  return (
    <div
      ref={wrapRef}
      className={cx(
        'squircle relative isolate overflow-hidden bg-[#06080b] select-none',
        compact ? 'rounded-[18px]' : 'rounded-[var(--radius-video)]',
        !fill && 'aspect-video',
        fill && 'h-full w-full',
        className,
      )}
      style={hot && !offline ? { boxShadow: `inset 0 0 0 1.5px color-mix(in oklab, ${riskVar[risk]}, transparent 35%)` } : undefined}
    >
      {offline ? (
        <OfflineState compact={compact} title={tr('offlineTitle')} body={tr('offlineBody')} />
      ) : (
        <>
          <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-label={`${cameraId} — ${tr('synthetic')}`} role="img" />
          {!obs && recorded && (
            <div className="absolute inset-0 grid place-items-center bg-black/50 text-[12.5px] font-[540] text-white/80">{tr('noHistory')}</div>
          )}
          {analysis && cal && size.w > 0 && (L.lines || L.zones) && (
            <CalibrationOverlay calibration={cal} w={size.w} h={size.h} showZones={L.zones} showLines={L.lines} compact={compact} qIn={obs?.qIn} qOut={obs?.qOut} unit={tc('unit.ppm')} />
          )}
        </>
      )}

      {hud && camera && (
        <div className="pointer-events-none absolute inset-0 text-white">
          {/* top row */}
          <div className={cx('absolute flex items-start justify-between gap-2', compact ? 'inset-x-2 top-2' : 'inset-x-3 top-3')}>
            <div className="flex min-w-0 items-center gap-1.5">
              <HudChip>
                <span className="type-mono text-[11px] text-white">{camera.id}</span>
                {!compact && <span className="truncate text-[11.5px] font-[520] text-white/72">{camera.name}</span>}
              </HudChip>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {!offline && (
                <HudChip>
                  <span className={cx('h-1.5 w-1.5 rounded-full', recorded ? 'bg-[var(--info)]' : 'bg-[var(--accent)]')} />
                  <span className="text-[10.5px] font-[620] tracking-[0.06em] uppercase">{recorded ? tr('recorded') : `SIM · ${tr('live')}`}</span>
                  <span className="type-mono text-[11px] text-white/80">{fmtSimTime(shownT, clockStart)}</span>
                </HudChip>
              )}
              {!compact && obs && (
                <HudChip>
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: riskVar[risk] }} />
                  <span className="text-[11px] font-[560]">{tc(`risk.${risk}`)}</span>
                </HudChip>
              )}
            </div>
          </div>
          {/* bottom row */}
          {!offline && (
            <div className={cx('absolute flex items-end justify-between gap-2', compact ? 'inset-x-2 bottom-2' : 'inset-x-3 bottom-3')}>
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                {inView !== null && (
                  <HudChip>
                    <span className="type-mono text-[12px] text-white">{inView}</span>
                    <span className="text-[11px] text-white/70">
                      {tr('persons')} {tr('inView')}
                    </span>
                  </HudChip>
                )}
                {!compact && obs && (
                  <HudChip>
                    {calibrated && obs.density !== null ? (
                      <>
                        <span className="type-mono text-[11.5px]">{obs.density.toFixed(2)}</span>
                        <span className="text-[11px] text-white/70">{tc('unit.density')}</span>
                      </>
                    ) : (
                      <span className="text-[11px] text-white/70">{tr('densityUncal')}</span>
                    )}
                  </HudChip>
                )}
                {!compact && anonymize && (
                  <HudChip>
                    <span className="text-[11px] text-white/70">{tr('anonymized')}</span>
                  </HudChip>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {!compact && (
                  <HudChip>
                    <span className="type-mono text-[10.5px] text-white/70">
                      {perf.fps} {tr('fps')} · {perf.ms.toFixed(1)} ms
                    </span>
                  </HudChip>
                )}
                <span className="inline-flex h-[22px] items-center gap-1 rounded-full bg-[rgb(185_166_255/0.2)] px-2 text-[10px] font-[640] tracking-[0.06em] text-[#d6ccff] uppercase backdrop-blur-md">
                  <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true">
                    <circle cx="5" cy="5" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2 1.6" />
                  </svg>
                  {compact ? 'SIM' : tr('synthetic')}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
      {children}
    </div>
  )
}

function HudChip({ children }: { children: ReactNode }) {
  return <span className="inline-flex h-[22px] min-w-0 items-center gap-1.5 rounded-full bg-[rgb(6_9_12/0.58)] px-2 backdrop-blur-md">{children}</span>
}

function OfflineState({ compact, title, body }: { compact: boolean; title: string; body: string }) {
  return (
    <div className="absolute inset-0 grid place-items-center bg-[repeating-linear-gradient(135deg,#0b0f14_0px,#0b0f14_10px,#0e1319_10px,#0e1319_20px)]">
      <div className="flex max-w-[300px] flex-col items-center gap-2 px-4 text-center">
        <svg width={compact ? 22 : 28} height={compact ? 22 : 28} viewBox="0 0 24 24" fill="none" stroke="#748394" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
          <path d="M3.5 6.5h9.6a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3H6.5a3 3 0 0 1-3-3z" />
          <path d="m16 10.6 3.6-2.3c.4-.25.9.04.9.5v6.4c0 .46-.5.75-.9.5L16 13.4M3 3l18 18" />
        </svg>
        <div className="text-[12.5px] font-[580] text-[#c9d1da]">{title}</div>
        {!compact && <div className="text-[11.5px] leading-[1.45] text-[#748394]">{body}</div>}
      </div>
    </div>
  )
}

/** Observation polygons + counting lines in pixel space (crisp at any size). */
export function CalibrationOverlay({
  calibration,
  w,
  h,
  showZones,
  showLines,
  compact,
  qIn,
  qOut,
  unit,
}: {
  calibration: Calibration
  w: number
  h: number
  showZones: boolean
  showLines: boolean
  compact: boolean
  qIn?: number
  qOut?: number
  unit: string
}) {
  const P = (p: ImgPt) => [p[0] * w, p[1] * h] as const
  return (
    <svg className="pointer-events-none absolute inset-0" width={w} height={h} aria-hidden="true">
      {showZones &&
        calibration.zones.map((z) =>
          z.polygon.length >= 3 ? (
            <polygon
              key={z.id}
              points={z.polygon.map((p) => P(p).join(',')).join(' ')}
              fill="rgb(101 223 190 / 0.05)"
              stroke="rgb(101 223 190 / 0.55)"
              strokeWidth={1}
              strokeLinejoin="round"
            />
          ) : null,
        )}
      {showLines &&
        calibration.lines.map((l) => {
          const [ax, ay] = P(l.a)
          const [bx, by] = P(l.b)
          const mx = (ax + bx) / 2
          const my = (ay + by) / 2
          const dx = bx - ax
          const dy = by - ay
          const len = Math.hypot(dx, dy) || 1
          // left normal in screen space (y down) = (dy, -dx)
          const s = l.inSide === 'left' ? 1 : -1
          const nx = (s * dy) / len
          const ny = (s * -dx) / len
          const al = compact ? 10 : 16
          return (
            <g key={l.id}>
              <line x1={ax} y1={ay} x2={bx} y2={by} stroke="rgb(114 173 255 / 0.9)" strokeWidth={1.5} strokeLinecap="round" />
              <circle cx={ax} cy={ay} r={2.5} fill="rgb(114 173 255)" />
              <circle cx={bx} cy={by} r={2.5} fill="rgb(114 173 255)" />
              <path
                d={`M${mx - nx * al} ${my - ny * al} L${mx + nx * al} ${my + ny * al} M${mx + nx * al - (nx * 5 + ny * 4)} ${my + ny * al - (ny * 5 - nx * 4)} L${mx + nx * al} ${my + ny * al} L${mx + nx * al - (nx * 5 - ny * 4)} ${my + ny * al - (ny * 5 + nx * 4)}`}
                stroke="rgb(114 173 255 / 0.95)"
                strokeWidth={1.4}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {!compact && qIn !== undefined && qOut !== undefined && (
                <g transform={`translate(${Math.min(w - 136, Math.max(6, mx - 64))}, ${Math.min(h - 30, Math.max(6, my - 34))})`}>
                  <rect width={128} height={22} rx={11} fill="rgb(6 9 12 / 0.62)" />
                  <text x={64} y={15} textAnchor="middle" fontSize={11} fontFamily="IBM Plex Mono, monospace" fill="#cfe2ff">
                    ↓{Math.round(qIn)}  ↑{Math.round(qOut)} {unit}
                  </text>
                </g>
              )}
            </g>
          )
        })}
    </svg>
  )
}
