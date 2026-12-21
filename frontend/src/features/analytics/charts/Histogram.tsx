/** Histogram / distribution chart (d3-array bins + SVG) with labelled axes. */
import { bin, max } from 'd3-array'
import { scaleLinear } from 'd3-scale'
import { useSize } from './TimeChart'

export function Histogram({
  values,
  color,
  xLabel,
  yLabel,
  height = 170,
  bins = 16,
  domain,
}: {
  values: number[]
  color: string
  xLabel: string
  yLabel: string
  height?: number
  bins?: number
  domain?: [number, number]
}) {
  const [ref, size] = useSize<HTMLDivElement>()
  const M = { top: 22, right: 10, bottom: 32, left: 40 }
  const iw = Math.max(10, size.w - M.left - M.right)
  const ih = Math.max(10, height - M.top - M.bottom)
  const lo = domain?.[0] ?? 0
  const hi = domain?.[1] ?? Math.max(1, max(values) ?? 1)
  const x = scaleLinear().domain([lo, hi]).range([0, iw]).nice()
  const b = bin()
    .domain(x.domain() as [number, number])
    .thresholds(x.ticks(bins))(values)
  const y = scaleLinear()
    .domain([0, Math.max(1, max(b, (d) => d.length) ?? 1)])
    .range([ih, 0])
    .nice(4)
  return (
    <div ref={ref} className="w-full" style={{ height }}>
      {size.w > 0 && (
        <svg width={size.w} height={height} role="img" aria-label={`${yLabel} / ${xLabel}`}>
          <g transform={`translate(${M.left},${M.top})`}>
            {y.ticks(4).filter((v) => Number.isInteger(v)).map((v) => (
              <g key={v}>
                <line x1={0} x2={iw} y1={y(v)} y2={y(v)} stroke="var(--line-1)" />
                <text x={-8} y={y(v)} dy="0.32em" textAnchor="end" fontSize={10.5} fill="var(--text-3)" fontFamily="var(--font-mono)">
                  {v}
                </text>
              </g>
            ))}
            {b.map((d, i) => {
              const x0 = x(d.x0 ?? 0)
              const x1 = x(d.x1 ?? 0)
              return <rect key={i} x={x0 + 1} width={Math.max(0, x1 - x0 - 2)} y={y(d.length)} height={ih - y(d.length)} rx={2} fill={color} fillOpacity={0.75} />
            })}
            <line x1={0} x2={iw} y1={ih} y2={ih} stroke="var(--line-2)" />
            {x.ticks(5).map((v) => (
              <text key={v} x={x(v)} y={ih + 16} textAnchor="middle" fontSize={10.5} fill="var(--text-3)" fontFamily="var(--font-mono)">
                {v}
              </text>
            ))}
            <text x={-M.left + 2} y={-10} fontSize={10.5} fill="var(--text-3)" fontWeight={560}>
              {yLabel}
            </text>
            <text x={iw} y={ih + 30} textAnchor="end" fontSize={10.5} fill="var(--text-3)">
              {xLabel}
            </text>
          </g>
        </svg>
      )}
    </div>
  )
}
