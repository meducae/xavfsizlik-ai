/** Cameras workspace building blocks: list, playback bar, inspector, layers menu. */
import { motion } from 'motion/react'
import { useRef, useState } from 'react'
import { useWorld, fmtSimTime } from '@/data/store'
import type { Camera } from '@/data/types'
import { useT, fmtNum } from '@/i18n'
import { useAppStore, can } from '@/store/app'
import { Icon } from '@/ui/Icon'
import { Button, Label, Pill, cx, spring } from '@/ui/primitives'
import { Popover } from '@/ui/overlay'
import { Sparkline } from '@/ui/Sparkline'
import { riskTone, riskVar, confTone, compass } from '@/ui/risk'
import { coverageOf } from './feed/coverage'
import type { FeedLayers } from './feed/CameraFeed'

const statusTone = { online: 'accent', degraded: 'warning', offline: 'neutral' } as const

// --- camera list ----------------------------------------------------------------------
export function CameraList({ selected, onSelect, compact }: { selected: string; onSelect: (id: string) => void; compact?: boolean }) {
  const t = useT('cameras')
  const tc = useT('common')
  const cameras = useWorld((s) => s.venue.cameras)
  const zones = useWorld((s) => s.zones)
  const venueZones = useWorld((s) => s.venue.zones)
  return (
    <ul className={cx('space-y-1', compact && 'space-y-1.5')} aria-label={t('cameraList')}>
      {cameras.map((c) => {
        const rt = zones[c.zoneId]
        const zone = venueZones.find((z) => z.id === c.zoneId)
        const active = c.id === selected
        const inView = rt?.obs && c.status !== 'offline' ? Math.round(rt.obs.occupancy * coverageOf(c.id)) : null
        const risk = c.status === 'offline' ? 'unknown' : (rt?.risk ?? 'unknown')
        return (
          <li key={c.id}>
            <button
              onClick={() => onSelect(c.id)}
              title={c.name}
              className={cx(
                'relative flex w-full items-center gap-3 rounded-[16px] text-left transition-colors duration-150',
                compact ? 'justify-center px-1 py-2' : 'px-3 py-2.5',
                active ? 'text-text-1' : 'text-text-2 hover:bg-surface-2',
              )}
            >
              {active && <motion.span layoutId="cam-list-active" transition={spring} className="absolute inset-0 rounded-[16px] bg-surface-2 shadow-[inset_0_0_0_1px_var(--line-2)]" />}
              <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-surface-i">
                <Icon name="cameras" size={17} className={c.status === 'offline' ? 'text-text-3' : 'text-text-2'} />
                <span
                  className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[var(--surface-1)]"
                  style={{ background: c.status === 'offline' ? 'var(--text-3)' : c.status === 'degraded' ? 'var(--warning)' : 'var(--accent)' }}
                />
              </span>
              {compact ? (
                <span className="sr-only">{c.id}</span>
              ) : (
                <span className="relative min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="type-mono text-[11.5px] text-text-3">{c.id}</span>
                    {risk !== 'normal' && risk !== 'unknown' && <span className="h-1.5 w-1.5 rounded-full" style={{ background: riskVar[risk] }} />}
                  </span>
                  <span className="block truncate text-[13.5px] font-[540]">{c.name}</span>
                  <span className="block truncate text-[12px] text-text-3">
                    {c.status === 'offline' ? t('status.offline') : `${zone?.name ?? ''}`}
                  </span>
                </span>
              )}
              {!compact && (
                <span className="relative shrink-0 text-right">
                  {inView !== null ? (
                    <>
                      <span className="type-mono block text-[12.5px] text-text-1">{fmtNum(inView)}</span>
                      <span className="block text-[11px] text-text-3">{tc('unit.persons')}</span>
                    </>
                  ) : (
                    <span className="text-[11.5px] text-text-3">—</span>
                  )}
                </span>
              )}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

// --- layers menu -----------------------------------------------------------------------
export function LayersMenu({ layers, onChange, disabled }: { layers: FeedLayers; onChange: (l: FeedLayers) => void; disabled?: boolean }) {
  const t = useT('cameras')
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  const keys: (keyof FeedLayers)[] = ['boxes', 'flow', 'heat', 'lines', 'zones']
  return (
    <>
      <Button ref={ref} size="md" variant="secondary" icon="layers" disabled={disabled} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="hidden xl:inline">{t('layers')}</span>
      </Button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={ref} align="end" width={240}>
        <div className="p-2">
          {keys.map((k) => (
            <label key={k} className="flex cursor-pointer items-center justify-between gap-3 rounded-[12px] px-3 py-2 text-[13px] font-[520] text-text-1 hover:bg-surface-i">
              {t(`layer.${k}`)}
              <Toggle checked={layers[k]} onChange={(v) => onChange({ ...layers, [k]: v })} />
            </label>
          ))}
        </div>
      </Popover>
    </>
  )
}

export function Toggle({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.preventDefault()
        onChange(!checked)
      }}
      className={cx(
        'relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full transition-colors duration-200 disabled:opacity-45',
        checked ? 'bg-accent' : 'bg-surface-i shadow-[inset_0_0_0_1px_var(--line-2)]',
      )}
    >
      <motion.span
        layout
        transition={spring}
        className={cx('h-[16px] w-[16px] rounded-full shadow-1', checked ? 'ml-[19px] bg-[var(--text-on-accent)]' : 'ml-[3px] bg-text-2')}
      />
    </button>
  )
}

// --- playback --------------------------------------------------------------------------
export function PlaybackBar({
  playT,
  playing,
  onSeek,
  onLive,
  onPlayPause,
}: {
  playT: number | null
  playing: boolean
  onSeek: (t: number) => void
  onLive: () => void
  onPlayPause: () => void
}) {
  const t = useT('cameras')
  const now = useWorld((s) => s.t)
  const clockStart = useWorld((s) => s.scenario.clockStart)
  const incidents = useWorld((s) => s.incidents)
  const t0 = Math.max(1, now - 1800)
  const span = Math.max(1, now - t0)
  const trackRef = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<number | null>(null)
  const posOf = (tt: number) => ((tt - t0) / span) * 100
  const tAt = (clientX: number) => {
    const r = trackRef.current!.getBoundingClientRect()
    return Math.round(t0 + Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * span)
  }
  const recorded = playT !== null
  const cur = recorded ? playT : now
  return (
    <div className="flex items-center gap-3 rounded-[22px] bg-surface-1 px-3 py-2.5 shadow-[inset_0_0_0_1px_var(--line-1)]">
      <Button size="sm" variant={recorded ? 'secondary' : 'primary'} onClick={recorded ? onLive : () => onSeek(Math.max(t0, now - 60))} className="min-w-[92px]">
        <span className={cx('h-1.5 w-1.5 rounded-full', recorded ? 'bg-text-3' : 'bg-[var(--text-on-accent)]')} />
        {recorded ? t('backToLive') : t('live')}
      </Button>
      <button
        onClick={onPlayPause}
        disabled={!recorded}
        aria-label={playing ? 'Pause' : 'Play'}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-[11px] text-text-2 hover:bg-surface-i hover:text-text-1 disabled:opacity-35"
      >
        <Icon name={playing && recorded ? 'pause' : 'play'} size={15} />
      </button>
      <span className={cx('type-mono w-[66px] shrink-0 text-[12.5px]', recorded ? 'text-info' : 'text-text-1')}>{fmtSimTime(cur, clockStart)}</span>
      <div
        ref={trackRef}
        className="group relative h-8 min-w-0 flex-1 cursor-pointer touch-none"
        onPointerDown={(e) => {
          ;(e.target as Element).setPointerCapture?.(e.pointerId)
          onSeek(tAt(e.clientX))
        }}
        onPointerMove={(e) => {
          setHover(tAt(e.clientX))
          if (e.buttons === 1) onSeek(tAt(e.clientX))
        }}
        onPointerLeave={() => setHover(null)}
        role="slider"
        aria-label={t('playback')}
        aria-valuemin={t0}
        aria-valuemax={now}
        aria-valuenow={cur}
      >
        <div className="absolute inset-x-0 top-1/2 h-[5px] -translate-y-1/2 rounded-full bg-surface-i" />
        <div className="absolute top-1/2 left-0 h-[5px] -translate-y-1/2 rounded-full bg-[color-mix(in_oklab,var(--info),transparent_45%)]" style={{ width: `${posOf(cur)}%` }} />
        {incidents
          .filter((i) => i.detectedAt >= t0)
          .map((i) => (
            <span
              key={i.id}
              title={`${i.id} · ${fmtSimTime(i.detectedAt, clockStart)}`}
              className="absolute top-1/2 h-3.5 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{ left: `${posOf(i.detectedAt)}%`, background: i.severity === 'critical' ? 'var(--critical)' : 'var(--warning)' }}
            />
          ))}
        <span
          className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-text-1 shadow-2 transition-transform group-hover:scale-110"
          style={{ left: `${posOf(cur)}%` }}
        />
        {hover !== null && (
          <span className="type-mono pointer-events-none absolute -top-7 -translate-x-1/2 rounded-[8px] bg-surface-3 px-1.5 py-0.5 text-[11px] text-text-1 shadow-1" style={{ left: `${posOf(hover)}%` }}>
            {fmtSimTime(hover, clockStart)}
          </span>
        )}
      </div>
      <span className="type-mono hidden shrink-0 text-[11.5px] text-text-3 lg:inline">
        {fmtSimTime(t0, clockStart)} – {fmtSimTime(now, clockStart)}
      </span>
    </div>
  )
}

// --- inspector -------------------------------------------------------------------------
export function CameraInspector({ camera, playT, onCalibrate }: { camera: Camera; playT: number | null; onCalibrate: () => void }) {
  const t = useT('cameras')
  const tc = useT('common')
  const locale = useAppStore((s) => s.locale)
  const role = useAppStore((s) => s.user?.role)
  const zone = useWorld((s) => s.venue.zones.find((z) => z.id === camera.zoneId))!
  const rt = useWorld((s) => s.zones[camera.zoneId])
  const offline = camera.status === 'offline'
  const obs = offline ? null : playT === null ? rt.obs : (rt.history.find((o) => o.t === playT) ?? null)
  const cal = camera.calibration
  const calibrated = cal.status === 'valid' && cal.reference !== null
  const cov = coverageOf(camera.id)
  const hist = rt.history.slice(-300).map((o) => o.occupancy)
  const f = rt.forecast
  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto">
      <div className="px-5 pt-5">
        <div className="flex items-center gap-2">
          <span className="type-mono text-text-3">{camera.id}</span>
          <Pill tone={statusTone[camera.status]} dot>
            {t(`status.${camera.status}`)}
          </Pill>
        </div>
        <h2 className="type-section mt-1.5">{camera.name}</h2>
        <div className="type-support mt-0.5 text-text-3">
          {t('zone')}: {zone.name}
        </div>
      </div>

      {obs ? (
        <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 px-5">
          <Metric label={t('inView')} value={fmtNum(Math.round(obs.occupancy * cov))} unit={tc('unit.persons')} />
          <Metric label={t('occupancy')} value={fmtNum(obs.occupancy)} unit={`/ ${fmtNum(zone.capacity)}`} />
          <Metric label={t('inRate')} value={fmtNum(obs.qIn)} unit={tc('unit.ppm')} />
          <Metric label={t('outRate')} value={fmtNum(obs.qOut)} unit={tc('unit.ppm')} />
          <Metric label={tc('factor.speed')} value={fmtNum(obs.speedMps, 2)} unit={tc('unit.mps')} />
          <Metric label={t('density')} value={calibrated && obs.density !== null ? fmtNum(obs.density, 2) : '—'} unit={calibrated ? tc('unit.density') : t('notCalibrated')} />
          <div className="col-span-2">
            <Label>{t('bearing')}</Label>
            <div className="mt-1 flex items-center gap-2 text-[13.5px] font-[520]">
              <span className="inline-grid h-6 w-6 place-items-center rounded-full bg-surface-2">
                <Icon name="arrowUp" size={14} style={{ transform: `rotate(${obs.headingDeg}deg)` }} />
              </span>
              {compass(obs.headingDeg, locale)} <span className="type-mono text-text-3">{Math.round(obs.headingDeg)}°</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="mx-5 mt-5 rounded-[18px] bg-surface-2 px-4 py-4 text-[13px] text-text-2">{offline ? t('offlineBody') : t('noHistory')}</div>
      )}

      {!offline && (
        <div className="mx-5 mt-5 rounded-[20px] bg-surface-2 px-4 py-3.5">
          <div className="flex items-center justify-between">
            <Label>{t('risk')}</Label>
            <Pill tone={riskTone[rt.risk]} dot>
              {tc(`risk.${rt.risk}`)}
            </Pill>
          </div>
          <Sparkline values={hist} width={268} height={44} max={zone.capacity} threshold={zone.capacity * zone.warnRatio} color={riskVar[rt.risk]} className="mt-2 w-full" />
          <div className="mt-1 flex items-center justify-between text-[12px] text-text-3">
            <span>{tc('prov.simulated')} · 5 min</span>
            <Pill tone={confTone[f.confidence]}>{tc(`conf.${f.confidence}`)}</Pill>
          </div>
        </div>
      )}

      <div className="mt-5 space-y-2.5 px-5 pb-5">
        <Row k={t('source')} v={t('sourceSim')} />
        <Row k={t('fov')} v={`${camera.fovDeg}°`} mono />
        <Row k={t('bearing')} v={`${camera.bearingDeg}°`} mono />
        <Row k={t('coverage')} v={`${Math.round(cov * 100)}%`} mono />
        <Row
          k={t('cal.title')}
          v={
            <Pill tone={cal.status === 'valid' ? 'accent' : cal.status === 'invalid' ? 'critical' : 'warning'} dot>
              {t(`cal.status.${cal.status}`)}
            </Pill>
          }
        />
        <div className="text-[12px] text-text-3">
          {cal.updatedAt ? t('cal.updated', { at: new Date(cal.updatedAt).toLocaleString(locale === 'uz' ? 'uz-Latn-UZ' : locale === 'ru' ? 'ru-RU' : 'en-GB') }) : t('cal.never')}
        </div>
        <Button variant="secondary" icon="ruler" className="mt-2 w-full" onClick={onCalibrate} disabled={!can(role, 'view')}>
          {t('calibrate')}
        </Button>
      </div>
    </div>
  )
}

function Metric({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="min-w-0">
      <Label>{label}</Label>
      <div className="mt-1 flex items-baseline gap-1.5">
        <span className="type-mono text-[17px] font-[500] text-text-1">{value}</span>
        {unit && <span className="truncate text-[11.5px] text-text-3">{unit}</span>}
      </div>
    </div>
  )
}

function Row({ k, v, mono }: { k: string; v: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 text-[13px]">
      <span className="text-text-3">{k}</span>
      <span className={cx('text-right text-text-1', mono && 'type-mono')}>{v}</span>
    </div>
  )
}
