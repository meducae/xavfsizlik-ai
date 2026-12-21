/**
 * Analytics — "Tahlil". Honest evaluation of the simulated forecaster:
 * recorded prediction-vs-outcome pairs, per-horizon error metrics, alert
 * quality, zone dynamics, flow distributions, engine health, twin results,
 * plus Markdown / JSON report export.
 */
import { median } from 'd3-array'
import { useMemo, useState, type ReactNode } from 'react'
import { MODEL_VERSION } from '@/data/forecast'
import { useWorld, fmtSimTime } from '@/data/store'
import type { EvalSummary, HorizonMetrics } from '@/data/types'
import { useT, fmtNum } from '@/i18n'
import { useAppStore } from '@/store/app'
import { Icon } from '@/ui/Icon'
import { Button, EmptyState, Label, Segmented, SimBadge, Surface, cx } from '@/ui/primitives'
import { fmtDur } from '@/ui/risk'
import { LegendItem, TimeChart, type Series } from './charts/TimeChart'
import { Histogram } from './charts/Histogram'
import './i18n'

const HORIZONS = [30, 60, 120, 300] as const
const ZONE_COLORS = ['#7ad9bf', '#8fb5ff', '#c6a8ff', '#f2c879', '#ff9db2', '#9ee3f5']

type Metrics = { peakOccupancy: number; maxQueue: number; congestionS: number; clearanceS: number }
type TwinResult = { at: number; scenarioA: { label: string }; scenarioB: { label: string }; metricsA: Metrics; metricsB: Metrics }

function readTwin(): TwinResult[] {
  try {
    const raw = localStorage.getItem('voqea.twin.results')
    const v = raw ? JSON.parse(raw) : []
    return Array.isArray(v) ? v.filter((r) => r && r.metricsA && r.metricsB) : []
  } catch {
    return []
  }
}

const pct = (v: number) => `${Math.round(v * 100)}%`

export function AnalyticsWorkspace() {
  const t = useT('analytics')
  const tc = useT('common')
  const zones = useWorld((s) => s.venue.zones)
  const [zoneId, setZoneId] = useState('Z-AMT')
  const [h, setH] = useState<number>(60)
  const zone = zones.find((z) => z.id === zoneId) ?? zones[0]

  return (
    <div className="absolute inset-0 overflow-y-auto">
      <div className="mx-auto max-w-[1480px] px-3 pt-[calc(var(--shell-top)+10px)] pb-[calc(var(--shell-bottom)+24px)] md:pr-6 md:pl-[calc(var(--shell-left)+12px)]">
        {/* header */}
        <header className="flex flex-wrap items-end gap-x-6 gap-y-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="type-page">{t('title')}</h1>
              <SimBadge label={tc('simMode')} />
            </div>
            <p className="type-support mt-1 text-text-3">{t('subtitle')}</p>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <ExportButtons />
          </div>
        </header>

        {/* controls */}
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="flex min-w-0 items-center gap-2">
            <Label className="shrink-0">{t('zone')}</Label>
            <div className="-mx-1 flex gap-1 overflow-x-auto px-1">
              {zones.map((z) => (
                <button
                  key={z.id}
                  onClick={() => setZoneId(z.id)}
                  className={cx(
                    'h-8 shrink-0 rounded-full px-3 text-[12.5px] font-[540] transition-colors',
                    z.id === zone.id ? 'bg-surface-i text-text-1 shadow-[inset_0_0_0_1px_var(--line-2)]' : 'text-text-2 hover:bg-surface-2',
                  )}
                >
                  {z.name}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Label className="shrink-0">{t('horizon')}</Label>
            <Segmented layoutId="an-h" size="sm" value={h} onChange={setH} options={HORIZONS.map((v) => ({ value: v, label: fmtDur(v) }))} />
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 lg:grid-cols-12">
          <Card className="lg:col-span-12" title={t('sec.forecast')} body={t('sec.forecastBody', { h: fmtDur(h) })}>
            <ForecastVsObserved zoneId={zone.id} h={h} />
          </Card>
          <Card className="lg:col-span-7" title={t('sec.accuracy')} body={t('sec.accuracyBody')}>
            <AccuracyTable />
          </Card>
          <Card className="lg:col-span-5" title={t('sec.alerts')}>
            <AlertQuality />
          </Card>
          <Card className="lg:col-span-8" title={t('sec.zones')} body={t('sec.zonesBody')}>
            <ZoneComparison />
          </Card>
          <Card className="lg:col-span-4" title={t('sec.flow')} body={zone.name}>
            <FlowDistributions zoneId={zone.id} />
          </Card>
          <Card className="lg:col-span-4" title={t('sec.engine')}>
            <EngineHealth />
          </Card>
          <Card className="lg:col-span-8" title={t('sec.twin')} body={t('sec.twinBody')}>
            <TwinResults />
          </Card>
        </div>
      </div>
    </div>
  )
}

function Card({ title, body, className, children }: { title: string; body?: string; className?: string; children: ReactNode }) {
  return (
    <Surface className={cx('min-w-0 p-5', className)}>
      <h2 className="type-section">{title}</h2>
      {body && <p className="type-support mt-1 max-w-[720px] text-text-3">{body}</p>}
      <div className="mt-4">{children}</div>
    </Surface>
  )
}

// --- predicted vs observed --------------------------------------------------------------
function ForecastVsObserved({ zoneId, h }: { zoneId: string; h: number }) {
  const t = useT('analytics')
  const history = useWorld((s) => s.zones[zoneId].history)
  const pairs = useWorld((s) => s.evaluation.pairs)
  const clockStart = useWorld((s) => s.scenario.clockStart)
  const zone = useWorld((s) => s.venue.zones.find((z) => z.id === zoneId))!
  const now = useWorld((s) => s.t)
  const t0 = Math.max(0, now - 900)
  const observed = useMemo(() => history.filter((o) => o.t >= t0).map((o) => ({ t: o.t, v: o.occupancy })), [history, t0])
  const band = useMemo(
    () =>
      pairs
        .filter((p) => p.zoneId === zoneId && p.h === h && p.madeAt + h >= t0)
        .map((p) => ({ t: p.madeAt + h, mean: p.predicted, lo80: p.lo80, hi80: p.hi80, lo95: p.lo95, hi95: p.hi95 }))
        .sort((a, b) => a.t - b.t),
    [pairs, zoneId, h, t0],
  )
  return (
    <TimeChart
      height={280}
      clockStart={clockStart}
      domain={[t0, now]}
      yLabel={t('yOcc')}
      xLabel={t('xTime')}
      series={[{ id: 'obs', points: observed, color: 'var(--text-1)', width: 1.6 }]}
      band={band}
      bandColor="var(--info)"
      thresholds={[
        { value: zone.capacity * zone.warnRatio, label: zone.warnRatio * 100 + '%', color: 'var(--warning)' },
        { value: zone.capacity * zone.criticalRatio, label: zone.criticalRatio * 100 + '%', color: 'var(--critical)' },
      ]}
      legend={
        <>
          <LegendItem color="var(--text-1)" label={t('observed')} />
          <LegendItem color="var(--info)" label={t('predicted', { h: fmtDur(h) })} dashed />
          <LegendItem color="var(--info)" label={t('band')} band />
        </>
      }
    />
  )
}

// --- accuracy ---------------------------------------------------------------------------
function CoverageBar({ v, nominal }: { v: number; nominal: number }) {
  const ok = Math.abs(v - nominal) <= 0.07
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-1.5 w-14 rounded-full bg-surface-3">
        <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, v * 100)}%`, background: ok ? 'var(--accent)' : 'var(--warning)' }} />
        <div className="absolute -top-0.5 h-2.5 w-px bg-text-2" style={{ left: `${nominal * 100}%` }} />
      </div>
      <span className="type-mono text-[12.5px]">{pct(v)}</span>
    </div>
  )
}

function AccuracyTable() {
  const t = useT('analytics')
  const ev = useWorld((s) => s.evaluation)
  const rows = ev.horizons
  if (!rows.some((r) => r.n > 0)) return <div className="text-[13px] text-text-3">{t('noPairs', { n: ev.pending })}</div>
  const cell = 'px-3 py-2.5 text-right'
  return (
    <div className="-mx-2 overflow-x-auto">
      <table className="w-full min-w-[560px] border-collapse text-[13px]">
        <thead>
          <tr className="text-[11px] font-[600] tracking-[0.04em] text-text-3 uppercase">
            <th className="px-3 py-2 text-left">{t('col.h')}</th>
            <th className={cell}>{t('col.n')}</th>
            <th className={cell}>{t('col.mae')}</th>
            <th className={cell}>{t('col.rmse')}</th>
            <th className={cell}>{t('col.mape')}</th>
            <th className={cell}>{t('col.bias')}</th>
            <th className="px-3 py-2 text-left">{t('col.cov80')}</th>
            <th className="px-3 py-2 text-left">{t('col.cov95')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r: HorizonMetrics) => (
            <tr key={r.h} className="border-t border-line-1">
              <td className="type-mono px-3 py-2.5 text-text-1">{fmtDur(r.h)}</td>
              <td className={cx(cell, 'type-mono text-text-2')}>{fmtNum(r.n)}</td>
              <td className={cx(cell, 'type-mono text-text-1')}>{r.n ? fmtNum(r.mae, 1) : '—'}</td>
              <td className={cx(cell, 'type-mono text-text-1')}>{r.n ? fmtNum(r.rmse, 1) : '—'}</td>
              <td className={cx(cell, 'type-mono text-text-1')}>{r.n ? `${fmtNum(r.mape * (r.mape <= 1 ? 100 : 1), 1)}%` : '—'}</td>
              <td className={cx(cell, 'type-mono text-text-1')}>{r.n ? `${r.bias > 0 ? '+' : ''}${fmtNum(r.bias, 1)}` : '—'}</td>
              <td className="px-3 py-2.5">{r.n ? <CoverageBar v={r.coverage80} nominal={0.8} /> : '—'}</td>
              <td className="px-3 py-2.5">{r.n ? <CoverageBar v={r.coverage95} nominal={0.95} /> : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 px-3 text-[11.5px] text-text-3">
        {t('pending')}: <span className="type-mono">{fmtNum(ev.pending)}</span>
      </div>
    </div>
  )
}

// --- alerts -----------------------------------------------------------------------------
function AlertQuality() {
  const t = useT('analytics')
  const a = useWorld((s) => s.evaluation.alerts)
  const precision = a.truePositive + a.falseAlerts > 0 ? a.truePositive / (a.truePositive + a.falseAlerts) : null
  const med = median(a.leadTimesS)
  const stat = (k: string, v: string, tone?: string) => (
    <div className="min-w-0">
      <div className="type-label text-text-3 uppercase">{k}</div>
      <div className="type-mono mt-1 text-[20px]" style={tone ? { color: tone } : undefined}>
        {v}
      </div>
    </div>
  )
  return (
    <div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
        {stat(t('al.total'), fmtNum(a.total))}
        {stat(t('al.tp'), fmtNum(a.truePositive), 'var(--accent)')}
        {stat(t('al.false'), fmtNum(a.falseAlerts), a.falseAlerts ? 'var(--warning)' : undefined)}
        {stat(t('al.missed'), fmtNum(a.missedCrossings), a.missedCrossings ? 'var(--critical)' : undefined)}
        {stat(t('al.precision'), precision === null ? '—' : pct(precision))}
        {stat(t('al.medianLead'), med === undefined ? '—' : fmtDur(med))}
      </div>
      <div className="mt-5">
        <div className="type-label text-text-3 uppercase">{t('sec.leadDist')}</div>
        {a.leadTimesS.length ? (
          <Histogram values={a.leadTimesS} color="var(--accent)" xLabel={t('xLead')} yLabel={t('yAlerts')} height={150} bins={8} domain={[0, Math.max(300, ...a.leadTimesS)]} />
        ) : (
          <div className="mt-2 text-[13px] text-text-3">{t('noLeads')}</div>
        )}
      </div>
    </div>
  )
}

// --- zones ------------------------------------------------------------------------------
function ZoneComparison() {
  const t = useT('analytics')
  const zones = useWorld((s) => s.venue.zones)
  const rt = useWorld((s) => s.zones)
  const clockStart = useWorld((s) => s.scenario.clockStart)
  const now = useWorld((s) => s.t)
  const series: Series[] = zones.map((z, i) => ({
    id: z.id,
    color: ZONE_COLORS[i % ZONE_COLORS.length],
    width: 1.5,
    points: rt[z.id].history.filter((_, k) => k % 5 === 0).map((o) => ({ t: o.t, v: (o.occupancy / z.capacity) * 100 })),
  }))
  const avg = (f: (z: (typeof zones)[number]) => number) => (zones.reduce((s, z) => s + f(z), 0) / zones.length) * 100
  return (
    <TimeChart
      height={260}
      clockStart={clockStart}
      domain={[Math.max(0, now - 1800), now]}
      yMax={110}
      yLabel={t('yLoad')}
      xLabel={t('xTime')}
      series={series}
      thresholds={[
        { value: avg((z) => z.warnRatio), label: `${Math.round(avg((z) => z.warnRatio))}%`, color: 'var(--warning)' },
        { value: avg((z) => z.criticalRatio), label: `${Math.round(avg((z) => z.criticalRatio))}%`, color: 'var(--critical)' },
      ]}
      legend={zones.map((z, i) => (
        <LegendItem key={z.id} color={ZONE_COLORS[i % ZONE_COLORS.length]} label={`${z.name} · ${rt[z.id].obs ? Math.round((rt[z.id].obs!.occupancy / z.capacity) * 100) + '%' : '—'}`} />
      ))}
    />
  )
}

function FlowDistributions({ zoneId }: { zoneId: string }) {
  const t = useT('analytics')
  const history = useWorld((s) => s.zones[zoneId].history)
  const qIn = history.map((o) => o.qIn)
  const qOut = history.map((o) => o.qOut)
  const hi = Math.max(10, ...qIn, ...qOut)
  return (
    <div className="space-y-3">
      <Histogram values={qIn} color="var(--info)" xLabel={t('xFlowIn')} yLabel={t('yCount')} height={150} domain={[0, hi]} />
      <Histogram values={qOut} color="var(--sim)" xLabel={t('xFlowOut')} yLabel={t('yCount')} height={150} domain={[0, hi]} />
    </div>
  )
}

// --- engine -----------------------------------------------------------------------------
function EngineHealth() {
  const t = useT('analytics')
  const tc = useT('common')
  const ev = useWorld((s) => s.evaluation)
  const scenario = useWorld((s) => s.scenario)
  const seed = useWorld((s) => s.seed)
  const now = useWorld((s) => s.t)
  const row = (k: string, v: ReactNode) => (
    <div className="flex items-baseline justify-between gap-4 border-t border-line-1 py-2.5 first:border-t-0">
      <span className="text-[13px] text-text-2">{k}</span>
      <span className="type-mono text-right text-[13px] text-text-1">{v}</span>
    </div>
  )
  return (
    <div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <div className="type-label text-text-3 uppercase">{t('stepP50')}</div>
          <div className="type-mono mt-1 text-[22px]">
            {fmtNum(ev.stepMs.p50, 2)} <span className="text-[13px] text-text-3">ms</span>
          </div>
        </div>
        <div>
          <div className="type-label text-text-3 uppercase">{t('stepP95')}</div>
          <div className="type-mono mt-1 text-[22px]">
            {fmtNum(ev.stepMs.p95, 2)} <span className="text-[13px] text-text-3">ms</span>
          </div>
        </div>
      </div>
      <div className="mt-1 text-[11.5px] text-text-3">{t('measured')}</div>
      <div className="mt-4">
        {row(t('model'), MODEL_VERSION)}
        {row(t('scenario'), tc(`scenario.${scenario.id}`))}
        {row(t('seed'), seed)}
        {row(t('simTime'), `${fmtSimTime(now, scenario.clockStart)} · ${fmtDur(now)}`)}
        {row(t('pending'), fmtNum(ev.pending))}
      </div>
    </div>
  )
}

// --- twin -------------------------------------------------------------------------------
function TwinResults() {
  const t = useT('analytics')
  const navigate = useAppStore((s) => s.navigate)
  const results = useMemo(readTwin, [])
  if (!results.length)
    return (
      <div className="flex flex-col items-center py-2">
        <EmptyState icon="twin" title={t('twinEmpty')} body={t('twinEmptyBody')} />
        <Button size="sm" variant="secondary" icon="twin" onClick={() => navigate('twin')}>
          {t('openTwin')}
        </Button>
      </div>
    )
  const keys: { k: keyof Metrics; label: string; unit: 'ppl' | 's' }[] = [
    { k: 'peakOccupancy', label: t('m.peak'), unit: 'ppl' },
    { k: 'maxQueue', label: t('m.queue'), unit: 'ppl' },
    { k: 'congestionS', label: t('m.congestion'), unit: 's' },
    { k: 'clearanceS', label: t('m.clearance'), unit: 's' },
  ]
  const fmt = (v: number, u: 'ppl' | 's') => (u === 's' ? fmtDur(v) : `${fmtNum(Math.round(v))} ${t('unitPpl')}`)
  return (
    <ul className="space-y-3">
      {[...results].reverse().slice(0, 6).map((r) => (
        <li key={r.at} className="rounded-[18px] bg-surface-2 p-4">
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className="rounded-full bg-surface-3 px-2 py-0.5 text-[11px] font-[650]">A</span>
            <span className="font-[560]">{r.scenarioA.label}</span>
            <Icon name="split" size={14} className="text-text-3" />
            <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-[650] text-accent">B</span>
            <span className="font-[560]">{r.scenarioB.label}</span>
            <span className="type-mono ml-auto text-[11.5px] text-text-3">{new Date(r.at).toLocaleString()}</span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {keys.map(({ k, label, unit }) => {
              const a = r.metricsA[k]
              const b = r.metricsB[k]
              const better = b < a
              return (
                <div key={k}>
                  <div className="text-[11.5px] text-text-3">{label}</div>
                  <div className="type-mono mt-0.5 text-[13px] text-text-2">A {fmt(a, unit)}</div>
                  <div className={cx('type-mono text-[13px]', better ? 'text-accent' : 'text-text-1')}>
                    B {fmt(b, unit)} {better && a > 0 && <span className="text-[11px]">−{Math.round((1 - b / a) * 100)}%</span>}
                  </div>
                </div>
              )
            })}
          </div>
        </li>
      ))}
    </ul>
  )
}

// --- export -----------------------------------------------------------------------------
function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function ExportButtons() {
  const t = useT('analytics')
  const tc = useT('common')
  const run = (format: 'md' | 'json') => {
    const w = useWorld.getState()
    const ev: EvalSummary = w.evaluation
    const stamp = new Date().toISOString()
    const zones = w.venue.zones.map((z) => {
      const r = w.zones[z.id]
      const peak = Math.max(0, ...r.history.map((o) => o.occupancy))
      return { id: z.id, name: z.name, capacity: z.capacity, occupancy: r.obs?.occupancy ?? null, peakOccupancy: peak, risk: r.risk }
    })
    const incidents = w.incidents.map((i) => ({
      id: i.id,
      type: i.type,
      zoneId: i.zoneId,
      severity: i.severity,
      status: i.status,
      detectedAt: fmtSimTime(i.detectedAt, w.scenario.clockStart),
      leadTimeS: i.leadTimeS,
      confidence: i.confidence,
      decisions: i.decisions.map((d) => ({ action: d.action, by: d.by, at: fmtSimTime(d.at, w.scenario.clockStart), note: d.note })),
    }))
    const base = `voqea-report-${w.scenario.id}-${Math.round(w.t)}s`
    if (format === 'json') {
      const data = {
        generatedAt: stamp,
        simulated: true,
        model: MODEL_VERSION,
        scenario: w.scenario.id,
        seed: w.seed,
        simTimeS: w.t,
        horizons: ev.horizons,
        alerts: ev.alerts,
        stepMs: ev.stepMs,
        pendingForecasts: ev.pending,
        zones,
        incidents,
        twin: readTwin(),
      }
      download(`${base}.json`, JSON.stringify(data, null, 2), 'application/json')
    } else {
      const L: string[] = []
      L.push(`# ${t('reportTitle')}`, '', `> ${t('reportNote')}`, '')
      L.push(`- ${t('scenario')}: ${tc(`scenario.${w.scenario.id}`)} (seed ${w.seed})`)
      L.push(`- ${t('simTime')}: ${fmtSimTime(w.t, w.scenario.clockStart)} (${fmtDur(w.t)})`)
      L.push(`- ${t('model')}: ${MODEL_VERSION}`, `- ${stamp}`, '')
      L.push(`## ${t('sec.accuracy')}`, '')
      L.push(`| ${t('col.h')} | ${t('col.n')} | ${t('col.mae')} | ${t('col.rmse')} | ${t('col.mape')} | ${t('col.bias')} | ${t('col.cov80')} | ${t('col.cov95')} |`)
      L.push('|---|---:|---:|---:|---:|---:|---:|---:|')
      for (const r of ev.horizons)
        L.push(`| ${fmtDur(r.h)} | ${r.n} | ${r.mae.toFixed(1)} | ${r.rmse.toFixed(1)} | ${(r.mape * (r.mape <= 1 ? 100 : 1)).toFixed(1)}% | ${r.bias.toFixed(1)} | ${pct(r.coverage80)} | ${pct(r.coverage95)} |`)
      L.push('', `## ${t('sec.alerts')}`, '')
      L.push(`- ${t('al.total')}: ${ev.alerts.total}`, `- ${t('al.tp')}: ${ev.alerts.truePositive}`, `- ${t('al.false')}: ${ev.alerts.falseAlerts}`, `- ${t('al.missed')}: ${ev.alerts.missedCrossings}`)
      const med = median(ev.alerts.leadTimesS)
      L.push(`- ${t('al.medianLead')}: ${med === undefined ? '—' : fmtDur(med)}`, '')
      L.push(`## ${t('sec.zones')}`, '', `| ID | ${t('zone')} | cap | occ | peak | risk |`, '|---|---|---:|---:|---:|---|')
      for (const z of zones) L.push(`| ${z.id} | ${z.name} | ${z.capacity} | ${z.occupancy ?? '—'} | ${z.peakOccupancy} | ${z.risk} |`)
      L.push('', '## Incidents', '', '| ID | type | zone | severity | status | detected | lead, s | decisions |', '|---|---|---|---|---|---|---:|---|')
      for (const i of incidents) L.push(`| ${i.id} | ${i.type} | ${i.zoneId} | ${i.severity} | ${i.status} | ${i.detectedAt} | ${i.leadTimeS ?? '—'} | ${i.decisions.map((d) => `${d.at} ${d.action}`).join('; ')} |`)
      L.push('', `## ${t('sec.engine')}`, '', `- ${t('stepP50')}: ${ev.stepMs.p50.toFixed(2)} ms`, `- ${t('stepP95')}: ${ev.stepMs.p95.toFixed(2)} ms`, '')
      download(`${base}.md`, L.join('\n'), 'text/markdown')
    }
    useAppStore.getState().logAudit('report.export', format.toUpperCase(), base)
  }
  return (
    <>
      <span className="type-support mr-1 text-text-3">{t('export')}</span>
      <Button size="sm" variant="secondary" icon="download" onClick={() => run('md')}>
        {t('exportMd')}
      </Button>
      <Button size="sm" variant="secondary" icon="download" onClick={() => run('json')}>
        {t('exportJson')}
      </Button>
    </>
  )
}
