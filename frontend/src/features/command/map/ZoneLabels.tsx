/**
 * HTML zone labels projected onto the map. Observed values sit in solid
 * chips, forecasts in dashed translucent chips with their 80% interval.
 * Zones with an open incident get a slow attention ring (critical only pulses).
 */
import type { Map as MlMap } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import type { networkAt } from '@/data/store'
import { useWorld } from '@/data/store'
import { useT } from '@/i18n'
import { cx } from '@/ui/primitives'
import { riskVar } from '@/ui/risk'
import { useCommand } from '../state'

type Net = ReturnType<typeof networkAt>

const fmt = (n: number) => Math.round(n).toLocaleString('en-US').replace(/,/g, ' ')

export function ZoneLabels({ map, net }: { map: MlMap; net: Net; t: number }) {
  const venue = useWorld((s) => s.venue)
  const incidents = useWorld((s) => s.incidents)
  const selection = useCommand((s) => s.selection)
  const select = useCommand((s) => s.select)
  const t = useT('command')
  const refs = useRef<Record<string, HTMLDivElement | null>>({})
  const [zoom, setZoom] = useState(map.getZoom())

  useEffect(() => {
    const place = () => {
      for (const z of venue.zones) {
        const node = refs.current[z.id]
        if (!node) continue
        const p = map.project(z.centroid)
        node.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`
      }
    }
    const onZoom = () => setZoom(map.getZoom())
    place()
    map.on('move', place)
    map.on('resize', place)
    map.on('zoomend', onZoom)
    return () => {
      map.off('move', place)
      map.off('resize', place)
      map.off('zoomend', onZoom)
    }
  })

  const detailed = zoom >= 16.4
  if (zoom < 14.6) return null
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden={false}>
      {venue.zones.map((z) => {
        const nz = net.zones.find((x) => x.zoneId === z.id)!
        const selected = selection?.kind === 'zone' && selection.id === z.id
        const inc = incidents.find((i) => i.zoneId === z.id && (i.status === 'open' || i.status === 'acknowledged') && i.resolvedAt === null)
        const color = riskVar[nz.risk]
        const pred = nz.provenance === 'predicted'
        const na = nz.provenance === 'unavailable'
        return (
          <div key={z.id} ref={(n) => void (refs.current[z.id] = n)} className="absolute top-0 left-0 will-change-transform">
            <button
              onClick={() => select({ kind: 'zone', id: z.id })}
              className={cx(
                'pointer-events-auto relative flex items-center gap-2 rounded-[14px] py-1 pr-2.5 pl-1.5 text-left transition-[box-shadow,background-color] duration-200',
                pred ? 'bg-[color-mix(in_oklab,var(--surface-1),transparent_30%)] backdrop-blur-md' : 'material-strong',
                selected && 'ring-2 ring-[color-mix(in_oklab,var(--accent),transparent_40%)]',
              )}
              style={pred ? { outline: `1.4px dashed color-mix(in oklab, ${color}, transparent 25%)`, outlineOffset: -1 } : undefined}
            >
              {inc && (
                <span
                  className={cx('absolute -inset-1 rounded-[17px] border', inc.severity === 'critical' && 'vq-attention')}
                  style={{ borderColor: inc.severity === 'critical' ? 'var(--critical)' : 'var(--warning)', opacity: 0.7 }}
                />
              )}
              <span className="grid h-6 min-w-6 place-items-center rounded-[9px] px-1" style={{ background: `color-mix(in oklab, ${color}, transparent 82%)`, color }}>
                <span className="h-2 w-2 rounded-full" style={{ background: color }} />
              </span>
              <span className="flex flex-col leading-none">
                {(detailed || selected) && <span className="mb-1 max-w-[170px] truncate text-[11px] font-[540] text-text-2">{z.name}</span>}
                {na ? (
                  <span className="text-[12px] font-[540] text-text-3">{t('legendUnavailable')}</span>
                ) : (
                  <span className="flex items-baseline gap-1.5">
                    <span className="font-mono text-[13.5px] font-[500] tracking-tight text-text-1 tabular">
                      {pred ? '≈' : ''}
                      {fmt(nz.point!.mean)}
                    </span>
                    <span className="font-mono text-[11px] text-text-3 tabular">{Math.round((nz.load ?? 0) * 100)}%</span>
                  </span>
                )}
                {pred && nz.point && (detailed || selected) && (
                  <span className="mt-1 font-mono text-[10.5px] text-text-3 tabular">
                    {fmt(nz.point.lo80)}–{fmt(nz.point.hi80)} · 80%
                  </span>
                )}
              </span>
            </button>
          </div>
        )
      })}
    </div>
  )
}
