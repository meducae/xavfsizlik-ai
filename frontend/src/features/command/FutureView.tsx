/**
 * "Kelajak prognozi" — Future View timeline. Stops are evenly spaced
 * (Hozir, +30 s, +60 s, +120 s, +5 min); between stops the scale is linear,
 * so near-term horizons get more room. The risk ribbon shows the worst
 * predicted zone risk at each horizon, from the live forecast curves.
 */
import { animate, AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useMemo, useRef, useState } from 'react'
import { fmtSimTime, networkAt, useWorld } from '@/data/store'
import type { RiskLevel } from '@/data/types'
import { useAppStore } from '@/store/app'
import { useT } from '@/i18n'
import { Icon } from '@/ui/Icon'
import { cx } from '@/ui/primitives'
import { riskVar } from '@/ui/risk'
import { MAX_H, STOPS, useCommand } from './state'
import { hLabel } from './i18n'

/** Horizon seconds → track fraction (piecewise linear through the stops). */
export function hToX(h: number) {
  for (let i = 1; i < STOPS.length; i++) {
    if (h <= STOPS[i]) {
      const a = STOPS[i - 1]
      const b = STOPS[i]
      return (i - 1 + (h - a) / (b - a)) / (STOPS.length - 1)
    }
  }
  return 1
}
export function xToH(x: number) {
  const f = Math.max(0, Math.min(1, x)) * (STOPS.length - 1)
  const i = Math.min(STOPS.length - 2, Math.floor(f))
  return STOPS[i] + (STOPS[i + 1] - STOPS[i]) * (f - i)
}

const RANK: Record<RiskLevel, number> = { unknown: 0, normal: 1, elevated: 2, warning: 3, critical: 4 }
const RIBBON_H = Array.from({ length: 61 }, (_, i) => i * 5)

export function FutureView({ compact }: { compact?: boolean }) {
  const t = useT('command')
  const locale = useAppStore((s) => s.locale)
  const h = useCommand((s) => s.h)
  const setH = useCommand((s) => s.setH)
  const compare = useCommand((s) => s.compare)
  const setCompare = useCommand((s) => s.setCompare)
  const select = useCommand((s) => s.select)
  const version = useWorld((s) => s.version)
  const simT = useWorld((s) => s.t)
  const clockStart = useWorld((s) => s.scenario.clockStart)
  const reduce = useReducedMotion()
  const track = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState(false)
  const anim = useRef<ReturnType<typeof animate> | null>(null)

  const ribbon = useMemo(() => {
    const s = useWorld.getState()
    return RIBBON_H.map((hh) => {
      const n = networkAt(s, hh)
      let worst: RiskLevel = 'unknown'
      for (const z of n.zones) if (RANK[z.risk] > RANK[worst]) worst = z.risk
      return worst
    })
  }, [version]) // eslint-disable-line react-hooks/exhaustive-deps

  const firstWarn = useMemo(() => {
    const s = useWorld.getState()
    // the next zone to cross its warning threshold; zones already above it are reported separately
    let best: { zone: string; id: string; eta: number; above: number } | null = null
    let above: { zone: string; id: string } | null = null
    let nAbove = 0
    for (const z of s.venue.zones) {
      const f = s.zones[z.id].forecast
      if (f.provenance !== 'predicted' || f.timeToWarn === null || f.confidence === 'insufficient') continue
      if (f.timeToWarn === 0) {
        nAbove++
        above ??= { zone: z.name, id: z.id }
        continue
      }
      if (!best || f.timeToWarn < best.eta) best = { zone: z.name, id: z.id, eta: f.timeToWarn, above: 0 }
    }
    if (best) return { ...best, above: nAbove }
    return above ? { ...above, eta: 0, above: nAbove } : null
  }, [version])

  const goTo = (target: number) => {
    anim.current?.stop()
    if (reduce) return setH(target)
    anim.current = animate(useCommand.getState().h, target, { duration: 0.55, ease: [0.22, 1, 0.36, 1], onUpdate: setH })
  }

  const fromPointer = (clientX: number) => {
    const r = track.current!.getBoundingClientRect()
    return xToH((clientX - r.left) / r.width)
  }
  const onDown = (e: React.PointerEvent) => {
    anim.current?.stop()
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    setDrag(true)
    setH(fromPointer(e.clientX))
  }
  const onMove = (e: React.PointerEvent) => drag && setH(fromPointer(e.clientX))
  const onUp = () => {
    setDrag(false)
    // gentle snap to a stop when released close to it
    const x = hToX(useCommand.getState().h)
    const near = STOPS.find((s) => Math.abs(hToX(s) - x) < 0.035)
    if (near !== undefined) goTo(near)
  }
  const onKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 30 : 5
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') setH(h + step)
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') setH(h - step)
    else if (e.key === 'Home') goTo(0)
    else if (e.key === 'End') goTo(MAX_H)
    else return
    e.preventDefault()
  }

  const stopLabels = compact ? ['0', '30s', '60s', '2m', '5m'] : [t('now'), t('s30'), t('s60'), t('s120'), t('m5')]
  const x = hToX(h)
  const predicted = h > 0.5
  const absTime = fmtSimTime(simT + Math.round(h), clockStart)

  return (
    <div className={cx('material-strong squircle pointer-events-auto rounded-[28px]', compact ? 'px-4 pt-3 pb-3' : 'px-5 pt-4 pb-4')}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="type-label uppercase text-text-3">{t('future')}</span>
            <AnimatePresence>
              {predicted && (
                <motion.span
                  initial={{ opacity: 0, x: -4 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0 }}
                  className="inline-flex items-center gap-1 rounded-full bg-sim-soft px-2 py-0.5 text-[10.5px] font-[600] tracking-[0.04em] text-sim uppercase"
                >
                  {t('forecastMode')}
                </motion.span>
              )}
            </AnimatePresence>
          </div>
          <div className="mt-1 flex items-baseline gap-3">
            <span className={cx('font-display font-[600] tracking-[-0.025em] tabular text-text-1', compact ? 'text-[20px]' : 'text-[26px]')}>
              {hLabel(h, locale)}
            </span>
            <span className="font-mono text-[12.5px] text-text-3 tabular">{absTime}</span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {!compact && (
            <div className="hidden items-center gap-3 pr-1 text-[11.5px] text-text-3 xl:flex">
              <span className="flex items-center gap-1.5">
                <svg width="18" height="4">
                  <line x1="0" y1="2" x2="18" y2="2" stroke="var(--text-2)" strokeWidth="2" />
                </svg>
                {t('observed')}
              </span>
              <span className="flex items-center gap-1.5">
                <svg width="18" height="4">
                  <line x1="0" y1="2" x2="18" y2="2" stroke="var(--text-2)" strokeWidth="2" strokeDasharray="4 3" />
                </svg>
                {t('forecast')}
              </span>
            </div>
          )}
          {/* phones get one map: the two-pane comparison needs desktop width */}
          {!compact && (
          <button
            onClick={() => {
              const next = !compare
              setCompare(next)
              if (next && h < 1) goTo(120)
            }}
            aria-pressed={compare}
            className={cx(
              'flex h-9 items-center gap-2 rounded-[13px] px-3 text-[12.5px] font-[560] transition-colors',
              compare ? 'bg-accent-soft text-accent' : 'bg-surface-i text-text-2 hover:text-text-1',
            )}
          >
            <Icon name="split" size={17} />
            {t('compare')}
          </button>
          )}
        </div>
      </div>

      {/* Risk ribbon + track */}
      <div className={cx('relative', compact ? 'mt-3' : 'mt-4')}>
        <div className="relative mb-2 h-[7px] w-full overflow-hidden rounded-full bg-surface-2" aria-label={t('riskRibbon')} role="img">
          {RIBBON_H.slice(1).map((hh, i) => {
            const a = hToX(RIBBON_H[i])
            const b = hToX(hh)
            return (
              <span
                key={hh}
                className="absolute top-0 bottom-0 transition-[background-color] duration-500"
                style={{ left: `${a * 100}%`, width: `${(b - a) * 100 + 0.15}%`, background: riskVar[ribbon[i + 1]], opacity: ribbon[i + 1] === 'normal' ? 0.35 : 0.85 }}
              />
            )
          })}
        </div>

        <div
          ref={track}
          role="slider"
          tabIndex={0}
          aria-label={t('future')}
          aria-valuemin={0}
          aria-valuemax={MAX_H}
          aria-valuenow={Math.round(h)}
          aria-valuetext={hLabel(h, locale)}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onKeyDown={onKey}
          className="relative h-8 cursor-pointer touch-none outline-none select-none focus-visible:[&>.vq-thumb]:ring-2"
        >
          <div className="absolute top-1/2 right-0 left-0 h-[3px] -translate-y-1/2 rounded-full bg-line-2" />
          <div
            className="absolute top-1/2 left-0 h-[3px] -translate-y-1/2 rounded-full"
            style={{
              width: `${x * 100}%`,
              background: 'repeating-linear-gradient(90deg, var(--accent) 0 6px, transparent 6px 9px)',
            }}
          />
          {STOPS.map((s) => (
            <span
              key={s}
              className={cx('absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2', h >= s ? 'border-accent bg-accent' : 'border-line-3 bg-surface-1')}
              style={{ left: `${hToX(s) * 100}%` }}
            />
          ))}
          <motion.div
            className="vq-thumb absolute top-1/2 grid h-[22px] w-[22px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-surface-1 shadow-[0_0_0_2px_var(--accent)]"
            style={{ left: `${x * 100}%` }}
            animate={{ scale: drag ? 1.18 : 1 }}
            transition={{ type: 'spring', stiffness: 500, damping: 30 }}
          >
            <span className="h-2 w-2 rounded-full bg-accent" />
          </motion.div>
        </div>
        <div className="relative mt-0.5 h-5">
          {STOPS.map((s, i) => (
            <button
              key={s}
              onClick={() => goTo(s)}
              className={cx(
                'absolute top-0 -translate-x-1/2 rounded-md px-1 text-[11.5px] font-[540] whitespace-nowrap transition-colors',
                Math.abs(h - s) < 0.5 ? 'text-text-1' : 'text-text-3 hover:text-text-2',
                i === 0 && 'translate-x-0',
                i === STOPS.length - 1 && '-translate-x-full',
              )}
              style={{ left: `${hToX(s) * 100}%` }}
            >
              {stopLabels[i]}
            </button>
          ))}
        </div>
      </div>

      {!compact && (
        <button
          onClick={() => firstWarn && select({ kind: 'zone', id: firstWarn.id })}
          className="mt-2 flex w-full items-center gap-2 rounded-[12px] text-left text-[12.5px] text-text-2"
        >
          <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: !firstWarn ? 'var(--accent)' : firstWarn.eta === 0 ? 'var(--critical)' : 'var(--warning)' }} />
          <span className="truncate">
            {!firstWarn
              ? t('noWarning')
              : firstWarn.eta === 0
                ? t('aboveNow', { zone: firstWarn.zone, n: firstWarn.above })
                : t('firstWarning', { zone: firstWarn.zone, h: hLabel(firstWarn.eta, locale) }) + (firstWarn.above ? ` · ${t('aboveCount', { n: firstWarn.above })}` : '')}
          </span>
        </button>
      )}
    </div>
  )
}
