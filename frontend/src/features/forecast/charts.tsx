/** Forecast charts: fan chart, exceedance curve, blind-evaluation chart. */
import { scaleLinear } from 'd3-scale'
import { area, curveMonotoneX, line } from 'd3-shape'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { ForecastPoint, ZoneObservation } from '@/data/types'
import { normCdf } from '@/data/forecast'
import { fmtSimTime } from '@/data/store'

export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ w: 600, h: 300 })
  useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.max(200, e.contentRect.width), h: Math.max(120, e.contentRect.height) }))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, size] as const
}

const nf = (n: number) => Math.round(n).toLocaleString('en-US').replace(/,/g, ' ')

function Axis({ children }: { children: ReactNode }) {
  return <g className="font-mono text-[10.5px]" fill="var(--text-3)">{children}</g>
}

export function FanChart({
  history,
  curve,
  now,
  capacity,
  warn,
  critical,
  clockStart,
  labels,
}: {
  history: ZoneObservation[]
  curve: ForecastPoint[]
  now: number
  capacity: number
  warn: number
  critical: number
  clockStart: number
  labels: { now: string; warn: string; critical: string; persons: string }
}) {
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const m = { l: 52, r: 18, t: 18, b: 30 }
  // show up to 10 min of history, but never less than 2 min so the forecast keeps context
  const span = history.length ? now - history[0].t : 0
  const past = Math.min(600, Math.max(120, span))
  const t0 = now - past
  const t1 = now + 300
  const x = scaleLinear().domain([t0, t1]).range([m.l, w - m.r])
  const yMax = Math.max(critical * 1.08, ...history.map((o) => o.occupancy), ...curve.map((c) => c.hi95)) * 1.05
  const y = scaleLinear().domain([0, yMax]).range([h - m.b, m.t]).nice()
  const obs = history.filter((o) => o.t >= t0)
  const fc = curve.map((c) => ({ ...c, t: now + c.h }))
  const obsLine = line<ZoneObservation>()
    .x((o) => x(o.t))
    .y((o) => y(o.occupancy))
    .curve(curveMonotoneX)(obs)
  const meanLine = line<(typeof fc)[number]>()
    .x((c) => x(c.t))
    .y((c) => y(c.mean))
    .curve(curveMonotoneX)(fc)
  const band = (lo: 'lo80' | 'lo95', hi: 'hi80' | 'hi95') =>
    area<(typeof fc)[number]>()
      .x((c) => x(c.t))
      .y0((c) => y(c[lo]))
      .y1((c) => y(c[hi]))
      .curve(curveMonotoneX)(fc)
  const tickStep = t1 - t0 > 600 ? 120 : 60
  const ticks: number[] = []
  for (let tt = Math.ceil(t0 / tickStep) * tickStep; tt <= t1; tt += tickStep) ticks.push(tt)

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const tt = x.invert(e.clientX - r.left)
    setHover(tt < t0 || tt > t1 ? null : Math.round(tt))
  }
  const hv = hover === null ? null : hover <= now ? obs.find((o) => o.t === hover) ?? null : fc.find((c) => Math.abs(c.t - hover) <= 5) ?? null

  return (
    <div ref={ref} className="relative h-full w-full">
      <svg width={w} height={h} onPointerMove={onMove} onPointerLeave={() => setHover(null)} className="block touch-none">
        <defs>
          <linearGradient id="fan-obs" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.18" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {y.ticks(5).map((v) => (
          <g key={v}>
            <line x1={m.l} x2={w - m.r} y1={y(v)} y2={y(v)} stroke="var(--line-1)" />
            <Axis>
              <text x={m.l - 10} y={y(v) + 3.5} textAnchor="end">
                {nf(v)}
              </text>
            </Axis>
          </g>
        ))}
        {/* future region */}
        <rect x={x(now)} y={m.t} width={x(t1) - x(now)} height={h - m.b - m.t} fill="var(--sim-soft)" opacity={0.45} rx={10} />
        {[
          [critical, 'var(--critical)', labels.critical],
          [warn, 'var(--warning)', labels.warn],
        ].map(([v, c, l]) => (
          <g key={l as string}>
            <line x1={m.l} x2={w - m.r} y1={y(v as number)} y2={y(v as number)} stroke={c as string} strokeOpacity={0.6} strokeDasharray="4 4" />
            <text x={w - m.r - 4} y={y(v as number) - 6} textAnchor="end" className="text-[10.5px] font-[560]" fill={c as string}>
              {l as string} · {nf(v as number)}
            </text>
          </g>
        ))}
        <line x1={m.l} x2={w - m.r} y1={y(capacity)} y2={y(capacity)} stroke="var(--line-3)" />
        {fc.length > 0 && (
          <>
            <path d={band('lo95', 'hi95') ?? ''} fill="var(--sim)" opacity={0.1} />
            <path d={band('lo80', 'hi80') ?? ''} fill="var(--sim)" opacity={0.18} />
            <path d={meanLine ?? ''} fill="none" stroke="var(--sim)" strokeWidth={2} strokeDasharray="6 5" strokeLinecap="round" />
          </>
        )}
        {obs.length > 1 && (
          <>
            <path
              d={(area<ZoneObservation>().x((o) => x(o.t)).y0(h - m.b).y1((o) => y(o.occupancy)).curve(curveMonotoneX)(obs)) ?? ''}
              fill="url(#fan-obs)"
            />
            <path d={obsLine ?? ''} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" />
          </>
        )}
        <line x1={x(now)} x2={x(now)} y1={m.t - 4} y2={h - m.b} stroke="var(--text-2)" strokeWidth={1} />
        <text x={x(now)} y={m.t - 6} textAnchor="middle" className="text-[10.5px] font-[600] uppercase" fill="var(--text-2)" letterSpacing="0.06em">
          {labels.now}
        </text>
        <Axis>
          {ticks.map((tt) => (
            <text key={tt} x={x(tt)} y={h - 10} textAnchor="middle">
              {fmtSimTime(tt, clockStart).slice(0, 5)}
            </text>
          ))}
        </Axis>
        {hover !== null && hv && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={m.t} y2={h - m.b} stroke="var(--line-3)" />
            <circle cx={x(hover)} cy={y('occupancy' in hv ? hv.occupancy : hv.mean)} r={4} fill={'occupancy' in hv ? 'var(--accent)' : 'var(--sim)'} stroke="var(--surface-1)" strokeWidth={2} />
          </g>
        )}
      </svg>
      {hover !== null && hv && (
        <div
          className="material-strong pointer-events-none absolute top-3 rounded-[14px] px-3 py-2"
          style={{ left: Math.min(w - 190, Math.max(m.l, x(hover) + 12)) }}
        >
          <div className="font-mono text-[11px] text-text-3">{fmtSimTime(hover, clockStart)}</div>
          {'occupancy' in hv ? (
            <div className="font-mono text-[14px] text-text-1">
              {nf(hv.occupancy)} <span className="text-text-3">{labels.persons}</span>
            </div>
          ) : (
            <>
              <div className="font-mono text-[14px] text-sim">≈ {nf(hv.mean)}</div>
              <div className="font-mono text-[11px] text-text-3">
                80%: {nf(hv.lo80)}–{nf(hv.hi80)}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** P(occupancy ≥ threshold) at each forecast horizon. */
export function ExceedanceCurve({ curve, warn, critical, labels }: { curve: ForecastPoint[]; warn: number; critical: number; labels: { warn: string; critical: string } }) {
  const [ref, { w }] = useSize<HTMLDivElement>()
  const hgt = 120
  const m = { l: 34, r: 10, t: 10, b: 22 }
  const x = scaleLinear().domain([0, 300]).range([m.l, w - m.r])
  const y = scaleLinear().domain([0, 1]).range([hgt - m.b, m.t])
  const p = (thr: number) =>
    curve.map((c) => {
      const sd = Math.max((c.hi95 - c.lo95) / (2 * 1.96), 1e-6)
      return { h: c.h, p: 1 - normCdf((thr - c.mean) / sd) }
    })
  const mk = (pts: { h: number; p: number }[]) =>
    line<{ h: number; p: number }>()
      .x((d) => x(d.h))
      .y((d) => y(d.p))
      .curve(curveMonotoneX)(pts) ?? ''
  return (
    <div ref={ref} className="w-full">
      <svg width={w} height={hgt} className="block">
        {[0, 0.5, 1].map((v) => (
          <g key={v}>
            <line x1={m.l} x2={w - m.r} y1={y(v)} y2={y(v)} stroke="var(--line-1)" />
            <text x={m.l - 6} y={y(v) + 3.5} textAnchor="end" className="font-mono text-[10px]" fill="var(--text-3)">
              {Math.round(v * 100)}%
            </text>
          </g>
        ))}
        <line x1={x(120)} x2={x(120)} y1={m.t} y2={hgt - m.b} stroke="var(--line-2)" strokeDasharray="2 3" />
        {curve.length > 0 && (
          <>
            <path d={mk(p(warn))} fill="none" stroke="var(--warning)" strokeWidth={1.8} />
            <path d={mk(p(critical))} fill="none" stroke="var(--critical)" strokeWidth={1.8} />
          </>
        )}
        {[0, 60, 120, 180, 240, 300].map((hh) => (
          <text key={hh} x={x(hh)} y={hgt - 6} textAnchor="middle" className="font-mono text-[10px]" fill="var(--text-3)">
            {hh === 0 ? '0' : `+${hh}s`}
          </text>
        ))}
      </svg>
      <div className="mt-1 flex gap-4 text-[11.5px] text-text-3">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-3 rounded bg-warning" />
          {labels.warn}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-3 rounded bg-critical" />
          {labels.critical}
        </span>
      </div>
    </div>
  )
}

/**
 * Blind evaluation: each recorded forecast plotted at its target time with
 * its 80% band, against the observation that arrived later.
 */
export function EvalChart({
  pairs,
  clockStart,
  labels,
}: {
  pairs: { madeAt: number; h: number; predicted: number; lo80: number; hi80: number; actual: number }[]
  clockStart: number
  labels: { predicted: string; actual: string }
}) {
  const [ref, { w }] = useSize<HTMLDivElement>()
  const hgt = 200
  const m = { l: 46, r: 12, t: 12, b: 26 }
  const pts = pairs.map((p) => ({ ...p, target: p.madeAt + p.h })).sort((a, b) => a.target - b.target)
  const t0 = pts[0]?.target ?? 0
  const t1 = pts[pts.length - 1]?.target ?? 1
  const x = scaleLinear().domain([t0, Math.max(t1, t0 + 1)]).range([m.l, w - m.r])
  const yMax = Math.max(10, ...pts.map((p) => Math.max(p.hi80, p.actual))) * 1.08
  const y = scaleLinear().domain([0, yMax]).range([hgt - m.b, m.t]).nice()
  type P = (typeof pts)[number]
  const bandPath = area<P>()
    .x((p) => x(p.target))
    .y0((p) => y(p.lo80))
    .y1((p) => y(p.hi80))
    .curve(curveMonotoneX)(pts)
  const predLine = line<P>()
    .x((p) => x(p.target))
    .y((p) => y(p.predicted))
    .curve(curveMonotoneX)(pts)
  const actLine = line<P>()
    .x((p) => x(p.target))
    .y((p) => y(p.actual))
    .curve(curveMonotoneX)(pts)
  const span = t1 - t0
  const step = span > 900 ? 300 : span > 360 ? 120 : 60
  const ticks: number[] = []
  for (let tt = Math.ceil(t0 / step) * step; tt <= t1; tt += step) ticks.push(tt)
  return (
    <div ref={ref} className="w-full">
      <svg width={w} height={hgt} className="block">
        {y.ticks(4).map((v) => (
          <g key={v}>
            <line x1={m.l} x2={w - m.r} y1={y(v)} y2={y(v)} stroke="var(--line-1)" />
            <text x={m.l - 8} y={y(v) + 3.5} textAnchor="end" className="font-mono text-[10px]" fill="var(--text-3)">
              {nf(v)}
            </text>
          </g>
        ))}
        <path d={bandPath ?? ''} fill="var(--sim)" opacity={0.16} />
        <path d={predLine ?? ''} fill="none" stroke="var(--sim)" strokeWidth={1.6} strokeDasharray="5 4" />
        <path d={actLine ?? ''} fill="none" stroke="var(--accent)" strokeWidth={1.8} />
        {ticks.map((tt) => (
          <text key={tt} x={x(tt)} y={hgt - 8} textAnchor="middle" className="font-mono text-[10px]" fill="var(--text-3)">
            {fmtSimTime(tt, clockStart).slice(0, 5)}
          </text>
        ))}
      </svg>
      <div className="mt-1 flex gap-4 text-[11.5px] text-text-3">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-3 rounded bg-accent" />
          {labels.actual}
        </span>
        <span className="flex items-center gap-1.5">
          <svg width="14" height="4">
            <line x1="0" y1="2" x2="14" y2="2" stroke="var(--sim)" strokeWidth="2" strokeDasharray="4 2" />
          </svg>
          {labels.predicted} · 80%
        </span>
      </div>
    </div>
  )
}
