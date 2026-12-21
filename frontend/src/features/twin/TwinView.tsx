/**
 * Digital Twin workspace: a stage with one or two synchronised 3D viewports
 * (Scenario A / Scenario B) and a side panel with the scenario controls and
 * the computed comparison.
 */
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { translate, useT } from '@/i18n'
import '@/i18n/common'
import { useAppStore } from '@/store/app'
import { IconButton, Panel, Segmented, SimBadge, cx, panelSpring } from '@/ui/primitives'
import { useIsMobile } from '@/ui/overlay'
import { Icon } from '@/ui/Icon'
import { interventionById } from '@/sim/interventions'
import { runComparison } from '@/sim/runner'
import { TWIN_RESULTS_KEY, type Metrics, type TwinResult } from '@/sim/types'
import { readPalette, type ScenePalette } from './scene/palette'
import { TwinCanvas } from './scene/TwinCanvas'
import { ComparePanel, ScenarioPanel, fmtS } from './ui/panels'
import { rangeCss } from './ui/controls'
import { rebuildLive, runtime, startLoop } from './runtime'
import { TWIN_SPEEDS, configB, useTwin, type TwinSpeed } from './store'
import './i18n'

const pick = (m: Metrics): Metrics => ({ peakOccupancy: m.peakOccupancy, maxQueue: m.maxQueue, congestionS: m.congestionS, clearanceS: m.clearanceS })

function useLiveRuntime() {
  const config = useTwin((s) => s.config)
  const interventionId = useTwin((s) => s.interventionId)
  const seed = useTwin((s) => s.seed)
  useEffect(() => startLoop(), [])
  useEffect(() => {
    const cb = configB({ config, interventionId })
    rebuildLive(config, cb, seed)
    useTwin.setState({ running: true, progress: 0, savedAt: null })
    let cancel: (() => void) | null = null
    const timer = window.setTimeout(() => {
      const job = runComparison(config, cb, seed, (f) => useTwin.setState({ progress: f }))
      cancel = job.cancel
      job.promise
        .then((res) => {
          useTwin.setState({ result: res, progress: null })
          const locale = useAppStore.getState().locale
          const entry: TwinResult = {
            at: Date.now(),
            scenarioA: { label: translate(locale, 'twin', 'scenarioA'), config, cleared: res.a.metrics.cleared },
            scenarioB: { label: translate(locale, 'twin', interventionById(interventionId).titleKey), interventionId, config: cb, cleared: res.b.metrics.cleared },
            metricsA: pick(res.a.metrics),
            metricsB: pick(res.b.metrics),
            seed,
          }
          try {
            const prev = JSON.parse(localStorage.getItem(TWIN_RESULTS_KEY) ?? '[]') as TwinResult[]
            localStorage.setItem(TWIN_RESULTS_KEY, JSON.stringify([...(Array.isArray(prev) ? prev : []), entry].slice(-30)))
            useTwin.setState({ savedAt: Date.now() })
          } catch {
            /* storage unavailable: results still shown */
          }
          useAppStore.getState().logAudit('twin.compare', `A → ${interventionId}`, `clearance ${res.a.metrics.clearanceS}s → ${res.b.metrics.clearanceS}s, seed ${seed}`)
        })
        .catch(() => undefined)
    }, 300)
    return () => {
      window.clearTimeout(timer)
      cancel?.()
    }
  }, [config, interventionId, seed])
}

function usePalette(): ScenePalette {
  const theme = useAppStore((s) => s.theme)
  const [p, setP] = useState<ScenePalette>(() => readPalette())
  useEffect(() => {
    const id = requestAnimationFrame(() => setP(readPalette()))
    return () => cancelAnimationFrame(id)
  }, [theme])
  return p
}

function ViewportOverlay({ which }: { which: 'A' | 'B' }) {
  const t = useT('twin')
  useTwin((s) => s.tick)
  const interventionId = useTwin((s) => s.interventionId)
  const sim = which === 'A' ? runtime.simA : runtime.simB
  const q = sim ? Math.max(...Object.values(sim.queueNow)) : 0
  return (
    <div className="pointer-events-none absolute top-3 left-3 flex max-w-[calc(100%-24px)] flex-wrap items-center gap-2">
      <span
        className={cx(
          'material inline-flex h-8 items-center gap-2 rounded-full pr-3.5 pl-1.5 text-[12.5px] font-[580]',
          which === 'B' ? 'text-accent' : 'text-text-1',
        )}
      >
        <span className={cx('grid h-5.5 w-5.5 place-items-center rounded-full text-[11px] font-[700]', which === 'B' ? 'bg-accent text-[var(--text-on-accent)]' : 'bg-surface-i text-text-1')}>{which}</span>
        <span className="truncate">{which === 'A' ? t('scenarioA').replace(/^A · /, '') : t(interventionById(interventionId).titleKey)}</span>
      </span>
      {sim && (
        <span className="material inline-flex h-8 items-center gap-3 rounded-full px-3.5 type-mono text-[11.5px] text-text-2">
          <span>
            <b className="font-[600] text-text-1">{sim.inside}</b> {t('inside')}
          </span>
          <span>
            <b className="font-[600] text-text-1">{sim.exited}</b> {t('exited')}
          </span>
          <span className={q >= 40 ? 'text-warning' : ''}>
            <b className="font-[600]">{q}</b> {t('queue')}
          </span>
        </span>
      )}
    </div>
  )
}

function PlaybackBar() {
  const t = useT('twin')
  useTwin((s) => s.tick)
  const running = useTwin((s) => s.running)
  const speed = useTwin((s) => s.speed)
  const view = useTwin((s) => s.view)
  const camera = useTwin((s) => s.camera)
  const density = useTwin((s) => s.densityLayer)
  const result = useTwin((s) => s.result)
  const mobile = useIsMobile()
  const st = useTwin.getState()
  const simT = runtime.simA?.t ?? 0
  const finished = !!runtime.simA?.finished && !!runtime.simB?.finished
  const end = result ? Math.max(result.a.metrics.durationS, result.b.metrics.durationS) : Math.max(simT, useTwin.getState().config.inflowDurationS + 120)
  const inflowEnd = useTwin.getState().config.inflowDurationS
  return (
    <Panel strong className="pointer-events-auto flex flex-wrap items-center gap-2.5 rounded-[24px] px-2.5 py-2">
      <IconButton
        icon={running ? 'pause' : 'play'}
        label={running ? t('pause') : t('play')}
        size={40}
        className="bg-accent text-[var(--text-on-accent)] hover:bg-accent-hover hover:text-[var(--text-on-accent)]"
        onClick={() => {
          if (finished) {
            const s = useTwin.getState()
            rebuildLive(s.config, configB(s), s.seed)
            st.setRunning(true)
          } else st.setRunning(!running)
        }}
      />
      <IconButton
        icon="reset"
        label={t('reset')}
        size={40}
        onClick={() => {
          const s = useTwin.getState()
          rebuildLive(s.config, configB(s), s.seed)
          st.setRunning(true)
        }}
      />
      <div className="flex min-w-[150px] flex-1 flex-col gap-1 px-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="type-mono text-text-1">{fmtS(simT)}</span>
          <span className="type-support text-text-3">{finished ? t('finished') : `${t('simTime')} · ${fmtS(end)}`}</span>
        </div>
        <div className="relative h-1.5 overflow-hidden rounded-full bg-surface-i">
          <div className="absolute inset-y-0 left-0 bg-info/25" style={{ width: `${Math.min(100, (inflowEnd / end) * 100)}%` }} />
          <div className="absolute inset-y-0 left-0 rounded-full bg-accent transition-[width] duration-200" style={{ width: `${Math.min(100, (simT / end) * 100)}%` }} />
        </div>
      </div>
      <Segmented<TwinSpeed> layoutId="twin-speed" size="sm" value={speed} onChange={st.setSpeed} options={TWIN_SPEEDS.map((v) => ({ value: v, label: `${v}×` }))} />
      {!mobile && <span className="mx-0.5 h-6 w-px bg-line-2" />}
      <Segmented layoutId="twin-view" size="sm" value={view} onChange={st.setView} options={(['A', 'split', 'B'] as const).map((v) => ({ value: v, label: t(`view.${v}`) }))} />
      <Segmented layoutId="twin-cam" size="sm" value={camera} onChange={st.setCamera} options={(['persp', 'plan'] as const).map((v) => ({ value: v, label: t(`cam.${v}`) }))} />
      <IconButton icon="layers" label={t('density')} size={36} active={density} onClick={() => st.setDensityLayer(!density)} />
    </Panel>
  )
}

function DensityLegend() {
  const t = useT('twin')
  const show = useTwin((s) => s.densityLayer)
  if (!show) return null
  return (
    <div className="material pointer-events-none flex items-center gap-2.5 rounded-full px-3 py-1.5">
      <span className="type-support text-text-3">{t('legendLow')}</span>
      <span className="h-1.5 w-24 rounded-full" style={{ background: 'linear-gradient(90deg, var(--accent), var(--warning), var(--critical))' }} />
      <span className="type-support text-text-3">{t('legendHigh')}</span>
      <span className="type-mono text-[11px] text-text-3">0.5–3 {t('densityUnit')}</span>
    </div>
  )
}

export function TwinView() {
  useLiveRuntime()
  const t = useT('twin')
  const tc = useT('common')
  const mobile = useIsMobile()
  const locale = useAppStore((s) => s.locale)
  const palette = usePalette()
  const view = useTwin((s) => s.view)
  const camera = useTwin((s) => s.camera)
  const density = useTwin((s) => s.densityLayer)
  const config = useTwin((s) => s.config)
  const interventionId = useTwin((s) => s.interventionId)
  const cb = useMemo(() => configB({ config, interventionId }), [config, interventionId])
  const label = useCallback((k: string) => translate(locale, 'twin', k), [locale])
  const [tab, setTab] = useState<'compare' | 'scenario'>('compare')
  const panes: ('A' | 'B')[] = view === 'split' ? ['A', 'B'] : [view]

  const stage = (
    <section className={cx('relative flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-video)] bg-map shadow-[inset_0_0_0_1px_var(--line-1)]', mobile ? 'h-[58vh] shrink-0' : 'flex-1')}>
      {!mobile && (
        <header className="flex shrink-0 items-center gap-3 border-b border-line-1 px-4 py-2.5">
          <h1 className="type-section text-text-1">{t('title')}</h1>
          <span className="type-support truncate text-text-3">{t('subtitle')}</span>
          <SimBadge label={tc('simMode')} />
          <span className="flex-1" />
          <DensityLegend />
        </header>
      )}
      <div className={cx('relative min-h-0 flex-1')}>
      <div className="absolute inset-0 flex flex-col gap-[3px]">
        <AnimatePresence initial={false} mode="popLayout">
          {panes.map((w) => (
            <motion.div
              key={w}
              layout
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={panelSpring}
              className="relative min-h-0 min-w-0 flex-1 overflow-hidden"
            >
              <TwinCanvas which={w} config={w === 'A' ? config : cb} palette={palette} mode={camera} density={density} sync={view === 'split'} locale={locale} label={label} />
              <ViewportOverlay which={w} />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      </div>
      <footer className="flex shrink-0 justify-center border-t border-line-1 p-2">
        <div className="w-full max-w-[920px]">
          <PlaybackBar />
        </div>
      </footer>
    </section>
  )

  const side = (
    <Panel strong className={cx('flex min-h-0 flex-col overflow-hidden', mobile ? 'rounded-[26px]' : 'w-[360px] shrink-0')}>
      <div className="flex items-center justify-between gap-2 border-b border-line-1 px-4 py-3">
        <Segmented
          layoutId="twin-tab"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'compare', label: t('tab.results') },
            { value: 'scenario', label: t('tab.controls') },
          ]}
        />
        {mobile && <SimBadge label={tc('simMode')} />}
      </div>
      <div className={cx('min-h-0 flex-1', !mobile && 'overflow-y-auto')}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }}>
            {tab === 'compare' ? <ComparePanel /> : <ScenarioPanel />}
          </motion.div>
        </AnimatePresence>
      </div>
    </Panel>
  )

  return (
    <div
      className={cx('absolute inset-0', mobile ? 'overflow-y-auto' : 'overflow-hidden')}
      style={{ paddingLeft: 'var(--shell-left, 96px)', paddingTop: 'var(--shell-top, 72px)', paddingBottom: 'var(--shell-bottom, 0px)' }}
    >
      <style>{rangeCss}</style>
      {mobile ? (
        <div className="flex flex-col gap-3 px-3 pb-4">
          <div className="flex items-center justify-between gap-2 px-1">
            <h1 className="type-section text-text-1">{t('title')}</h1>
            <span className="type-support text-text-3">{t('subtitle')}</span>
          </div>
          {stage}
          {side}
        </div>
      ) : (
        <div className="flex h-full gap-3 px-3 pb-3">
          {stage}
          {side}
        </div>
      )}
      <span className="sr-only">
        <Icon name="twin" />
      </span>
    </div>
  )
}
