/** Side panels: Scenario A configuration and the A/B comparison. */
import { extent, max as d3max } from 'd3-array'
import { scaleLinear } from 'd3-scale'
import { line as d3line } from 'd3-shape'
import { motion } from 'motion/react'
import { useMemo } from 'react'
import { useT } from '@/i18n'
import { can, useAppStore } from '@/store/app'
import { useWorld } from '@/data/store'
import { Button, Pill, cx } from '@/ui/primitives'
import { Icon } from '@/ui/Icon'
import { INTERVENTIONS } from '@/sim/interventions'
import { delta } from '@/sim/metrics'
import { EXIT_IDS, VENUE } from '@/sim/venue'
import type { DetailedMetrics } from '@/sim/types'
import { runtime } from '../runtime'
import { configB, useTwin } from '../store'
import { Section, Slider, Switch } from './controls'

export const fmtS = (s: number) => {
  const m = Math.floor(s / 60)
  const r = Math.round(s % 60)
  return `${m}:${String(r).padStart(2, '0')}`
}

// --- Scenario A -------------------------------------------------------------------------
export function ScenarioPanel() {
  const t = useT('twin')
  const config = useTwin((s) => s.config)
  const setConfig = useTwin((s) => s.setConfig)
  const seed = useTwin((s) => s.seed)
  const setSeed = useTwin((s) => s.setSeed)
  const liveSource = useTwin((s) => s.liveSource)
  const role = useAppStore((s) => s.user?.role)
  const logAudit = useAppStore((s) => s.logAudit)
  const editable = can(role, 'decide')
  const zones = useWorld((s) => s.zones)
  const venueZones = useWorld((s) => s.venue.zones)
  const live = useMemo(() => {
    const z = venueZones.find((v) => v.id === 'Z-AMT') ?? venueZones[0]
    const o = z ? zones[z.id]?.obs : null
    return z && o ? { zoneName: z.name, qIn: Math.round(o.qIn) } : null
  }, [zones, venueZones])
  const wsum = EXIT_IDS.filter((e) => config.exits[e]).reduce((a, e) => a + config.routeWeights[e], 0) || 1

  return (
    <div>
      {!editable && <div className="type-support mx-5 mt-4 rounded-[14px] bg-surface-2 px-3 py-2 text-text-3">{t('noPermission')}</div>}
      <Section title={t('inflow')}>
        <Slider label={t('inflowRate')} value={config.inflowPmin} min={60} max={900} step={10} disabled={!editable} onChange={(v) => setConfig((c) => void (c.inflowPmin = v))} format={(v) => `${v} kishi/daq`} />
        <Slider label={t('inflowDuration')} value={config.inflowDurationS} min={60} max={360} step={10} disabled={!editable} onChange={(v) => setConfig((c) => void (c.inflowDurationS = v))} format={fmtS} />
        <Slider
          label={t('entranceSplit')}
          value={Math.round(config.entranceSplit * 100)}
          min={0}
          max={100}
          step={5}
          disabled={!editable}
          onChange={(v) => setConfig((c) => void (c.entranceSplit = v / 100))}
          format={(v) => `${t('E1')} ${v}% · ${t('E2')} ${100 - v}%`}
        />
        <div className="rounded-[16px] bg-sim-soft px-3.5 py-3">
          <Button
            size="sm"
            variant="ghost"
            icon="flow"
            disabled={!editable || !live}
            className="-ml-2 text-sim hover:text-sim"
            onClick={() => {
              if (!live) return
              const q = Math.min(900, Math.max(60, Math.round(live.qIn / 10) * 10))
              setConfig((c) => void (c.inflowPmin = q))
              useTwin.getState().setLiveSource(live)
              logAudit('twin.seed_live_inflow', live.zoneName, `${live.qIn} p/min`)
            }}
          >
            {t('liveSeed')}
          </Button>
          <div className="type-support mt-0.5 text-text-3">
            {liveSource ? t('liveSeedApplied', { zone: liveSource.zoneName }) : live ? t('liveSeedHint', { zone: live.zoneName, q: live.qIn }) : t('liveSeedNone')}
          </div>
        </div>
      </Section>

      <Section title={t('exits')}>
        {VENUE.exits.map((e) => (
          <div key={e.id} className="flex items-center gap-3">
            <span className={cx('grid h-8 w-9 shrink-0 place-items-center rounded-[11px] type-mono text-[11.5px]', config.exits[e.id] ? 'bg-accent-soft text-accent' : 'bg-critical-soft text-critical')}>{e.id}</span>
            <div className="min-w-0 flex-1">
              <div className="type-support truncate font-[560] text-text-1">
                {t(e.id)} {e.reserve && <span className="ml-1 text-text-3">· {t('reserve')}</span>}
              </div>
              <div className="type-mono text-[11.5px] text-text-3">{t('exitCap', { w: e.widthM.toFixed(1), c: (e.widthM * config.exitFlowPms).toFixed(1) })}</div>
            </div>
            <Switch checked={config.exits[e.id]} disabled={!editable} label={t(e.id)} onChange={(v) => setConfig((c) => void (c.exits[e.id] = v))} />
          </div>
        ))}
      </Section>

      <Section title={t('corridors')}>
        {(['west', 'east'] as const).map((k) => (
          <div key={k} className="flex items-center justify-between gap-3">
            <span className="type-support font-[560] text-text-1">{t(`corr.${k}`)}</span>
            <div className="flex items-center gap-2.5">
              <span className={cx('type-support', config.corridors[k] ? 'text-text-3' : 'text-warning')}>{config.corridors[k] ? t('open') : t('closed')}</span>
              <Switch checked={config.corridors[k]} disabled={!editable} label={t(`corr.${k}`)} onChange={(v) => setConfig((c) => void (c.corridors[k] = v))} />
            </div>
          </div>
        ))}
      </Section>

      <Section title={t('distribution')} aside={<span className="type-support text-text-3">{t('distributionHint')}</span>}>
        <div className="flex h-2.5 overflow-hidden rounded-full bg-surface-i">
          {EXIT_IDS.filter((e) => config.exits[e]).map((e, i) => (
            <motion.div key={e} layout className="h-full" style={{ width: `${(config.routeWeights[e] / wsum) * 100}%`, background: `color-mix(in oklab, var(--accent), var(--info) ${i * 30}%)`, opacity: 1 - i * 0.12 }} />
          ))}
        </div>
        {EXIT_IDS.filter((e) => config.exits[e]).map((e) => (
          <Slider
            key={e}
            label={`${e} · ${t(e)}`}
            value={Math.round(config.routeWeights[e] * 100)}
            min={0}
            max={100}
            disabled={!editable}
            onChange={(v) => setConfig((c) => void (c.routeWeights[e] = v / 100))}
            format={() => `${Math.round((config.routeWeights[e] / wsum) * 100)}%`}
          />
        ))}
        <Slider label={t('adaptivity')} value={Math.round(config.adaptivity * 100)} min={0} max={100} step={5} disabled={!editable} onChange={(v) => setConfig((c) => void (c.adaptivity = v / 100))} format={(v) => `${v}%`} />
      </Section>

      <Section title={t('model')}>
        <Slider label={t('exitFlow')} value={config.exitFlowPms} min={0.8} max={1.8} step={0.05} disabled={!editable} onChange={(v) => setConfig((c) => void (c.exitFlowPms = v))} format={(v) => `${v.toFixed(2)} kishi/m/s`} />
        <Slider label={t('densityThr')} value={config.densityThreshold} min={1.5} max={4} step={0.25} disabled={!editable} onChange={(v) => setConfig((c) => void (c.densityThreshold = v))} format={(v) => `${v.toFixed(2)} ${t('densityUnit')}`} />
        <div className="flex items-center justify-between gap-3">
          <span className="type-support text-text-2">{t('seed')}</span>
          <div className="flex items-center gap-2">
            <span className="type-mono text-text-1">{seed}</span>
            <Button size="sm" variant="secondary" icon="reset" disabled={!editable} onClick={() => setSeed(1 + Math.floor(Math.random() * 9999))}>
              {t('shuffle')}
            </Button>
          </div>
        </div>
      </Section>
    </div>
  )
}

// --- Comparison ---------------------------------------------------------------------------
type MetricKey = 'peakOccupancy' | 'maxQueue' | 'congestionS' | 'clearanceS' | 'meanTravelS'
const ROWS: { key: MetricKey; label: string; fmt: (v: number, m: DetailedMetrics) => string }[] = [
  { key: 'peakOccupancy', label: 'm.peak', fmt: (v) => `${Math.round(v)}` },
  { key: 'maxQueue', label: 'm.queue', fmt: (v) => `${Math.round(v)}` },
  { key: 'congestionS', label: 'm.congestion', fmt: (v) => `${Math.round(v)} s` },
  { key: 'clearanceS', label: 'm.clearance', fmt: (v, m) => `${m.cleared ? '' : '≥'}${fmtS(v)}` },
  { key: 'meanTravelS', label: 'm.travel', fmt: (v) => `${Math.round(v)} s` },
]

export function MetricsTable() {
  const t = useT('twin')
  const result = useTwin((s) => s.result)
  const progress = useTwin((s) => s.progress)
  const seed = useTwin((s) => s.seed)
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="type-support text-text-3">{progress !== null ? t('computing', { p: Math.round(progress * 100) }) : result ? t('computeTime', { ms: Math.round(result.computeMs), seed }) : ''}</span>
      </div>
      {progress !== null && (
        <div className="mb-3 h-1 overflow-hidden rounded-full bg-surface-i">
          <motion.div className="h-full rounded-full bg-accent" animate={{ width: `${Math.round(progress * 100)}%` }} transition={{ duration: 0.2 }} />
        </div>
      )}
      <div className={cx('overflow-hidden rounded-[18px] bg-surface-2 shadow-[inset_0_0_0_1px_var(--line-1)] transition-opacity', progress !== null && 'opacity-55')}>
        <div className="grid grid-cols-[1fr_58px_58px_64px] gap-2 border-b border-line-1 px-3.5 py-2 type-label uppercase text-text-3">
          <span>{t('metric')}</span>
          <span className="text-right">A</span>
          <span className="text-right text-accent">B</span>
          <span className="text-right">Δ</span>
        </div>
        {ROWS.map((r) => {
          const a = result?.a.metrics
          const b = result?.b.metrics
          const d = a && b ? delta(a[r.key], b[r.key]) : null
          const tone = d === null ? 'text-text-3' : d < -1 ? 'text-accent' : d > 1 ? 'text-critical' : 'text-text-3'
          return (
            <div key={r.key} className="grid grid-cols-[1fr_58px_58px_64px] items-baseline gap-2 border-b border-line-1 px-3.5 py-2.5 last:border-b-0">
              <span className="type-support text-text-2">{t(r.label)}</span>
              <span className="type-mono text-right text-text-2">{a ? r.fmt(a[r.key], a) : '—'}</span>
              <span className="type-mono text-right text-text-1">{b ? r.fmt(b[r.key], b) : '—'}</span>
              <span className={cx('type-mono text-right', tone)}>{d === null ? '—' : `${d > 0 ? '+' : ''}${Math.round(d)}%`}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function CompareChart({ a, b, title, inflowEnd, unit }: { a: number[]; b: number[]; title: string; inflowEnd: number; unit: string }) {
  const t = useT('twin')
  useTwin((s) => s.tick)
  const Wd = 312
  const Ht = 118
  const pad = { l: 34, r: 8, t: 10, b: 20 }
  const n = Math.max(a.length, b.length, 2)
  const x = scaleLinear().domain([0, n - 1]).range([pad.l, Wd - pad.r])
  const ymax = Math.max(1, d3max([...a, ...b]) ?? 1)
  const y = scaleLinear().domain([0, ymax]).nice(4).range([Ht - pad.b, pad.t])
  const path = (s: number[]) => d3line<number>().x((_, i) => x(i)).y((v) => y(v))(s) ?? ''
  const nowT = runtime.simA?.t ?? 0
  const [x0, x1] = extent([0, n - 1]) as [number, number]
  return (
    <figure>
      <figcaption className="mb-1.5 flex items-center justify-between gap-2">
        <span className="type-support font-[560] text-text-1">{title}</span>
        <span className="flex items-center gap-3 type-support text-text-3">
          <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 rounded bg-text-3" />A</span>
          <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 rounded bg-accent" />B</span>
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${Wd} ${Ht}`} className="w-full overflow-visible" role="img" aria-label={title}>
        {y.ticks(4).map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={Wd - pad.r} y1={y(v)} y2={y(v)} stroke="var(--line-1)" />
            <text x={pad.l - 6} y={y(v)} dy="0.32em" textAnchor="end" className="fill-text-3 font-mono text-[9.5px]">{v}</text>
          </g>
        ))}
        {inflowEnd < n && (
          <g>
            <line x1={x(inflowEnd)} x2={x(inflowEnd)} y1={pad.t} y2={Ht - pad.b} stroke="var(--info)" strokeDasharray="3 3" opacity={0.6} />
            <text x={x(inflowEnd) + 4} y={pad.t + 8} className="fill-info text-[9.5px]">{t('inflowEnds')}</text>
          </g>
        )}
        <path d={path(a)} fill="none" stroke="var(--text-3)" strokeWidth={1.6} strokeLinejoin="round" />
        <path d={path(b)} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" />
        {nowT > 0 && nowT < n && <line x1={x(nowT)} x2={x(nowT)} y1={pad.t} y2={Ht - pad.b} stroke="var(--text-2)" strokeWidth={1} opacity={0.55} />}
        {[x0, Math.round((x0 + x1) / 2), x1].map((v) => (
          <text key={v} x={x(v)} y={Ht - 5} textAnchor="middle" className="fill-text-3 font-mono text-[9.5px]">{fmtS(v)}</text>
        ))}
        <text x={2} y={pad.t - 2} className="fill-text-3 text-[9px]">{unit}</text>
      </svg>
    </figure>
  )
}

export function ComparePanel() {
  const t = useT('twin')
  const interventionId = useTwin((s) => s.interventionId)
  const setIntervention = useTwin((s) => s.setIntervention)
  const result = useTwin((s) => s.result)
  const savedAt = useTwin((s) => s.savedAt)
  const config = useTwin((s) => s.config)
  const role = useAppStore((s) => s.user?.role)
  const editable = can(role, 'decide')
  const cb = useMemo(() => configB({ config, interventionId }), [config, interventionId])
  return (
    <div>
      <Section title={t('interventions')} aside={<span className="type-support text-text-3">{t('interventionsHint')}</span>}>
        <div className="space-y-2" role="radiogroup">
          {INTERVENTIONS.map((iv) => {
            const active = iv.id === interventionId
            return (
              <button
                key={iv.id}
                role="radio"
                aria-checked={active}
                disabled={!editable}
                onClick={() => setIntervention(iv.id)}
                className={cx(
                  'relative w-full rounded-[18px] px-3.5 py-3 text-left transition-colors duration-150',
                  active ? 'bg-accent-soft shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--accent),transparent_60%)]' : 'bg-surface-2 hover:bg-surface-3 shadow-[inset_0_0_0_1px_var(--line-1)]',
                )}
              >
                <div className="flex items-center gap-2.5">
                  <span className={cx('grid h-4 w-4 shrink-0 place-items-center rounded-full', active ? 'bg-accent' : 'shadow-[inset_0_0_0_1.5px_var(--line-3)]')}>
                    {active && <span className="h-1.5 w-1.5 rounded-full bg-[var(--text-on-accent)]" />}
                  </span>
                  <span className={cx('type-support font-[580]', active ? 'text-text-1' : 'text-text-2')}>{t(iv.titleKey)}</span>
                </div>
                {active && <div className="type-support mt-1 pl-[26px] text-text-3">{t(iv.bodyKey)}</div>}
              </button>
            )
          })}
        </div>
      </Section>
      <Section title={t('results')} aside={<Pill tone="accent">{t('computed')}</Pill>}>
        <MetricsTable />
        {result && (
          <>
            <CompareChart a={result.a.series.inside} b={result.b.series.inside} title={t('occupancyChart')} inflowEnd={Math.max(config.inflowDurationS, cb.inflowDurationS)} unit="kishi" />
            <CompareChart a={result.a.series.queue} b={result.b.series.queue} title={t('queueChart')} inflowEnd={Math.max(config.inflowDurationS, cb.inflowDurationS)} unit="kishi" />
          </>
        )}
        {savedAt && (
          <div className="type-support flex items-center gap-1.5 text-accent">
            <Icon name="check" size={15} />
            {t('saved')}
          </div>
        )}
        <div className="type-support flex gap-2 rounded-[14px] bg-surface-2 px-3 py-2.5 text-text-3">
          <Icon name="shield" size={16} className="mt-0.5 shrink-0" />
          {t('whatIf')}
        </div>
      </Section>
    </div>
  )
}
