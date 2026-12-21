/** Notification center (open incidents + recent system events) and system health. */
import { useMemo, useRef, useState } from 'react'
import { translate, useT } from '@/i18n'
import { fmtSimTime, useWorld } from '@/data/store'
import { MODEL_VERSION } from '@/data/forecast'
import { useAppStore } from '@/store/app'
import type { SystemEvent } from '@/data/types'
import { Icon } from '@/ui/Icon'
import { Popover } from '@/ui/overlay'
import { Label, Pill, cx } from '@/ui/primitives'

const sevColor = { info: 'var(--info)', warning: 'var(--warning)', critical: 'var(--critical)' } as const

export function eventText(e: SystemEvent) {
  const locale = useAppStore.getState().locale
  const params = { ...e.params }
  if (e.kind === 'operator_decision' && typeof params.action === 'string') params.action = translate(locale, 'common', `decision.${params.action}`)
  return translate(locale, 'common', `event.${e.kind}`, params)
}

export function Notifications() {
  const t = useT('shell')
  const tc = useT('common')
  const incidents = useWorld((s) => s.incidents)
  const events = useWorld((s) => s.events)
  const clockStart = useWorld((s) => s.scenario.clockStart)
  const navigate = useAppStore((s) => s.navigate)
  const venue = useWorld((s) => s.venue)
  const [open, setOpen] = useState(false)
  const [seen, setSeen] = useState(0)
  const ref = useRef<HTMLButtonElement>(null)
  const openInc = incidents.filter((i) => i.status === 'open')
  const recent = useMemo(() => events.filter((e) => e.kind !== 'scenario_started').slice(-24).reverse(), [events])
  const lastId = events.length ? Number(events[events.length - 1].id.slice(3)) : 0
  const unread = events.filter((e) => Number(e.id.slice(3)) > seen && e.kind !== 'scenario_started').length
  const critical = openInc.some((i) => i.severity === 'critical')

  return (
    <>
      <button
        ref={ref}
        onClick={() => {
          setOpen((o) => !o)
          setSeen(lastId)
        }}
        className="material relative grid h-12 w-12 place-items-center rounded-[18px] text-text-2 transition-colors hover:text-text-1"
        aria-label={t('notifications')}
      >
        <Icon name="bell" size={20} />
        {openInc.length > 0 ? (
          <span
            className={cx(
              'absolute top-2 right-2 grid h-[17px] min-w-[17px] place-items-center rounded-full px-1 text-[10px] font-[700] text-white tabular',
              critical ? 'bg-critical' : 'bg-warning text-[#1a1206]',
            )}
          >
            {openInc.length}
          </span>
        ) : (
          unread > 0 && <span className="absolute top-3 right-3 h-2 w-2 rounded-full bg-info" />
        )}
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={ref} width={380}>
        <div className="flex max-h-[min(560px,80dvh)] flex-col">
          <div className="flex items-center justify-between px-4 pt-4 pb-2">
            <div className="type-section text-[16px]">{t('notifications')}</div>
            <Pill tone="sim">{tc('simMode')}</Pill>
          </div>
          <div className="overflow-y-auto px-2 pb-2">
            {openInc.length > 0 && <Label className="px-2 pt-2 pb-1">{t('openIncidents')}</Label>}
            {openInc.map((i) => {
              const z = venue.zones.find((x) => x.id === i.zoneId)
              return (
                <button
                  key={i.id}
                  onClick={() => {
                    navigate('incidents', { incidentId: i.id })
                    setOpen(false)
                  }}
                  className="flex w-full items-start gap-3 rounded-[16px] px-2.5 py-2.5 text-left hover:bg-surface-i"
                >
                  <span
                    className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-[11px]"
                    style={{ background: i.severity === 'critical' ? 'var(--critical-soft)' : 'var(--warning-soft)', color: i.severity === 'critical' ? 'var(--critical)' : 'var(--warning)' }}
                  >
                    <Icon name="alert" size={17} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13.5px] font-[560] text-text-1">{z?.name}</span>
                      <span className="font-mono text-[11.5px] text-text-3 tabular">{fmtSimTime(i.detectedAt, clockStart)}</span>
                    </span>
                    <span className="block text-[12px] text-text-3">
                      {i.id} · {tc(`risk.${i.severity}`)}
                      {i.leadTimeS ? ` · ${i.leadTimeS} s` : ''}
                    </span>
                  </span>
                </button>
              )
            })}
            <Label className="px-2 pt-3 pb-1">{t('recentEvents')}</Label>
            {recent.length === 0 && <div className="px-3 py-6 text-center type-support text-text-3">{t('noNotifications')}</div>}
            <ol className="relative ml-[22px] border-l border-line-2">
              {recent.map((e) => (
                <li key={e.id} className="relative py-1.5 pl-4">
                  <span className="absolute top-[13px] -left-[4.5px] h-2 w-2 rounded-full" style={{ background: sevColor[e.severity] }} />
                  <button
                    className="w-full rounded-[12px] px-2 py-1 text-left hover:bg-surface-i"
                    onClick={() => {
                      if (e.incidentId) navigate('incidents', { incidentId: e.incidentId })
                      else if (e.zoneId) navigate('command', { zoneId: e.zoneId })
                      setOpen(false)
                    }}
                  >
                    <span className="font-mono text-[11.5px] text-text-3 tabular">{fmtSimTime(e.t, clockStart)}</span>
                    <span className="block text-[12.5px] leading-snug text-text-2">{eventText(e)}</span>
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </Popover>
    </>
  )
}

export function HealthChip() {
  const t = useT('shell')
  const cams = useWorld((s) => s.venue.cameras)
  const step = useWorld((s) => s.evaluation.stepMs)
  const zones = useWorld((s) => s.zones)
  const mapStatus = useAppStore((s) => s.mapStatus)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  const on = cams.filter((c) => c.status === 'online').length
  const deg = cams.filter((c) => c.status === 'degraded').length
  const off = cams.filter((c) => c.status === 'offline').length
  const fresh = Math.max(0, ...Object.values(zones).map((z) => (z.obs ? z.forecast.dataAgeS : 0)))
  const ok = mapStatus !== 'unavailable' && off === 0 && deg === 0
  const color = mapStatus === 'unavailable' ? 'var(--warning)' : ok ? 'var(--accent)' : 'var(--info)'
  const rows: [string, React.ReactNode, string?][] = [
    [t('engineStep'), `p50 ${step.p50.toFixed(2)} ms · p95 ${step.p95.toFixed(2)} ms`],
    [t('cameras'), `${on} ${t('online')} · ${deg} ${t('degraded')} · ${off} ${t('offline')}`, off || deg ? 'var(--warning)' : undefined],
    [t('mapTiles'), t(mapStatus === 'ok' ? 'mapOk' : mapStatus === 'loading' ? 'mapLoading' : 'mapUnavailable'), mapStatus === 'unavailable' ? 'var(--warning)' : undefined],
    [t('freshness'), `${fresh.toFixed(0)} s`],
    [t('model'), MODEL_VERSION],
    [t('inference'), t('inferenceNa'), 'var(--text-3)'],
  ]
  return (
    <>
      <button ref={ref} onClick={() => setOpen((o) => !o)} className="material grid h-12 w-12 place-items-center rounded-[18px] text-text-2 hover:text-text-1" aria-label={t('health')}>
        <span className="relative grid place-items-center">
          <Icon name="pulse" size={20} />
          <span className="absolute -top-1 -right-1.5 h-2 w-2 rounded-full shadow-[0_0_0_2px_var(--surface-1)]" style={{ background: color }} />
        </span>
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={ref} width={360}>
        <div className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="type-section text-[16px]">{t('health')}</div>
            <Pill tone={ok ? 'accent' : 'warning'} dot>
              {ok ? t('healthOk') : t('healthDegraded')}
            </Pill>
          </div>
          <dl className="flex flex-col">
            {rows.map(([k, v, c]) => (
              <div key={k} className="flex items-baseline justify-between gap-4 border-t border-line-1 py-2.5 first:border-t-0">
                <dt className="type-support text-text-3">{k}</dt>
                <dd className="text-right font-mono text-[12px] text-text-1 tabular" style={c ? { color: c } : undefined}>
                  {v}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </Popover>
    </>
  )
}
