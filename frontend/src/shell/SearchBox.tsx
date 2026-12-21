/** Intelligent search over zones, cameras and incidents with ⌘K focus. */
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useT } from '@/i18n'
import { useWorld } from '@/data/store'
import { useAppStore } from '@/store/app'
import { Icon, type IconName } from '@/ui/Icon'
import { cx } from '@/ui/primitives'
import { riskVar } from '@/ui/risk'

interface Result {
  key: string
  group: 'zones' | 'cameras' | 'incidents'
  icon: IconName
  title: string
  sub: string
  color: string
  run: () => void
}

const norm = (s: string) => s.toLowerCase().replace(/[‘’'ʻʼ`]/g, '').normalize('NFKD')

export function SearchBox({ compact, onDone }: { compact?: boolean; onDone?: () => void }) {
  const t = useT('shell')
  const tc = useT('common')
  const venue = useWorld((s) => s.venue)
  const zones = useWorld((s) => s.zones)
  const incidents = useWorld((s) => s.incidents)
  const navigate = useAppStore((s) => s.navigate)
  const [q, setQ] = useState('')
  const [focus, setFocus] = useState(false)
  const [sel, setSel] = useState(0)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        input.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const results = useMemo<Result[]>(() => {
    const n = norm(q.trim())
    const out: Result[] = []
    const match = (...xs: string[]) => !n || xs.some((x) => norm(x).includes(n))
    for (const z of venue.zones) {
      if (!match(z.name, z.id)) continue
      const rt = zones[z.id]
      out.push({
        key: z.id,
        group: 'zones',
        icon: 'zone',
        title: z.name,
        sub: rt?.obs ? `${rt.obs.occupancy} / ${z.capacity} · ${tc(`risk.${rt.risk}`)}` : tc('prov.unavailable'),
        color: riskVar[rt?.risk ?? 'unknown'],
        run: () => navigate('command', { zoneId: z.id }),
      })
    }
    for (const c of venue.cameras) {
      if (!match(c.name, c.id)) continue
      out.push({
        key: c.id,
        group: 'cameras',
        icon: 'cameras',
        title: `${c.id} · ${c.name}`,
        sub: t(c.status === 'online' ? 'online' : c.status === 'degraded' ? 'degraded' : 'offline'),
        color: c.status === 'online' ? 'var(--accent)' : c.status === 'degraded' ? 'var(--warning)' : 'var(--text-3)',
        run: () => navigate('command', { cameraId: c.id }),
      })
    }
    for (const i of [...incidents].reverse()) {
      const z = venue.zones.find((x) => x.id === i.zoneId)
      if (!match(i.id, z?.name ?? '')) continue
      out.push({
        key: i.id,
        group: 'incidents',
        icon: 'alert',
        title: `${i.id} · ${z?.name ?? i.zoneId}`,
        sub: tc(`risk.${i.severity}`),
        color: i.severity === 'critical' ? 'var(--critical)' : 'var(--warning)',
        run: () => navigate('incidents', { incidentId: i.id }),
      })
    }
    return out.slice(0, 12)
  }, [q, venue, zones, incidents, navigate, t, tc])

  useEffect(() => setSel(0), [q])

  const choose = (r: Result) => {
    r.run()
    setQ('')
    input.current?.blur()
    setFocus(false)
    onDone?.()
  }

  const open = focus
  const groups: Result['group'][] = ['zones', 'cameras', 'incidents']
  return (
    <div className="relative">
      <label
        className={cx(
          'material flex h-12 items-center gap-2.5 rounded-[20px] pr-2 pl-3.5 transition-[width,box-shadow] duration-300 ease-[var(--ease-out)]',
          compact ? 'w-full' : focus ? 'w-[360px]' : 'w-[280px]',
        )}
      >
        <Icon name="search" size={18} className="shrink-0 text-text-3" />
        <input
          ref={input}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => setFocus(true)}
          onBlur={() => window.setTimeout(() => setFocus(false), 120)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setSel((s) => Math.min(results.length - 1, s + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setSel((s) => Math.max(0, s - 1))
            } else if (e.key === 'Enter' && results[sel]) choose(results[sel])
            else if (e.key === 'Escape') input.current?.blur()
          }}
          placeholder={t('search')}
          className="min-w-0 flex-1 bg-transparent text-[13.5px] text-text-1 outline-none placeholder:text-text-3"
          aria-label={t('searchShort')}
          role="combobox"
          aria-expanded={open}
        />
        {!compact && (
          <kbd className="hidden h-6 items-center rounded-[8px] bg-surface-i px-1.5 font-mono text-[11px] text-text-3 lg:inline-flex">⌘K</kbd>
        )}
      </label>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            className="material-strong absolute top-[56px] left-0 z-50 max-h-[min(460px,70dvh)] w-full min-w-[320px] overflow-y-auto rounded-[22px] p-2"
            role="listbox"
          >
            {results.length === 0 && <div className="px-3 py-6 text-center type-support text-text-3">{t('noResults')}</div>}
            {groups.map((g) => {
              const rs = results.filter((r) => r.group === g)
              if (!rs.length) return null
              return (
                <div key={g} className="mb-1">
                  <div className="px-3 pt-2 pb-1 type-label uppercase text-text-3">{t(g === 'zones' ? 'groupZones' : g === 'cameras' ? 'groupCameras' : 'groupIncidents')}</div>
                  {rs.map((r) => {
                    const idx = results.indexOf(r)
                    return (
                      <button
                        key={r.key}
                        role="option"
                        aria-selected={idx === sel}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => choose(r)}
                        onMouseEnter={() => setSel(idx)}
                        className={cx('flex w-full items-center gap-3 rounded-[14px] px-3 py-2 text-left', idx === sel && 'bg-surface-i')}
                      >
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[11px] bg-surface-2" style={{ color: r.color }}>
                          <Icon name={r.icon} size={17} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.5px] font-[540] text-text-1">{r.title}</span>
                          <span className="block truncate text-[12px] text-text-3">{r.sub}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              )
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
