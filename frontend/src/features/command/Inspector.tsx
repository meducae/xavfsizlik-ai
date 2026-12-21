/** Contextual inspector for a selected zone or camera. */
import { motion } from 'motion/react'
import type { ComponentType, ReactNode } from 'react'
import { fmtSimTime, networkAt, useWorld } from '@/data/store'
import { interpolate } from '@/data/forecast'
import type { Camera, Zone } from '@/data/types'
import { useAppStore } from '@/store/app'
import { useT } from '@/i18n'
import { Icon } from '@/ui/Icon'
import { Sparkline } from '@/ui/Sparkline'
import { Button, IconButton, Label, Pill, SimBadge, cx } from '@/ui/primitives'
import { compass, confTone, riskTone, riskVar } from '@/ui/risk'
import { hLabel } from './i18n'
import { useCommand } from './state'

// ops-ui exports <CameraFeed cameraId compact t /> — picked up automatically once present.
const feedMods = import.meta.glob<{ CameraFeed?: ComponentType<{ cameraId: string; compact?: boolean; t?: number }> }>('../cameras/feed/CameraFeed.tsx', {
  eager: true,
})
const CameraFeed = Object.values(feedMods)[0]?.CameraFeed

const fmt = (n: number, d = 0) => n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/,/g, ' ')

export function Inspector({ onClose }: { onClose: () => void }) {
  const sel = useCommand((s) => s.selection)
  const venue = useWorld((s) => s.venue)
  if (!sel) return null
  if (sel.kind === 'zone') {
    const z = venue.zones.find((x) => x.id === sel.id)
    return z ? <ZoneInspector zone={z} onClose={onClose} /> : null
  }
  const c = venue.cameras.find((x) => x.id === sel.id)
  return c ? <CameraInspector cam={c} onClose={onClose} /> : null
}

function Header({ kicker, title, onClose, children }: { kicker: string; title: string; onClose: () => void; children?: ReactNode }) {
  const t = useT('command')
  return (
    <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
      <div className="min-w-0">
        <div className="type-label uppercase text-text-3">{kicker}</div>
        <h2 className="mt-1 type-section text-[20px] leading-tight text-text-1">{title}</h2>
        {children && <div className="mt-2.5 flex flex-wrap items-center gap-1.5">{children}</div>}
      </div>
      <IconButton icon="close" label={t('close')} size={36} onClick={onClose} className="-mt-1 -mr-1" />
    </div>
  )
}

function Section({ title, hint, children, className }: { title: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cx('border-t border-line-1 px-5 py-4', className)}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <Label>{title}</Label>
        {hint && <span className="text-right text-[11px] text-text-3">{hint}</span>}
      </div>
      {children}
    </section>
  )
}

function Preview({ cam }: { cam: Camera | undefined }) {
  const t = useT('command')
  const tc = useT('common')
  const navigate = useAppStore((s) => s.navigate)
  if (!cam) return null
  return (
    <div className="px-5 pb-4">
      <div className="squircle relative aspect-video overflow-hidden rounded-[var(--radius-video)] bg-surface-2 shadow-[inset_0_0_0_1px_var(--line-1)]">
        {CameraFeed && cam.status !== 'offline' ? (
          <CameraFeed cameraId={cam.id} compact />
        ) : (
          <div className="absolute inset-0 grid place-items-center">
            <div className="flex flex-col items-center gap-2 text-text-3">
              <Icon name={cam.status === 'offline' ? 'eyeOff' : 'cameras'} size={22} />
              <span className="type-support">{cam.status === 'offline' ? t('status_offline') : t('previewPending')}</span>
            </div>
          </div>
        )}
        <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-1.5">
          <span className="rounded-[8px] bg-black/55 px-1.5 py-0.5 font-mono text-[10.5px] text-white/90 backdrop-blur">{cam.id}</span>
          <span className="rounded-[8px] bg-black/55 px-1.5 py-0.5 text-[10px] font-[600] tracking-wide text-[#C9BCFF] uppercase backdrop-blur">{tc('simMode')}</span>
        </div>
      </div>
      <Button size="sm" variant="ghost" iconRight="chevronRight" className="mt-2 -ml-2" onClick={() => navigate('cameras', { cameraId: cam.id })}>
        {t('openInCameras')}
      </Button>
    </div>
  )
}

/** Horizontal capacity gauge: observed (solid) and predicted (dashed) markers. */
function CapacityGauge({ zone, obs, pred }: { zone: Zone; obs: number; pred: { mean: number; lo: number; hi: number } | null }) {
  const max = zone.capacity * 1.25
  const X = (v: number) => `${Math.min(100, (v / max) * 100)}%`
  return (
    <div className="relative mt-3 h-9">
      <div className="absolute top-3 right-0 left-0 h-2 overflow-hidden rounded-full bg-surface-2">
        <div className="absolute inset-y-0" style={{ left: X(zone.capacity * zone.warnRatio), right: `calc(100% - ${X(zone.capacity * zone.criticalRatio)})`, background: 'var(--warning-soft)' }} />
        <div className="absolute inset-y-0 right-0" style={{ left: X(zone.capacity * zone.criticalRatio), background: 'var(--critical-soft)' }} />
        <motion.div className="absolute inset-y-0 left-0 rounded-full bg-text-2" initial={false} animate={{ width: X(obs) }} transition={{ type: 'spring', stiffness: 200, damping: 30 }} />
      </div>
      {pred && (
        <>
          <motion.div
            className="absolute top-[9px] h-[14px] rounded-[6px] border border-dashed"
            style={{ borderColor: 'var(--sim)', background: 'var(--sim-soft)' }}
            initial={false}
            animate={{ left: X(pred.lo), width: `calc(${X(pred.hi)} - ${X(pred.lo)})` }}
            transition={{ type: 'spring', stiffness: 220, damping: 30 }}
          />
          <motion.div className="absolute top-[6px] h-5 w-[2px] rounded-full bg-sim" initial={false} animate={{ left: X(pred.mean) }} transition={{ type: 'spring', stiffness: 220, damping: 30 }} />
        </>
      )}
      {[zone.warnRatio, zone.criticalRatio].map((r, i) => (
        <span key={r} className="absolute top-[22px] -translate-x-1/2 font-mono text-[10px] text-text-3" style={{ left: X(zone.capacity * r) }}>
          <span className="mx-auto mb-0.5 block h-1.5 w-px" style={{ background: i ? 'var(--critical)' : 'var(--warning)' }} />
          {Math.round(r * 100)}%
        </span>
      ))}
    </div>
  )
}

function Metric({ label, value, unit, sub, tone }: { label: string; value: ReactNode; unit?: string; sub?: ReactNode; tone?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[11.5px] font-[520] text-text-3">{label}</div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="font-mono text-[17px] font-[500] tracking-tight tabular" style={{ color: tone ?? 'var(--text-1)' }}>
          {value}
        </span>
        {unit && <span className="text-[11.5px] text-text-3">{unit}</span>}
      </div>
      {sub && <div className="mt-0.5 text-[11.5px] text-text-3">{sub}</div>}
    </div>
  )
}

function ZoneInspector({ zone, onClose }: { zone: Zone; onClose: () => void }) {
  const t = useT('command')
  const tc = useT('common')
  const locale = useAppStore((s) => s.locale)
  const navigate = useAppStore((s) => s.navigate)
  const rt = useWorld((s) => s.zones[zone.id])
  const incidents = useWorld((s) => s.incidents)
  const venue = useWorld((s) => s.venue)
  const links = useWorld((s) => s.links)
  const clockStart = useWorld((s) => s.scenario.clockStart)
  const h = useCommand((s) => s.h)
  const f = rt.forecast
  const obs = rt.obs
  const refH = h > 0 ? h : 120
  const p = interpolate(f.curve, refH)
  const cam = venue.cameras.find((c) => zone.cameraIds.includes(c.id) && c.status !== 'offline') ?? venue.cameras.find((c) => zone.cameraIds.includes(c.id))
  const inc = incidents.find((i) => i.zoneId === zone.id && (i.status === 'open' || i.status === 'acknowledged') && i.resolvedAt === null)
  const hist = rt.history.slice(-600)
  const kind = t(`kind_${zone.kind}`)
  const maxEffect = Math.max(1, ...f.factors.map((x) => Math.abs(x.effect)))
  const netH = h > 0 ? networkAt(useWorld.getState(), h).zones.find((z) => z.zoneId === zone.id) : null
  const risk = netH?.risk ?? rt.risk

  if (!obs) {
    const incoming = venue.links.filter((l) => l.to === zone.id && l.from !== 'outside')
    return (
      <div>
        <Header kicker={`${kind} · ${zone.id}`} title={zone.name} onClose={onClose}>
          <Pill tone="neutral">{tc('prov.unavailable')}</Pill>
          <Pill tone="neutral">{tc('conf.insufficient')}</Pill>
        </Header>
        <Preview cam={cam} />
        <div className="mx-5 mb-4 rounded-[18px] border border-dashed border-line-3 px-4 py-3.5 type-support text-text-2">{t('noCameraZone')}</div>
        <Section title={t('incomingEstimate')} hint={tc('prov.propagated')}>
          <ul className="flex flex-col gap-2">
            {incoming.map((l) => {
              const from = venue.zones.find((z) => z.id === l.from)
              return (
                <li key={l.id} className="flex items-center justify-between gap-3 text-[13px]">
                  <span className="truncate text-text-2">{from?.name}</span>
                  <span className="font-mono text-text-1 tabular">
                    ≈ {fmt(links[l.id]?.ratePmin ?? 0)} <span className="text-text-3">{tc('unit.ppm')}</span>
                  </span>
                </li>
              )
            })}
          </ul>
          <p className="mt-3 text-[11.5px] text-text-3">{t('incomingHint')}</p>
        </Section>
      </div>
    )
  }

  const dir = compass(obs.headingDeg, locale)
  return (
    <div>
      <Header kicker={`${kind} · ${zone.id}`} title={zone.name} onClose={onClose}>
        <Pill tone={riskTone[risk]} dot>
          {tc(`risk.${risk}`)}
        </Pill>
        <Pill tone={confTone[f.confidence]}>{tc(`conf.${f.confidence}`)}</Pill>
        {h > 0 && <Pill tone="sim">{hLabel(h, locale)}</Pill>}
      </Header>
      <Preview cam={cam} />

      <Section title={t('occupancy')} hint={h > 0 ? `${tc('prov.simulated')} · ${tc('prov.predicted')} ${hLabel(h, locale)}` : tc('prov.simulated')}>
        <div className="flex items-end justify-between gap-4">
          <div className="flex items-baseline gap-1.5">
            <span className="font-display text-[34px] leading-none font-[600] tracking-[-0.03em] text-text-1 tabular">{fmt(obs.occupancy)}</span>
            <span className="text-[13px] text-text-3">
              / {fmt(zone.capacity)} {t('capacity')}
            </span>
          </div>
          {p && h > 0 && (
            <div className="text-right">
              <div className="font-mono text-[17px] text-sim tabular">≈ {fmt(p.mean)}</div>
              <div className="font-mono text-[11px] text-text-3 tabular">
                {fmt(p.lo80)}–{fmt(p.hi80)}
              </div>
            </div>
          )}
        </div>
        <CapacityGauge zone={zone} obs={obs.occupancy} pred={p && h > 0 ? { mean: p.mean, lo: p.lo80, hi: p.hi80 } : null} />
      </Section>

      <Section title={t('direction')}>
        <div className="grid grid-cols-3 gap-4">
          <Metric
            label={t('direction')}
            value={
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block" style={{ transform: `rotate(${obs.headingDeg}deg)` }}>
                  <Icon name="arrowUp" size={15} />
                </span>
                {Math.round(obs.headingDeg)}°
              </span>
            }
            sub={dir}
          />
          <Metric label={t('speed')} value={fmt(obs.speedMps, 2)} unit={tc('unit.mps')} />
          {obs.density !== null ? (
            <Metric label={t('density')} value={fmt(obs.density, 2)} unit={tc('unit.density')} tone={obs.density >= 1.8 ? 'var(--critical)' : obs.density >= 1.4 ? 'var(--warning)' : undefined} />
          ) : (
            <Metric label={t('density')} value="—" sub={t('notCalibrated')} />
          )}
          <Metric label={t('inflow')} value={fmt(obs.qIn)} unit={tc('unit.ppm')} />
          <Metric label={t('outflow')} value={fmt(obs.qOut)} unit={tc('unit.ppm')} />
          <Metric
            label={tc('factor.netFlow')}
            value={`${f.state.qNet >= 0 ? '+' : ''}${fmt(f.state.qNet)}`}
            unit={tc('unit.ppm')}
            tone={f.state.qNet > 10 ? 'var(--warning)' : undefined}
          />
        </div>
      </Section>

      <Section title={t('predictedAt', { h: hLabel(refH, locale) })} hint={f.modelVersion}>
        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
          <Metric label={t('pWarn')} value={`${Math.round(f.pWarn * 100)}%`} tone={f.pWarn >= 0.6 ? 'var(--warning)' : undefined} />
          <Metric label={t('pCritical')} value={`${Math.round(f.pCritical * 100)}%`} tone={f.pCritical >= 0.6 ? 'var(--critical)' : undefined} />
          <Metric
            label={t('timeToWarn')}
            value={f.timeToWarn === null ? '—' : f.timeToWarn === 0 ? t('reached') : hLabel(f.timeToWarn, locale)}
            sub={f.timeToWarn === null ? t('notExpected') : undefined}
          />
          <Metric
            label={t('timeToCritical')}
            value={f.timeToCritical === null ? '—' : f.timeToCritical === 0 ? t('reached') : hLabel(f.timeToCritical, locale)}
            sub={f.timeToCritical === null ? t('notExpected') : undefined}
          />
        </div>
        <ul className="mt-3 flex flex-col gap-1">
          {f.reasons.map((r) => (
            <li key={r} className="flex items-start gap-2 text-[12px] text-text-2">
              <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-text-3" />
              {tc(r)}
            </li>
          ))}
        </ul>
      </Section>

      <Section title={t('factors')} hint={t('factorsHint')}>
        <ul className="flex flex-col gap-2.5">
          {f.factors.map((fa) => {
            const w = (Math.abs(fa.effect) / maxEffect) * 50
            const pos = fa.effect >= 0
            return (
              <li key={fa.key} className="grid grid-cols-[1fr_96px_64px] items-center gap-3">
                <div className="min-w-0">
                  <div className="truncate text-[12.5px] text-text-1">{tc(fa.key)}</div>
                  <div className="font-mono text-[11px] text-text-3 tabular">
                    {fmt(fa.value, fa.unit === 'm/s' ? 2 : 0)} {fa.unit === 'p/min' ? tc('unit.ppm') : fa.unit}
                  </div>
                </div>
                <div className="relative h-1.5 rounded-full bg-surface-2">
                  <span className="absolute top-[-3px] bottom-[-3px] left-1/2 w-px bg-line-3" />
                  {fa.effect !== 0 && (
                    <motion.span
                      className="absolute inset-y-0 rounded-full"
                      style={{ background: pos ? 'var(--warning)' : 'var(--accent)', left: pos ? '50%' : undefined, right: pos ? undefined : '50%' }}
                      initial={false}
                      animate={{ width: `${w}%` }}
                      transition={{ type: 'spring', stiffness: 200, damping: 30 }}
                    />
                  )}
                </div>
                <div className="text-right font-mono text-[12px] text-text-2 tabular">{fa.effect === 0 ? '·' : `${pos ? '+' : '−'}${fmt(Math.abs(fa.effect))}`}</div>
              </li>
            )
          })}
        </ul>
      </Section>

      <Section title={t('actions')}>
        {inc ? (
          <>
            <ul className="flex flex-col gap-1.5">
              {inc.suggestedActions.map((a) => (
                <li key={a} className="flex items-center gap-2.5 rounded-[14px] bg-surface-2 px-3 py-2.5 text-[13px] text-text-1">
                  <Icon name="shield" size={16} className="shrink-0 text-text-3" />
                  {tc(a)}
                </li>
              ))}
            </ul>
            <p className="mt-2.5 text-[11.5px] text-text-3">{t('authRequired')}</p>
            <Button size="sm" variant="secondary" icon="incidents" className="mt-3" onClick={() => navigate('incidents', { incidentId: inc.id })}>
              {t('openIncident')} · {inc.id}
            </Button>
          </>
        ) : (
          <p className="type-support text-text-3">{t('actionsNone')}</p>
        )}
      </Section>

      <Section title={t('history')} hint={hist.length ? `${fmtSimTime(hist[0].t, clockStart)} – ${fmtSimTime(hist[hist.length - 1].t, clockStart)}` : undefined}>
        <Sparkline values={hist.map((o) => o.occupancy)} width={330} height={56} threshold={zone.capacity * zone.warnRatio} color={riskVar[rt.risk]} className="w-full" />
        <div className="mt-3 grid grid-cols-3 gap-3 text-[11.5px]">
          <div>
            <div className="text-text-3">{t('model')}</div>
            <div className="font-mono text-text-2">{f.modelVersion.split(' ')[1]}</div>
          </div>
          <div>
            <div className="text-text-3">{t('dataAge')}</div>
            <div className="font-mono text-text-2 tabular">{f.dataAgeS.toFixed(0)} s</div>
          </div>
          <div>
            <div className="text-text-3">{t('window')}</div>
            <div className="font-mono text-text-2 tabular">{Math.round(f.windowS / 60)} min</div>
          </div>
        </div>
      </Section>
      <div className="px-5 pt-1 pb-5">
        <SimBadge label={tc('simMode')} />
      </div>
    </div>
  )
}

function CameraInspector({ cam, onClose }: { cam: Camera; onClose: () => void }) {
  const t = useT('command')
  const tc = useT('common')
  const zone = useWorld((s) => s.venue.zones.find((z) => z.id === cam.zoneId))
  const select = useCommand((s) => s.select)
  const statusTone = cam.status === 'online' ? 'accent' : cam.status === 'degraded' ? 'warning' : 'neutral'
  const c = cam.calibration
  return (
    <div>
      <Header kicker={`${t('cameraPreview')} · ${cam.id}`} title={cam.name} onClose={onClose}>
        <Pill tone={statusTone} dot>
          {t(`status_${cam.status}`)}
        </Pill>
        <Pill tone="sim">{tc('simMode')}</Pill>
      </Header>
      <Preview cam={cam} />
      <Section title={t('zoneOf')}>
        <button onClick={() => zone && select({ kind: 'zone', id: zone.id })} className="flex w-full items-center justify-between rounded-[14px] bg-surface-2 px-3 py-2.5 text-left hover:bg-surface-i">
          <span className="text-[13.5px] text-text-1">{zone?.name}</span>
          <Icon name="chevronRight" size={16} className="text-text-3" />
        </button>
      </Section>
      <Section title={t('calibration')}>
        <div className="grid grid-cols-2 gap-4">
          <Metric label={t('bearing')} value={`${cam.bearingDeg}°`} />
          <Metric label={t('fov')} value={`${cam.fovDeg}°`} />
          <Metric
            label={t('calibration')}
            value={t(c.status === 'valid' ? 'calibValid' : c.status === 'incomplete' ? 'calibIncomplete' : 'calibInvalid')}
            tone={c.status === 'valid' ? 'var(--accent)' : 'var(--warning)'}
          />
          <Metric label={t('refDistance')} value={c.reference ? `${c.reference.meters} m` : '—'} sub={c.reference ? undefined : t('notCalibrated')} />
          <Metric label={t('countLines')} value={c.lines.length} />
        </div>
        {c.issues.length > 0 && (
          <ul className="mt-3 flex flex-col gap-1">
            {c.issues.map((i) => (
              <li key={i} className="text-[12px] text-warning">
                {tc(i)}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  )
}
