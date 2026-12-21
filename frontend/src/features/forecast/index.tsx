/**
 * Prognoz — per-zone forecast workspace: fan chart, time to threshold,
 * exceedance probabilities, factor explanation, model card and the zone's
 * blind forecast record (predictions written before outcomes were seen).
 */
import { motion } from 'motion/react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { fmtSimTime, useWorld } from '@/data/store'
import type { Zone } from '@/data/types'
import { useAppStore } from '@/store/app'
import { useT } from '@/i18n'
import { Icon } from '@/ui/Icon'
import { useIsMobile } from '@/ui/overlay'
import { EmptyState, Label, Panel, Pill, Segmented, SimBadge, cx } from '@/ui/primitives'
import { confTone, fmtDur, riskTone, riskVar } from '@/ui/risk'
import { EvalChart, ExceedanceCurve, FanChart } from './charts'
import './i18n'

const EVAL_H = [30, 60, 120, 300] as const
const nf = (n: number, d = 0) => n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/,/g, ' ')

export function ForecastWorkspace() {
  const t = useT('forecast')
  const tc = useT('common')
  const zones = useWorld((s) => s.venue.zones)
  const intent = useAppStore((s) => s.intent)
  const [zoneId, setZoneId] = useState(() => zones.find((z) => z.id === 'Z-AMT')?.id ?? zones[0].id)
  const mobile = useIsMobile()

  useEffect(() => {
    if (intent?.workspace !== 'forecast') return
    const i = useAppStore.getState().consumeIntent()
    if (i?.zoneId) setZoneId(i.zoneId)
  }, [intent])

  const zone = zones.find((z) => z.id === zoneId)!
  return (
    <div className="absolute inset-0 overflow-y-auto overscroll-contain">
      <div
        className="mx-auto flex max-w-[1440px] flex-col gap-4 px-3 pb-6 md:px-6"
        style={{ paddingLeft: mobile ? undefined : 'calc(var(--shell-left) + 12px)', paddingTop: 'calc(var(--shell-top) + 8px)', paddingBottom: 'calc(var(--shell-bottom) + 24px)' }}
      >
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="type-page text-text-1">{t('title')}</h1>
            <p className="mt-1 type-support text-text-3">{t('subtitle')}</p>
          </div>
          <SimBadge label={tc('simMode')} />
        </header>
        <ZonePicker value={zoneId} onChange={setZoneId} />
        <ZoneForecastView key={zone.id} zone={zone} />
      </div>
    </div>
  )
}

function ZonePicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const zones = useWorld((s) => s.venue.zones)
  const rts = useWorld((s) => s.zones)
  return (
    <div className="-mx-3 overflow-x-auto px-3 md:mx-0 md:px-0" role="tablist">
      <div className="flex w-max gap-2">
        {zones.map((z) => {
          const rt = rts[z.id]
          const active = z.id === value
          const na = !rt.obs
          return (
            <button
              key={z.id}
              role="tab"
              aria-selected={active}
              onClick={() => onChange(z.id)}
              className={cx(
                'relative flex h-[52px] items-center gap-3 rounded-[18px] px-3.5 text-left transition-colors duration-150',
                active ? 'text-text-1' : 'text-text-2 hover:bg-surface-i',
              )}
            >
              {active && <motion.span layoutId="fc-zone" className="absolute inset-0 rounded-[18px] bg-surface-2 shadow-[inset_0_0_0_1px_var(--line-2)]" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
              <span className="relative h-2.5 w-2.5 rounded-full" style={{ background: riskVar[rt.risk] }} />
              <span className="relative">
                <span className="block max-w-[180px] truncate text-[13px] font-[560]">{z.name}</span>
                <span className="block font-mono text-[11px] text-text-3 tabular">{na ? '—' : `${nf(rt.obs!.occupancy)} · ${Math.round((rt.load ?? 0) * 100)}%`}</span>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function Stat({ label, children, sub, tone }: { label: string; children: ReactNode; sub?: ReactNode; tone?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[11.5px] font-[520] text-text-3">{label}</div>
      <div className="mt-1 font-mono text-[22px] leading-tight font-[500] tracking-tight tabular" style={{ color: tone ?? 'var(--text-1)' }}>
        {children}
      </div>
      {sub && <div className="mt-0.5 text-[11.5px] text-text-3">{sub}</div>}
    </div>
  )
}

function ZoneForecastView({ zone }: { zone: Zone }) {
  const t = useT('forecast')
  const tc = useT('common')
  const rt = useWorld((s) => s.zones[zone.id])
  const now = useWorld((s) => s.t)
  const clockStart = useWorld((s) => s.scenario.clockStart)
  const f = rt.forecast
  const warn = zone.capacity * zone.warnRatio
  const crit = zone.capacity * zone.criticalRatio

  if (!rt.obs) {
    return (
      <Panel className="grid min-h-[360px] place-items-center p-8">
        <EmptyState icon="eyeOff" title={t('unavailable')} body={t('unavailableHint')} />
      </Panel>
    )
  }

  const ttw = f.timeToWarn
  const ttc = f.timeToCritical
  const maxEffect = Math.max(1, ...f.factors.map((x) => Math.abs(x.effect)))

  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="flex min-w-0 flex-col gap-4">
      {/* Fan chart + summary strip */}
      <Panel className="flex flex-col overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
          <div>
            <h2 className="type-section text-text-1">{t('fan')}</h2>
            <p className="mt-1 max-w-[560px] text-[12px] text-text-3">{t('fanHint')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Pill tone={riskTone[rt.risk]} dot>
              {tc(`risk.${rt.risk}`)}
            </Pill>
            <Pill tone={confTone[f.confidence]}>{tc(`conf.${f.confidence}`)}</Pill>
          </div>
        </div>
        <div className="h-[300px] px-2 pt-3 md:h-[360px]">
          <FanChart
            history={rt.history}
            curve={f.curve}
            now={now}
            capacity={zone.capacity}
            warn={warn}
            critical={crit}
            clockStart={clockStart}
            labels={{ now: t('now'), warn: t('warn'), critical: t('critical'), persons: t('persons') }}
          />
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line-1 px-5 py-4 md:grid-cols-4">
          <Stat label={t('occupancyNow')} sub={`${t('capacity')} ${nf(zone.capacity)}`}>
            {nf(rt.obs.occupancy)}
          </Stat>
          <Stat label={t('timeToWarn')} tone={ttw !== null ? 'var(--warning)' : undefined} sub={ttw === null ? t('notExpected') : ttw === 0 ? t('reached') : undefined}>
            {ttw === null ? '—' : ttw === 0 ? '0 s' : fmtDur(ttw)}
          </Stat>
          <Stat label={t('timeToCritical')} tone={ttc !== null ? 'var(--critical)' : undefined} sub={ttc === null ? t('notExpected') : ttc === 0 ? t('reached') : undefined}>
            {ttc === null ? '—' : ttc === 0 ? '0 s' : fmtDur(ttc)}
          </Stat>
          <Stat label={`P · ${t('warn')} / ${t('critical')} (120 s)`}>
            <span style={{ color: f.pWarn >= 0.6 ? 'var(--warning)' : undefined }}>{Math.round(f.pWarn * 100)}%</span>
            <span className="text-text-3"> / </span>
            <span style={{ color: f.pCritical >= 0.6 ? 'var(--critical)' : undefined }}>{Math.round(f.pCritical * 100)}%</span>
          </Stat>
        </div>
      </Panel>
      <BlindRecord zone={zone} />
      </div>

      {/* Right column: exceedance + factors + model card */}
      <div className="flex flex-col gap-4">
        <Panel className="p-5">
          <Label>{t('pCurve')}</Label>
          <p className="mt-1 mb-2 text-[11.5px] text-text-3">{t('pCurveHint')}</p>
          <ExceedanceCurve curve={f.curve} warn={warn} critical={crit} labels={{ warn: t('warn'), critical: t('critical') }} />
        </Panel>
        <Panel className="p-5">
          <Label>{t('factors')}</Label>
          <p className="mt-1 mb-3 text-[11.5px] text-text-3">{t('factorsHint')}</p>
          <ul className="flex flex-col gap-3">
            {f.factors.map((fa) => {
              const pos = fa.effect >= 0
              return (
                <li key={fa.key}>
                  <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
                    <span className="text-text-1">{tc(fa.key)}</span>
                    <span className="font-mono text-text-2 tabular">{fa.effect === 0 ? '·' : `${pos ? '+' : '−'}${nf(Math.abs(fa.effect))}`}</span>
                  </div>
                  <div className="relative mt-1.5 h-1.5 rounded-full bg-surface-2">
                    <span className="absolute top-[-3px] bottom-[-3px] left-1/2 w-px bg-line-3" />
                    <motion.span
                      className="absolute inset-y-0 rounded-full"
                      style={{ background: pos ? 'var(--warning)' : 'var(--accent)', left: pos ? '50%' : undefined, right: pos ? undefined : '50%' }}
                      initial={false}
                      animate={{ width: `${(Math.abs(fa.effect) / maxEffect) * 50}%` }}
                    />
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-text-3 tabular">
                    {nf(fa.value, fa.unit === 'm/s' ? 2 : 0)} {fa.unit === 'p/min' ? tc('unit.ppm') : fa.unit}
                  </div>
                </li>
              )
            })}
          </ul>
        </Panel>
        <ModelCard zone={zone} />
      </div>
    </div>
  )
}

function BlindRecord({ zone }: { zone: Zone }) {
  const t = useT('forecast')
  const pairsAll = useWorld((s) => s.evaluation.pairs)
  const pending = useWorld((s) => s.evaluation.pending)
  const clockStart = useWorld((s) => s.scenario.clockStart)
  const [h, setH] = useState<(typeof EVAL_H)[number]>(120)
  const pairs = useMemo(() => pairsAll.filter((p) => p.zoneId === zone.id && p.h === h), [pairsAll, zone.id, h])
  const m = useMemo(() => {
    if (!pairs.length) return null
    const err = pairs.map((p) => p.predicted - p.actual)
    const mae = err.reduce((a, e) => a + Math.abs(e), 0) / err.length
    const rmse = Math.sqrt(err.reduce((a, e) => a + e * e, 0) / err.length)
    const bias = err.reduce((a, e) => a + e, 0) / err.length
    const cov = pairs.filter((p) => p.actual >= p.lo80 && p.actual <= p.hi80).length / pairs.length
    const valid = pairs.filter((p) => p.actual > 5)
    const mape = valid.length ? (valid.reduce((a, p) => a + Math.abs(p.predicted - p.actual) / p.actual, 0) / valid.length) * 100 : null
    return { mae, rmse, bias, cov, mape }
  }, [pairs])
  const recent = pairs.slice(-6).reverse()
  return (
    <Panel className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
        <div>
          <h2 className="type-section text-text-1">{t('blind')}</h2>
          <p className="mt-1 max-w-[560px] text-[12px] text-text-3">{t('blindHint')}</p>
        </div>
        <Segmented value={h} onChange={setH} layoutId="fc-eval-h" size="sm" options={EVAL_H.map((v) => ({ value: v, label: v < 60 ? `${v} s` : `${v / 60} min` }))} />
      </div>
      {pairs.length < 2 ? (
        <div className="grid min-h-[200px] place-items-center px-5 py-8">
          <EmptyState icon="clock" title={t('noPairs')} body={t('noPairsHint', { h })} />
        </div>
      ) : (
        <>
          <div className="px-3 pt-3">
            <EvalChart pairs={pairs} clockStart={clockStart} labels={{ predicted: t('predicted'), actual: t('actual') }} />
          </div>
          <div className="grid grid-cols-3 gap-x-6 gap-y-4 border-t border-line-1 px-5 py-4 md:grid-cols-6">
            <Stat label={t('mae')}>{nf(m!.mae, 1)}</Stat>
            <Stat label={t('rmse')}>{nf(m!.rmse, 1)}</Stat>
            <Stat label={t('mape')}>{m!.mape === null ? '—' : `${nf(m!.mape, 1)}%`}</Stat>
            <Stat label={t('coverage80')} tone={Math.abs(m!.cov - 0.8) > 0.12 ? 'var(--warning)' : undefined}>
              {Math.round(m!.cov * 100)}%
            </Stat>
            <Stat label={t('bias')}>
              {m!.bias >= 0 ? '+' : '−'}
              {nf(Math.abs(m!.bias), 1)}
            </Stat>
            <Stat label="n" sub={`${pending} ${t('pending')}`}>
              {nf(pairs.length)}
            </Stat>
          </div>
          <div className="border-t border-line-1 px-5 py-3">
            <table className="w-full text-left text-[12px]">
              <thead className="text-text-3">
                <tr>
                  <th className="py-1.5 font-[520]">{t('horizon')}</th>
                  <th className="py-1.5 text-right font-[520]">{t('predicted')}</th>
                  <th className="hidden py-1.5 text-right font-[520] sm:table-cell">80%</th>
                  <th className="py-1.5 text-right font-[520]">{t('actual')}</th>
                  <th className="py-1.5 text-right font-[520]">Δ</th>
                </tr>
              </thead>
              <tbody className="font-mono tabular">
                {recent.map((p) => {
                  const inside = p.actual >= p.lo80 && p.actual <= p.hi80
                  return (
                    <tr key={`${p.madeAt}-${p.h}`} className="border-t border-line-1">
                      <td className="py-1.5 text-text-2">
                        {fmtTime(p.madeAt, clockStart)} → {fmtTime(p.madeAt + p.h, clockStart)}
                      </td>
                      <td className="py-1.5 text-right text-sim">{nf(p.predicted)}</td>
                      <td className="hidden py-1.5 text-right text-text-3 sm:table-cell">
                        {nf(p.lo80)}–{nf(p.hi80)}
                      </td>
                      <td className="py-1.5 text-right text-text-1">{nf(p.actual)}</td>
                      <td className="py-1.5 text-right">
                        <span className="inline-flex items-center gap-1" style={{ color: inside ? 'var(--accent)' : 'var(--warning)' }}>
                          <Icon name={inside ? 'check' : 'alert'} size={12} />
                          {p.predicted - p.actual >= 0 ? '+' : '−'}
                          {nf(Math.abs(p.predicted - p.actual))}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Panel>
  )
}

/** clockStart is epoch ms; delegate to the shared Tashkent-time formatter. */
function fmtTime(t: number, clockStart: number) {
  return fmtSimTime(t, clockStart)
}

function ModelCard({ zone }: { zone: Zone }) {
  const t = useT('forecast')
  const tc = useT('common')
  const f = useWorld((s) => s.zones[zone.id].forecast)
  const rows: [string, ReactNode][] = [
    [t('version'), f.modelVersion],
    [t('freshness'), `${f.dataAgeS.toFixed(0)} s`],
    [t('window'), `${Math.round(f.windowS / 60)} min`],
    [t('state'), `N ${nf(f.state.n)} · Qin ${nf(f.state.qIn)} · Qout ${nf(f.state.qOut)}`],
    [t('netFlow'), `${f.state.qNet >= 0 ? '+' : '−'}${nf(Math.abs(f.state.qNet))} ${tc('unit.ppm')}`],
  ]
  return (
    <Panel className="p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <Label>{t('model')}</Label>
        <Icon name="cpu" size={16} className="text-text-3" />
      </div>
      <dl className="flex flex-col">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-3 border-b border-line-1 py-2 text-[12.5px] last:border-0">
            <dt className="text-text-3">{k}</dt>
            <dd className="text-right font-mono text-text-1 tabular">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 rounded-[14px] bg-surface-2 px-3 py-2.5 font-mono text-[11.5px] text-text-2">{t('formula')}</div>
      <p className="mt-2 text-[11.5px] text-text-3">{t('formulaHint')}</p>
      <div className="mt-3">
        <div className="mb-1.5 text-[11.5px] text-text-3">{t('confidence')}</div>
        <Pill tone={confTone[f.confidence]}>{tc(`conf.${f.confidence}`)}</Pill>
        <ul className="mt-2 flex flex-col gap-1">
          {f.reasons.map((r) => (
            <li key={r} className="flex items-start gap-2 text-[12px] text-text-2">
              <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-text-3" />
              {tc(r)}
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  )
}
