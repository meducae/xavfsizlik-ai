/** Compact history line with optional threshold. Pure SVG, no axes. */
import { area, curveMonotoneX, line } from 'd3-shape'
import { scaleLinear } from 'd3-scale'
import { useId } from 'react'

export function Sparkline({
  values,
  width = 200,
  height = 40,
  max,
  threshold,
  color = 'var(--accent)',
  className,
}: {
  values: number[]
  width?: number
  height?: number
  max?: number
  threshold?: number
  color?: string
  className?: string
}) {
  const id = useId().replace(/:/g, '')
  if (values.length < 2) return <svg width={width} height={height} className={className} />
  const hi = Math.max(max ?? 0, threshold ?? 0, ...values) * 1.06 || 1
  const x = scaleLinear().domain([0, values.length - 1]).range([1, width - 1])
  const y = scaleLinear().domain([0, hi]).range([height - 2, 2])
  const ln = line<number>()
    .x((_, i) => x(i))
    .y((v) => y(v))
    .curve(curveMonotoneX)(values)!
  const ar = area<number>()
    .x((_, i) => x(i))
    .y0(height)
    .y1((v) => y(v))
    .curve(curveMonotoneX)(values)!
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={className} preserveAspectRatio="none">
      <defs>
        <linearGradient id={`sg${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.22" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={ar} fill={`url(#sg${id})`} />
      {threshold !== undefined && (
        <line x1={0} x2={width} y1={y(threshold)} y2={y(threshold)} stroke="var(--warning)" strokeOpacity="0.55" strokeDasharray="3 3" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      )}
      <path d={ln} fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <circle cx={x(values.length - 1)} cy={y(values[values.length - 1])} r={2.4} fill={color} />
    </svg>
  )
}
