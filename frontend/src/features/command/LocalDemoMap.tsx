/**
 * Fallback when basemap tiles are unavailable: the same zones, links and
 * cameras drawn on a schematic plane, explicitly labelled as a local
 * demonstration environment. Operational data is unchanged.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { networkAt, useWorld } from '@/data/store'
import type { LngLat } from '@/data/types'
import { useT } from '@/i18n'
import { Icon } from '@/ui/Icon'
import { Button } from '@/ui/primitives'
import { riskVar } from '@/ui/risk'
import { useCommand } from './state'

export function LocalDemoMap({ h, onRetry, banner = true }: { h: number; onRetry?: () => void; banner?: boolean }) {
  const t = useT('command')
  const version = useWorld((s) => s.version)
  const venue = useWorld((s) => s.venue)
  const selection = useCommand((s) => s.selection)
  const select = useCommand((s) => s.select)
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 1200, h: 800 })
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    if (box.current) ro.observe(box.current)
    return () => ro.disconnect()
  }, [])
  const net = useMemo(() => networkAt(useWorld.getState(), h), [version, h]) // eslint-disable-line react-hooks/exhaustive-deps

  const proj = useMemo(() => {
    const pts: LngLat[] = [...venue.zones.flatMap((z) => z.polygon), ...venue.cameras.map((c) => c.location), ...venue.links.flatMap((l) => l.path)]
    const lat0 = venue.center[1]
    const kx = Math.cos((lat0 * Math.PI) / 180)
    const xs = pts.map((p) => p[0] * kx)
    const ys = pts.map((p) => p[1])
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    const pad = 120
    const s = Math.min((size.w - pad * 2) / (x1 - x0), (size.h - pad * 2) / (y1 - y0))
    const ox = (size.w - (x1 - x0) * s) / 2
    const oy = (size.h - (y1 - y0) * s) / 2
    return (p: LngLat) => [ox + (p[0] * kx - x0) * s, size.h - (oy + (p[1] - y0) * s)] as const
  }, [venue, size])

  const path = (pts: LngLat[], close = true) => pts.map((p, i) => `${i ? 'L' : 'M'}${proj(p).join(' ')}`).join(' ') + (close ? ' Z' : '')

  return (
    <div ref={box} className="absolute inset-0 bg-map">
      <svg width={size.w} height={size.h} className="absolute inset-0" onClick={() => select(null)}>
        <defs>
          <pattern id="vq-dots" width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="1" fill="var(--line-2)" />
          </pattern>
          <pattern id="vq-hatch-svg" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="8" stroke="var(--line-3)" strokeWidth="1.5" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#vq-dots)" />
        {venue.links.map((l) => {
          const f = net.flows.find((x) => x.linkId === l.id)
          if (!f || l.path.length < 2 || f.ratePmin < 1) return null
          const col = f.saturation >= 0.92 ? 'var(--critical)' : f.saturation >= 0.75 ? 'var(--warning)' : 'var(--text-3)'
          return (
            <path
              key={l.id}
              d={path(l.path, false)}
              fill="none"
              stroke={col}
              strokeWidth={1 + Math.min(6, f.ratePmin / 40)}
              strokeLinecap="round"
              strokeDasharray="2 9"
              className="vq-flow-dash"
              opacity={0.7}
            />
          )
        })}
        {venue.zones.map((z) => {
          const nz = net.zones.find((x) => x.zoneId === z.id)!
          const col = riskVar[nz.risk]
          const sel = selection?.kind === 'zone' && selection.id === z.id
          const na = nz.provenance === 'unavailable'
          return (
            <g
              key={z.id}
              className="cursor-pointer"
              onClick={(e) => {
                e.stopPropagation()
                select({ kind: 'zone', id: z.id })
              }}
            >
              <path
                d={path(z.polygon)}
                fill={na ? 'url(#vq-hatch-svg)' : col}
                fillOpacity={na ? 1 : nz.provenance === 'predicted' ? 0.12 : 0.18}
                stroke={col}
                strokeWidth={sel ? 2.6 : 1.5}
                strokeDasharray={nz.provenance === 'predicted' ? '7 5' : na ? '2 4' : undefined}
              />
              <text x={proj(z.centroid)[0]} y={proj(z.centroid)[1]} textAnchor="middle" className="fill-text-2 text-[11px] font-[540]">
                {z.name}
              </text>
              {nz.point && (
                <text x={proj(z.centroid)[0]} y={proj(z.centroid)[1] + 16} textAnchor="middle" className="fill-text-1 font-mono text-[12px]">
                  {nz.provenance === 'predicted' ? '≈' : ''}
                  {Math.round(nz.point.mean)}
                </text>
              )}
            </g>
          )
        })}
        {venue.cameras.map((c) => {
          const [x, y] = proj(c.location)
          const col = c.status === 'online' ? 'var(--accent)' : c.status === 'degraded' ? 'var(--warning)' : 'var(--text-3)'
          return (
            <circle
              key={c.id}
              cx={x}
              cy={y}
              r={selection?.kind === 'camera' && selection.id === c.id ? 7 : 5}
              fill="var(--surface-1)"
              stroke={col}
              strokeWidth={2.2}
              className="cursor-pointer"
              onClick={(e) => {
                e.stopPropagation()
                select({ kind: 'camera', id: c.id })
              }}
            />
          )
        })}
      </svg>
      {banner && (
        <div className="pointer-events-none absolute inset-x-0 top-[calc(var(--shell-top)+8px)] z-10 flex justify-center px-4">
          <div className="material-strong pointer-events-auto flex max-w-[620px] items-start gap-3 rounded-[22px] px-4 py-3">
            <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-[11px] bg-warning-soft text-warning">
              <Icon name="globe" size={17} />
            </span>
            <div className="min-w-0">
              <div className="type-card text-text-1">
                {t('mapUnavailable')} · <span className="text-warning">{t('localEnv')}</span>
              </div>
              <div className="type-support text-text-3">{t('localEnvHint')}</div>
            </div>
            {onRetry && (
              <Button size="sm" icon="reset" onClick={onRetry}>
                {t('retry')}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
