/**
 * Time-series chart (d3 scales/shapes + SVG): observed line (solid),
 * forecast mean (dashed) with 80/95% bands, thresholds and event markers.
 * X axis is simulation seconds, labelled in simulated Tashkent clock time.
 */
import { area, curveMonotoneX, line } from 'd3-shape'
import { scaleLinear } from 'd3-scale'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { fmtSimTime } from '@/data/store'
import { cx } from '@/ui/primitives'

export interface Pt {
  t: number
  v: number
}
export interface BandPt {
  t: number
  mean: number
  lo80: number
  hi80: number
  lo95: number
  hi95: number
}
export interface Threshold {
  value: number
  label: string
  color: string
}
export interface Marker {
  t: number
  label: string
  color: string
}
export interface Series {
  id: string
  points: Pt[]
  color: string
  dashed?: boolean
  width?: number
  label?: string
}

export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, size] as const
}

const M = { top: 26, right: 16, bottom: 34, left: 52 }

export function TimeChart({
  series = [],
  band,
  bandColor = 'var(--info)',
  thresholds = [],
  markers = [],
  domain,
  yMax,
  yLabel,
  xLabel,
  height = 240,
  clockStart,
  nowT,
  className,
  legend,
  yFormat = (v: number) => String(Math.round(v)),
}: {
  series?: Series[]
  band?: BandPt[]
  bandColor?: string
  thresholds?: Threshold[]
  markers?: Marker[]
  domain?: [number, number]
  yMax?: number
  yLabel: string
  xLabel: string
  height?: number
  clockStart?: number
  nowT?: number
  className?: string
  legend?: ReactNode
  yFormat?: (v: number) => string
}) {
  const id = useId().replace(/:/g, '')
  const [ref, size] = useSize<HTMLDivElement>()
  const w = size.w
  const h = height
  const iw = Math.max(10, w - M.left - M.right)
  const ih = Math.max(10, h - M.top - M.bottom)

  const allT = [...series.flatMap((s) => s.points.map((p) => p.t)), ...(band ?? []).map((b) => b.t)]
  const t0 = domain?.[0] ?? (allT.length ? Math.min(...allT) : 0)
  const t1 = domain?.[1] ?? (allT.length ? Math.max(...allT) : 1)
  const vMax =
    yMax ??
    Math.max(
      1,
      ...series.flatMap((s) => s.points.map((p) => p.v)),
      ...(band ?? []).map((b) => b.hi95),
      ...thresholds.map((th) => th.value),
    ) * 1.08
  const x = scaleLinear().domain([t0, Math.max(t1, t0 + 1)]).range([0, iw])
  const y = scaleLinear().domain([0, vMax]).range([ih, 0]).nice(5)
  const yTicks = y.ticks(5)
  const xTicks = x.ticks(Math.max(2, Math.min(7, Math.floor(iw / 110))))

  const mk = line<Pt>()
    .x((p) => x(p.t))
    .y((p) => y(p.v))
    .curve(curveMonotoneX)
  const band95 = area<BandPt>()
    .x((p) => x(p.t))
    .y0((p) => y(p.lo95))
    .y1((p) => y(p.hi95))
    .curve(curveMonotoneX)
  const band80 = area<BandPt>()
    .x((p) => x(p.t))
    .y0((p) => y(p.lo80))
    .y1((p) => y(p.hi80))
    .curve(curveMonotoneX)
  const mean = line<BandPt>()
    .x((p) => x(p.t))
    .y((p) => y(p.mean))
    .curve(curveMonotoneX)

  return (
    <div className={cx('relative w-full', className)}>
      {legend && <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1">{legend}</div>}
      <div ref={ref} className="w-full" style={{ height: h }}>
        {w > 0 && (
          <svg width={w} height={h} role="img" aria-label={`${yLabel} / ${xLabel}`}>
            <defs>
              <clipPath id={`clip-${id}`}>
                <rect width={iw} height={ih} />
              </clipPath>
            </defs>
            <g transform={`translate(${M.left},${M.top})`}>
              {/* grid */}
              {yTicks.map((v) => (
                <g key={v}>
                  <line x1={0} x2={iw} y1={y(v)} y2={y(v)} stroke="var(--line-1)" />
                  <text x={-10} y={y(v)} dy="0.32em" textAnchor="end" fontSize={10.5} fill="var(--text-3)" fontFamily="var(--font-mono)">
                    {yFormat(v)}
                  </text>
                </g>
              ))}
              {xTicks.map((tt) => (
                <g key={tt} transform={`translate(${x(tt)},${ih})`}>
                  <line y1={0} y2={4} stroke="var(--line-3)" />
                  <text y={17} textAnchor="middle" fontSize={10.5} fill="var(--text-3)" fontFamily="var(--font-mono)">
                    {clockStart !== undefined ? fmtSimTime(tt, clockStart).slice(0, 5) + (iw > 500 ? fmtSimTime(tt, clockStart).slice(5) : '') : tt}
                  </text>
                </g>
              ))}
              <line x1={0} x2={iw} y1={ih} y2={ih} stroke="var(--line-2)" />
              <text x={-M.left + 2} y={-14} fontSize={10.5} fill="var(--text-3)" fontFamily="var(--font-ui)" fontWeight={560}>
                {yLabel}
              </text>
              <text x={iw} y={ih + 31} textAnchor="end" fontSize={10.5} fill="var(--text-3)" fontFamily="var(--font-ui)">
                {xLabel}
              </text>

              <g clipPath={`url(#clip-${id})`}>
                {/* thresholds */}
                {thresholds.map((th) => (
                  <g key={th.label}>
                    <line x1={0} x2={iw} y1={y(th.value)} y2={y(th.value)} stroke={th.color} strokeOpacity={0.7} strokeDasharray="2 4" />
                    <text x={iw - 4} y={y(th.value) - 5} textAnchor="end" fontSize={10.5} fill={th.color} fontFamily="var(--font-ui)" fontWeight={560}>
                      {th.label}
                    </text>
                  </g>
                ))}
                {/* forecast fan */}
                {band && band.length > 1 && (
                  <g>
                    <path d={band95(band) ?? ''} fill={bandColor} fillOpacity={0.09} />
                    <path d={band80(band) ?? ''} fill={bandColor} fillOpacity={0.16} />
                    <path d={mean(band) ?? ''} fill="none" stroke={bandColor} strokeWidth={1.6} strokeDasharray="5 4" />
                  </g>
                )}
                {series.map((s) => (
                  <path
                    key={s.id}
                    d={mk(s.points) ?? ''}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={s.width ?? 1.6}
                    strokeDasharray={s.dashed ? '5 4' : undefined}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                ))}
                {nowT !== undefined && nowT >= t0 && nowT <= t1 && <line x1={x(nowT)} x2={x(nowT)} y1={0} y2={ih} stroke="var(--text-3)" strokeOpacity={0.5} />}
                {markers.map((m) => (
                  <g key={`${m.label}-${m.t}`} transform={`translate(${x(m.t)},0)`}>
                    <line y1={0} y2={ih} stroke={m.color} strokeWidth={1.2} />
                    <circle cy={6} r={3.5} fill={m.color} />
                    <text x={x(m.t) > iw - 120 ? -7 : 7} y={10} textAnchor={x(m.t) > iw - 120 ? 'end' : 'start'} fontSize={10.5} fill={m.color} fontFamily="var(--font-ui)" fontWeight={600}>
                      {m.label}
                    </text>
                  </g>
                ))}
              </g>
            </g>
          </svg>
        )}
      </div>
    </div>
  )
}

export function LegendItem({ color, label, dashed, band }: { color: string; label: string; dashed?: boolean; band?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11.5px] font-[520] text-text-2">
      {band ? (
        <span className="h-2.5 w-4 rounded-[3px]" style={{ background: color, opacity: 0.3 }} />
      ) : (
        <svg width="18" height="6" aria-hidden="true">
          <line x1="1" x2="17" y1="3" y2="3" stroke={color} strokeWidth="2" strokeDasharray={dashed ? '4 3' : undefined} strokeLinecap="round" />
        </svg>
      )}
      {label}
    </span>
  )
}
