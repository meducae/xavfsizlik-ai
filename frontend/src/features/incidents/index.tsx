/**
 * Incident Center — "Hodisalar". Case list + investigation file: evidence
 * (recorded forecast vs what actually happened), the real system event
 * timeline, related camera segments and human decisions.
 */
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { useWorld, fmtSimTime } from '@/data/store'
import type { DecisionAction, Incident, SystemEvent, Zone } from '@/data/types'
import { useT, fmtNum } from '@/i18n'
import { useAppStore, can } from '@/store/app'
import { Icon } from '@/ui/Icon'
import { Button, EmptyState, Label, Pill, Segmented, Surface, cx, panelSpring, spring } from '@/ui/primitives'
import { useIsMobile } from '@/ui/overlay'
import { confTone, fmtDur } from '@/ui/risk'
import { LegendItem, TimeChart } from '@/features/analytics/charts/TimeChart'
import './i18n'

type Filter = 'active' | 'all' | 'closed'
const isActive = (i: Incident) => i.status === 'open' || i.status === 'acknowledged'
const sevColor = (i: Incident) => (i.severity === 'critical' ? 'var(--critical)' : 'var(--warning)')

export function IncidentsWorkspace() {
  const t = useT('incidents')
  const mobile = useIsMobile()
  const incidents = useWorld((s) => s.incidents)
  const [filter, setFilter] = useState<Filter>('active')
  const [selected, setSelected] = useState<string | null>(null)
  const [showDetailMobile, setShowDetailMobile] = useState(false)

  useEffect(() => {
    const intent = useAppStore.getState().consumeIntent()
    if (intent?.incidentId) {
      setSelected(intent.incidentId)
      setFilter('all')
      setShowDetailMobile(true)
    }
  }, [])

  const list = useMemo(() => {
    const l = incidents.filter((i) => (filter === 'all' ? true : filter === 'active' ? isActive(i) : !isActive(i)))
    return [...l].sort((a, b) => (isActive(b) ? 1 : 0) - (isActive(a) ? 1 : 0) || (b.severity === 'critical' ? 1 : 0) - (a.severity === 'critical' ? 1 : 0) || b.detectedAt - a.detectedAt)
  }, [incidents, filter])

  const current = incidents.find((i) => i.id === selected) ?? list[0] ?? null
  // pin the case on screen so new incidents never swap it out from under the operator
  useEffect(() => {
    if (!selected && current) setSelected(current.id)
  }, [selected, current])
  const counts = { active: incidents.filter(isActive).length, all: incidents.length, closed: incidents.filter((i) => !isActive(i)).length }

  const listPanel = (
    <Surface className={cx('flex min-h-0 flex-col overflow-hidden', mobile ? 'flex-1' : 'w-[350px] shrink-0')}>
      <div className="px-5 pt-5 pb-3">
        <h1 className="type-section">{t('title')}</h1>
        <p className="type-support mt-0.5 text-text-3">{t('subtitle')}</p>
        <Segmented
          className="mt-4"
          layoutId="inc-filter"
          size="sm"
          value={filter}
          onChange={setFilter}
          options={(['active', 'all', 'closed'] as Filter[]).map((f) => ({
            value: f,
            label: (
              <span className="inline-flex items-center gap-1.5">
                {t(`filter.${f}`)}
                <span className="type-mono text-[11px] text-text-3">{counts[f]}</span>
              </span>
            ),
          }))}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {list.length === 0 ? (
          mobile ? (
            <EmptyIncidents />
          ) : (
            <div className="px-4 py-6 text-[13px] text-text-3">{t('empty')}</div>
          )
        ) : (
          <ul className="space-y-1">
            {list.map((i) => (
              <IncidentRow
                key={i.id}
                inc={i}
                active={current?.id === i.id}
                onClick={() => {
                  setSelected(i.id)
                  setShowDetailMobile(true)
                }}
              />
            ))}
          </ul>
        )}
      </div>
    </Surface>
  )

  return (
    <div
      className={cx(
        'absolute inset-0 flex gap-3',
        mobile ? 'flex-col px-3 pt-[calc(var(--shell-top)+8px)] pb-[calc(var(--shell-bottom)+12px)]' : 'pt-[calc(var(--shell-top)+6px)] pr-3 pb-3 pl-[var(--shell-left)]',
      )}
    >
      {(!mobile || !showDetailMobile) && listPanel}
      {(!mobile || showDetailMobile) && (
        <div className="min-h-0 min-w-0 flex-1">
          <AnimatePresence mode="wait" initial={false}>
            {current ? (
              <motion.div key={current.id} className="h-full" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}>
                <IncidentFile inc={current} onBack={mobile ? () => setShowDetailMobile(false) : undefined} />
              </motion.div>
            ) : (
              <Surface className="grid h-full place-items-center">
                <EmptyIncidents />
              </Surface>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  )
}

function EmptyIncidents() {
  const t = useT('incidents')
  const speed = useWorld((s) => s.speed)
  return (
    <div className="flex flex-col items-center">
      <EmptyState icon="incidents" title={t('empty')} body={t('emptyBody')} />
      {speed < 30 && (
        <Button size="sm" variant="secondary" icon="play" onClick={() => useWorld.getState().setSpeed(30)}>
          {t('speedUp')}
        </Button>
      )}
    </div>
  )
}

function IncidentRow({ inc, active, onClick }: { inc: Incident; active: boolean; onClick: () => void }) {
  const t = useT('incidents')
  const zone = useWorld((s) => s.venue.zones.find((z) => z.id === inc.zoneId))
  const clockStart = useWorld((s) => s.scenario.clockStart)
  const live = isActive(inc)
  return (
    <li>
      <button onClick={onClick} className={cx('relative flex w-full gap-3 rounded-[18px] px-3 py-3 text-left transition-colors duration-150', active ? 'text-text-1' : 'text-text-2 hover:bg-surface-2')}>
        {active && <motion.span layoutId="inc-row" transition={spring} className="absolute inset-0 rounded-[18px] bg-surface-2 shadow-[inset_0_0_0_1px_var(--line-2)]" />}
        <span className="relative mt-0.5 w-[3px] shrink-0 self-stretch rounded-full" style={{ background: live ? sevColor(inc) : 'var(--line-3)' }} />
        <span className="relative min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="type-mono text-[11.5px] text-text-3">{inc.id}</span>
            <span className="type-mono ml-auto text-[11.5px] text-text-3">{fmtSimTime(inc.detectedAt, clockStart)}</span>
          </span>
          <span className="mt-0.5 block truncate text-[14px] font-[560] text-text-1">{t(`type.${inc.type}`)}</span>
          <span className="block truncate text-[12.5px] text-text-3">{zone?.name}</span>
          <span className="mt-2 flex flex-wrap items-center gap-1.5">
            <Pill tone={inc.severity === 'critical' ? 'critical' : 'warning'}>{t(`severity.${inc.severity}`)}</Pill>
            <Pill tone={live ? 'neutral' : 'accent'}>{t(`status.${inc.status}`)}</Pill>
            {inc.leadTimeS !== null && inc.leadTimeS > 0 && (
              <span className="type-mono inline-flex items-center gap-1 text-[11.5px] text-accent">
                <Icon name="clock" size={12} />
                {fmtDur(inc.leadTimeS)}
              </span>
            )}
          </span>
        </span>
      </button>
    </li>
  )
}

// --- case file ------------------------------------------------------------------------
function IncidentFile({ inc, onBack }: { inc: Incident; onBack?: () => void }) {
  const t = useT('incidents')
  const tc = useT('common')
  const zone = useWorld((s) => s.venue.zones.find((z) => z.id === inc.zoneId))!
  const clockStart = useWorld((s) => s.scenario.clockStart)
  const now = useWorld((s) => s.t)
  const mobile = useIsMobile()

  return (
    <Surface className="flex h-full min-h-0 flex-col overflow-hidden">
      <header className="border-b border-line-1 px-6 pt-5 pb-4">
        {onBack && (
          <button onClick={onBack} className="mb-3 inline-flex items-center gap-1 text-[13px] font-[540] text-text-2">
            <Icon name="chevronRight" size={16} className="rotate-180" />
            {t('title')}
          </button>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <span className="type-mono text-text-3">{inc.id}</span>
          <Pill tone={inc.severity === 'critical' ? 'critical' : 'warning'} dot>
            {t(`severity.${inc.severity}`)}
          </Pill>
          <Pill tone={isActive(inc) ? 'neutral' : 'accent'}>{t(`status.${inc.status}`)}</Pill>
          <Pill tone={confTone[inc.confidence]}>{tc(`conf.${inc.confidence}`)}</Pill>
        </div>
        <h2 className="type-page mt-2">{t(`type.${inc.type}`)}</h2>
        <div className="type-body text-text-2">{zone.name}</div>

        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
          <Fact k={t('detected')} v={fmtSimTime(inc.detectedAt, clockStart)} sub={t('ago', { d: fmtDur(Math.max(0, now - inc.detectedAt)) })} />
          <Fact
            k={t('leadTime')}
            v={inc.type === 'threshold_crossed' ? '—' : inc.leadTimeS !== null ? fmtDur(inc.leadTimeS) : '…'}
            sub={inc.type === 'threshold_crossed' ? t('noLead') : inc.leadTimeS === null ? t('leadPending') : undefined}
            tone={inc.leadTimeS ? 'accent' : undefined}
          />
          <Fact k={t('probability')} v={`${Math.round(inc.pAtDetection * 100)}%`} />
          <Fact k={t('crossedAt')} v={inc.crossedAt !== null ? fmtSimTime(inc.crossedAt, clockStart) : t('notCrossed')} />
        </dl>
      </header>

      <div className={cx('min-h-0 flex-1 overflow-y-auto', !mobile && 'grid grid-cols-[minmax(0,1fr)_340px]')}>
        <div className="min-w-0 space-y-7 px-6 py-5">
          <Evidence inc={inc} zone={zone} />
          <Timeline inc={inc} />
        </div>
        <aside className={cx('space-y-6 px-6 py-5', !mobile && 'border-l border-line-1')}>
          <SuggestedActions inc={inc} />
          <Decisions inc={inc} />
          <RelatedCameras inc={inc} />
        </aside>
      </div>
    </Surface>
  )
}

function Fact({ k, v, sub, tone }: { k: string; v: string; sub?: string; tone?: 'accent' }) {
  return (
    <div className="min-w-0">
      <dt className="type-label text-text-3 uppercase">{k}</dt>
      <dd className={cx('type-mono mt-1 text-[16px]', tone === 'accent' ? 'text-accent' : 'text-text-1')}>{v}</dd>
      {sub && <dd className="mt-0.5 truncate text-[11.5px] text-text-3">{sub}</dd>}
    </div>
  )
}

function Evidence({ inc, zone }: { inc: Incident; zone: Zone }) {
  const t = useT('incidents')
  const history = useWorld((s) => s.zones[inc.zoneId].history)
  const clockStart = useWorld((s) => s.scenario.clockStart)
  const now = useWorld((s) => s.t)
  const before = inc.evidence.window.map((o) => ({ t: o.t, v: o.occupancy }))
  const after = history.filter((o) => o.t >= inc.detectedAt && o.t <= inc.detectedAt + 300).map((o) => ({ t: o.t, v: o.occupancy }))
  const band = inc.forecastAtDetection.map((p) => ({ t: inc.detectedAt + p.h, mean: p.mean, lo80: p.lo80, hi80: p.hi80, lo95: p.lo95, hi95: p.hi95 }))
  const t0 = before.length ? before[0].t : inc.detectedAt - 120
  const obsMax = Math.max(0, ...before.map((p) => p.v), ...after.map((p) => p.v), ...band.map((b) => b.hi80))
  const yMax = Math.max(zone.capacity * zone.criticalRatio * 1.15, obsMax * 1.08)
  const markers = [{ t: inc.detectedAt, label: t('markDetected'), color: 'var(--warning)' }]
  if (inc.crossedAt !== null && inc.crossedAt !== inc.detectedAt) markers.push({ t: inc.crossedAt, label: t('markCrossed'), color: 'var(--critical)' })
  return (
    <section>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="type-section">{t('evidence')}</h3>
      </div>
      <p className="type-support mt-1 max-w-[640px] text-text-3">{t('evidenceBody')}</p>
      <TimeChart
        className="mt-4"
        height={250}
        clockStart={clockStart}
        nowT={now}
        domain={[t0, inc.detectedAt + 300]}
        yMax={yMax}
        yLabel={t('yLabel')}
        xLabel={t('xLabel')}
        series={[
          { id: 'before', points: before, color: 'var(--text-1)', width: 1.8 },
          { id: 'after', points: after, color: 'var(--accent)', width: 1.8 },
        ]}
        band={band}
        bandColor="var(--info)"
        thresholds={[
          { value: zone.capacity * zone.warnRatio, label: t('warnThr'), color: 'var(--warning)' },
          { value: zone.capacity * zone.criticalRatio, label: t('critThr'), color: 'var(--critical)' },
        ]}
        markers={markers}
        legend={
          <>
            <LegendItem color="var(--text-1)" label={t('observedBefore')} />
            <LegendItem color="var(--accent)" label={t('observedAfter')} />
            <LegendItem color="var(--info)" label={t('forecastAt')} dashed />
            <LegendItem color="var(--info)" label={t('band')} band />
          </>
        }
      />
    </section>
  )
}

function eventText(tc: (k: string, p?: Record<string, string | number>) => string, e: SystemEvent) {
  const params = { ...e.params }
  if (e.kind === 'operator_decision' && typeof params.action === 'string') params.action = tc(`decision.${params.action}`)
  return tc(`event.${e.kind}`, params)
}

function Timeline({ inc }: { inc: Incident }) {
  const t = useT('incidents')
  const tc = useT('common')
  const events = useWorld((s) => s.events)
  const cameras = useWorld((s) => s.venue.cameras)
  const clockStart = useWorld((s) => s.scenario.clockStart)
  const navigate = useAppStore((s) => s.navigate)
  const end = inc.resolvedAt ?? Infinity
  const rows = events
    .filter((e) => e.incidentId === inc.id || (e.zoneId === inc.zoneId && e.incidentId === null && e.t >= inc.detectedAt - 180 && e.t <= end && e.kind !== 'scenario_started'))
    .sort((a, b) => a.t - b.t || a.id.localeCompare(b.id))
  const cam = cameras.find((c) => inc.cameraIds.includes(c.id) && c.status !== 'offline')
  const sev = (e: SystemEvent) => (e.severity === 'critical' ? 'var(--critical)' : e.severity === 'warning' ? 'var(--warning)' : e.kind === 'operator_decision' ? 'var(--accent)' : 'var(--info)')
  return (
    <section>
      <h3 className="type-section">{t('timeline')}</h3>
      <p className="type-support mt-1 text-text-3">{t('timelineHint')}</p>
      <ol className="relative mt-4">
        <span className="absolute top-2 bottom-2 left-[83px] w-px bg-line-2" aria-hidden="true" />
        {rows.map((e) => (
          <li key={e.id}>
            <button
              disabled={!cam}
              onClick={() => cam && navigate('cameras', { cameraId: cam.id, t: e.t })}
              className="group relative flex w-full items-start gap-4 rounded-[14px] py-2 pr-2 text-left hover:bg-surface-2 disabled:hover:bg-transparent"
            >
              <span className="type-mono w-[66px] shrink-0 pl-2 text-right text-[12.5px] text-text-2">{fmtSimTime(e.t, clockStart)}</span>
              <span className="relative mt-[5px] h-[9px] w-[9px] shrink-0 rounded-full ring-4 ring-[var(--surface-1)]" style={{ background: sev(e) }} />
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] leading-[1.45] text-text-1">{eventText(tc, e)}</span>
                {e.incidentId === null && <span className="text-[11.5px] text-text-3">{t('leadUp')}</span>}
              </span>
              {cam && <Icon name="play" size={13} className="mt-1 shrink-0 text-text-3 opacity-0 transition-opacity group-hover:opacity-100" />}
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}

function SuggestedActions({ inc }: { inc: Incident }) {
  const t = useT('incidents')
  const tc = useT('common')
  const role = useAppStore((s) => s.user?.role)
  const allowed = can(role, 'decide') && isActive(inc)
  const authorized = new Set(inc.decisions.filter((d) => d.action === 'dispatch').map((d) => d.note))
  return (
    <section>
      <Label>{t('suggested')}</Label>
      <ul className="mt-3 space-y-2">
        {inc.suggestedActions.map((k) => {
          const text = tc(k)
          const done = authorized.has(text)
          return (
            <li key={k} className="rounded-[16px] bg-surface-2 px-3.5 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-[600] tracking-[0.04em] text-text-3 uppercase">{t('recommendation')}</div>
                  <div className="mt-0.5 text-[13.5px] font-[540] text-text-1">{text}</div>
                </div>
                {done ? (
                  <Pill tone="accent">
                    <Icon name="check" size={13} /> {t('authorized')}
                  </Pill>
                ) : (
                  <Button size="sm" variant="secondary" disabled={!allowed} onClick={() => useWorld.getState().decide(inc.id, 'dispatch', text)}>
                    {t('authorize')}
                  </Button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      <p className="type-support mt-2.5 flex items-start gap-1.5 text-text-3">
        <Icon name="shield" size={14} className="mt-0.5 shrink-0" />
        {t('suggestedHint')}
      </p>
    </section>
  )
}

const ACTIONS: { id: DecisionAction; variant: 'primary' | 'secondary' | 'ghost' | 'danger' }[] = [
  { id: 'acknowledge', variant: 'primary' },
  { id: 'escalate', variant: 'danger' },
  { id: 'resolve', variant: 'secondary' },
  { id: 'dismiss', variant: 'ghost' },
]

function Decisions({ inc }: { inc: Incident }) {
  const t = useT('incidents')
  const tc = useT('common')
  const role = useAppStore((s) => s.user?.role)
  const clockStart = useWorld((s) => s.scenario.clockStart)
  const [note, setNote] = useState('')
  const allowed = can(role, 'decide')
  const active = isActive(inc)
  const enabled = (a: DecisionAction) =>
    allowed && active && !(a === 'acknowledge' && inc.status === 'acknowledged') && !(a === 'escalate' && inc.severity === 'critical')
  return (
    <section>
      <Label>{t('decision')}</Label>
      {!allowed && <div className="mt-2 rounded-[14px] bg-warning-soft px-3 py-2.5 text-[12.5px] text-warning">{t('noPermission')}</div>}
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        disabled={!allowed || !active}
        rows={2}
        maxLength={240}
        placeholder={t('notePlaceholder')}
        aria-label={t('note')}
        className="mt-3 w-full resize-none rounded-[var(--radius-input)] bg-surface-2 px-3.5 py-2.5 text-[13.5px] text-text-1 shadow-[inset_0_0_0_1px_var(--line-2)] outline-none placeholder:text-text-3 focus-visible:shadow-[inset_0_0_0_1.5px_var(--accent)] disabled:opacity-50"
      />
      <div className="mt-2 grid grid-cols-2 gap-2">
        {ACTIONS.map((a) => (
          <Button
            key={a.id}
            size="sm"
            variant={a.variant}
            disabled={!enabled(a.id)}
            onClick={() => {
              useWorld.getState().decide(inc.id, a.id, note.trim())
              setNote('')
            }}
          >
            {t(`act.${a.id}`)}
          </Button>
        ))}
      </div>
      <div className="mt-5">
        <Label>{t('history')}</Label>
        {inc.decisions.length === 0 ? (
          <div className="mt-2 text-[12.5px] text-text-3">{t('noDecisions')}</div>
        ) : (
          <ul className="mt-2 space-y-2">
            <AnimatePresence initial={false}>
              {[...inc.decisions].reverse().map((d, i) => (
                <motion.li key={`${d.at}-${d.action}-${i}`} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} transition={panelSpring} className="overflow-hidden">
                  <div className="flex items-baseline gap-2 text-[12.5px]">
                    <span className="type-mono shrink-0 text-text-3">{fmtSimTime(d.at, clockStart)}</span>
                    <span className="min-w-0">
                      <span className="block font-[560] text-text-1">{tc(`decision.${d.action}`)}</span>
                      <span className="block truncate text-[11.5px] text-text-3">{d.by}</span>
                      {d.note && <span className="mt-0.5 block text-text-2">{d.note}</span>}
                    </span>
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </div>
    </section>
  )
}

function RelatedCameras({ inc }: { inc: Incident }) {
  const t = useT('incidents')
  const allCameras = useWorld((s) => s.venue.cameras)
  const cameras = useMemo(() => allCameras.filter((c) => inc.cameraIds.includes(c.id)), [allCameras, inc.cameraIds])
  const clockStart = useWorld((s) => s.scenario.clockStart)
  const now = useWorld((s) => s.t)
  const navigate = useAppStore((s) => s.navigate)
  const tEnd = Math.min(now, inc.evidence.tEnd)
  return (
    <section>
      <Label>{t('relatedCameras')}</Label>
      <ul className="mt-3 space-y-2">
        {cameras.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-3 rounded-[16px] bg-surface-2 px-3.5 py-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="type-mono text-[12px] text-text-2">{c.id}</span>
                {c.status === 'offline' && <span className="text-[11.5px] text-text-3">{t('offline')}</span>}
              </div>
              <div className="truncate text-[13px] text-text-1">{c.name}</div>
              <div className="type-mono text-[11px] text-text-3">{t('segment', { from: fmtSimTime(inc.evidence.tStart, clockStart), to: fmtSimTime(tEnd, clockStart) })}</div>
            </div>
            <Button size="sm" variant="secondary" icon="play" disabled={c.status === 'offline'} onClick={() => navigate('cameras', { cameraId: c.id, t: inc.evidence.tStart })}>
              <span className="sr-only sm:not-sr-only">{t('openVideo')}</span>
            </Button>
          </li>
        ))}
      </ul>
      <div className="mt-2 text-[11.5px] text-text-3">{fmtNum(cameras.length)} · {t('model')}: flow-kalman</div>
    </section>
  )
}
