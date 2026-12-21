/**
 * Settings — "Sozlamalar". Zone thresholds (admin), simulation scenario/seed/
 * speed, privacy, interface, role matrix, audit log and camera registry.
 */
import { motion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { SPEEDS, useWorld } from '@/data/store'
import type { ScenarioId, Zone } from '@/data/types'
import { LOCALES, useT, fmtNum } from '@/i18n'
import { useAppStore, can, type Role } from '@/store/app'
import { Icon } from '@/ui/Icon'
import { Button, Pill, Segmented, SimBadge, Surface, cx, spring } from '@/ui/primitives'
import { useIsMobile } from '@/ui/overlay'
import { Toggle } from '@/features/cameras/parts'
import './i18n'

const SECTIONS = ['thresholds', 'sim', 'privacy', 'interface', 'roles', 'audit', 'cameras'] as const
type Section = (typeof SECTIONS)[number]
const SCENARIO_IDS: ScenarioId[] = ['navruz-evening', 'normal-day', 'metro-disruption']

export function SettingsWorkspace() {
  const t = useT('settings')
  const tc = useT('common')
  const mobile = useIsMobile()
  const [active, setActive] = useState<Section>('thresholds')
  const scroller = useRef<HTMLDivElement>(null)
  const refs = useRef<Partial<Record<Section, HTMLElement | null>>>({})

  // highlight the section in view
  useEffect(() => {
    const root = scroller.current
    if (!root) return
    const io = new IntersectionObserver(
      (es) => {
        const vis = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (vis) setActive(vis.target.getAttribute('data-sec') as Section)
      },
      { root, rootMargin: '-20% 0px -60% 0px' },
    )
    Object.values(refs.current).forEach((el) => el && io.observe(el))
    return () => io.disconnect()
  }, [])

  const go = (s: Section) => refs.current[s]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const sec = (s: Section, node: ReactNode) => (
    <section key={s} ref={(el) => void (refs.current[s] = el)} data-sec={s} className="scroll-mt-4">
      {node}
    </section>
  )

  return (
    <div className={cx('absolute inset-0 flex gap-3', mobile ? 'px-3 pt-[calc(var(--shell-top)+8px)] pb-[var(--shell-bottom)]' : 'pt-[calc(var(--shell-top)+6px)] pr-3 pb-3 pl-[var(--shell-left)]')}>
      {!mobile && (
        <Surface className="w-[240px] shrink-0 p-3">
          <div className="px-2 pt-1 pb-3">
            <h1 className="type-section">{t('title')}</h1>
            <p className="type-support mt-0.5 text-text-3">{t('subtitle')}</p>
          </div>
          <nav className="space-y-0.5">
            {SECTIONS.map((s) => (
              <button key={s} onClick={() => go(s)} className={cx('relative flex h-10 w-full items-center rounded-[14px] px-3 text-left text-[13.5px] font-[540]', active === s ? 'text-text-1' : 'text-text-2 hover:bg-surface-2')}>
                {active === s && <motion.span layoutId="set-nav" transition={spring} className="absolute inset-0 rounded-[14px] bg-surface-2 shadow-[inset_0_0_0_1px_var(--line-2)]" />}
                <span className="relative">{t(`sec.${s}`)}</span>
              </button>
            ))}
          </nav>
          <div className="mt-4 px-2">
            <SimBadge label={tc('simMode')} />
          </div>
        </Surface>
      )}
      <div ref={scroller} className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[980px] space-y-3 pb-6">
          {mobile && (
            <div className="px-1 pb-1">
              <h1 className="type-page">{t('title')}</h1>
              <SimBadge label={tc('simMode')} className="mt-2" />
            </div>
          )}
          {sec('thresholds', <Thresholds />)}
          {sec('sim', <SimulationSettings />)}
          {sec('privacy', <Privacy />)}
          {sec('interface', <Interface />)}
          {sec('roles', <RolesMatrix />)}
          {sec('audit', <AuditLog />)}
          {sec('cameras', <CameraRegistry />)}
        </div>
      </div>
    </div>
  )
}

function Block({ title, body, children, aside }: { title: string; body?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <Surface className="p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="type-section">{title}</h2>
          {body && <p className="type-support mt-1 max-w-[640px] text-text-3">{body}</p>}
        </div>
        {aside}
      </div>
      <div className="mt-5">{children}</div>
    </Surface>
  )
}

function AdminNote() {
  const t = useT('settings')
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-2.5 py-1 text-[12px] font-[560] text-warning">
      <Icon name="shield" size={13} />
      {t('adminOnly')}
    </span>
  )
}

// --- thresholds -------------------------------------------------------------------------
function Thresholds() {
  const t = useT('settings')
  const zones = useWorld((s) => s.venue.zones)
  const role = useAppStore((s) => s.user?.role)
  const allowed = can(role, 'configure')
  return (
    <Block title={t('sec.thresholds')} body={t('sec.thresholdsBody')} aside={!allowed && <AdminNote />}>
      <ul className="divide-y divide-line-1">
        {zones.map((z) => (
          <ThresholdRow key={z.id} zone={z} allowed={allowed} />
        ))}
      </ul>
    </Block>
  )
}

function ThresholdRow({ zone, allowed }: { zone: Zone; allowed: boolean }) {
  const t = useT('settings')
  const occ = useWorld((s) => s.zones[zone.id].obs?.occupancy ?? null)
  const [warn, setWarn] = useState(zone.warnRatio)
  const [crit, setCrit] = useState(zone.criticalRatio)
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    setWarn(zone.warnRatio)
    setCrit(zone.criticalRatio)
  }, [zone.warnRatio, zone.criticalRatio])
  const dirty = Math.abs(warn - zone.warnRatio) > 1e-6 || Math.abs(crit - zone.criticalRatio) > 1e-6
  const valid = crit > warn + 0.01
  const load = occ !== null ? occ / zone.capacity : null
  const MAXR = 1.2
  const pos = (r: number) => `${(Math.min(r, MAXR) / MAXR) * 100}%`
  return (
    <li className="grid grid-cols-1 gap-4 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] md:items-center">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="type-mono text-[11.5px] text-text-3">{zone.id}</span>
        </div>
        <div className="truncate text-[14px] font-[560] text-text-1">{zone.name}</div>
        <div className="text-[12px] text-text-3">{t('capacity', { n: fmtNum(zone.capacity) })}</div>
      </div>
      <div className="min-w-0">
        {/* scale with live load */}
        <div className="relative h-2 rounded-full bg-surface-3">
          <div className="absolute inset-y-0 rounded-full bg-[color-mix(in_oklab,var(--warning),transparent_70%)]" style={{ left: pos(warn), width: `calc(${pos(crit)} - ${pos(warn)})` }} />
          <div className="absolute inset-y-0 right-0 rounded-r-full bg-[color-mix(in_oklab,var(--critical),transparent_70%)]" style={{ left: pos(crit) }} />
          {load !== null && <div className="absolute -top-1 h-4 w-[3px] -translate-x-1/2 rounded-full bg-text-1" style={{ left: pos(load) }} title={`${Math.round(load * 100)}%`} />}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-4">
          <RatioSlider label={t('warn')} color="var(--warning)" value={warn} min={0.4} max={1} onChange={setWarn} disabled={!allowed} />
          <RatioSlider label={t('critical')} color="var(--critical)" value={crit} min={0.5} max={MAXR} onChange={setCrit} disabled={!allowed} />
        </div>
        {!valid && <div className="mt-2 text-[12px] text-critical">{t('invalidOrder')}</div>}
      </div>
      <div className="flex items-center gap-2 md:justify-end">
        {dirty && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setWarn(zone.warnRatio)
              setCrit(zone.criticalRatio)
            }}
          >
            {t('revert')}
          </Button>
        )}
        <Button
          size="sm"
          variant={dirty ? 'primary' : 'secondary'}
          disabled={!allowed || !dirty || !valid}
          icon={saved && !dirty ? 'check' : undefined}
          onClick={() => {
            useWorld.getState().setThresholds(zone.id, Math.round(warn * 100) / 100, Math.round(crit * 100) / 100)
            setSaved(true)
            window.setTimeout(() => setSaved(false), 1800)
          }}
        >
          {saved && !dirty ? t('saved') : t('save')}
        </Button>
      </div>
    </li>
  )
}

function RatioSlider({ label, color, value, min, max, onChange, disabled }: { label: string; color: string; value: number; min: number; max: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <label className={cx('block', disabled && 'opacity-60')}>
      <span className="flex items-baseline justify-between text-[12px]">
        <span className="font-[560]" style={{ color }}>
          {label}
        </span>
        <span className="type-mono text-text-1">{Math.round(value * 100)}%</span>
      </span>
      <input
        type="range"
        min={min * 100}
        max={max * 100}
        step={1}
        value={Math.round(value * 100)}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="mt-1.5 w-full"
        style={{ accentColor: color }}
        aria-label={label}
      />
    </label>
  )
}

// --- simulation -------------------------------------------------------------------------
function SimulationSettings() {
  const t = useT('settings')
  const tc = useT('common')
  const scenario = useWorld((s) => s.scenario.id)
  const seed = useWorld((s) => s.seed)
  const speed = useWorld((s) => s.speed)
  const [sc, setSc] = useState<ScenarioId>(scenario)
  const [sd, setSd] = useState(String(seed))
  useEffect(() => setSc(scenario), [scenario])
  useEffect(() => setSd(String(seed)), [seed])
  const seedNum = Number(sd)
  const seedOk = Number.isInteger(seedNum) && seedNum >= 0 && seedNum < 2 ** 31
  return (
    <Block title={t('sec.sim')} body={t('sec.simBody')}>
      <div className="space-y-5">
        <div>
          <div className="type-label mb-2 text-text-3 uppercase">{t('scenario')}</div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {SCENARIO_IDS.map((id) => (
              <button
                key={id}
                onClick={() => setSc(id)}
                className={cx('relative rounded-[18px] px-4 py-3 text-left text-[13.5px] font-[560] transition-colors', sc === id ? 'text-text-1' : 'bg-surface-2 text-text-2 hover:text-text-1')}
              >
                {sc === id && <motion.span layoutId="set-scn" transition={spring} className="absolute inset-0 rounded-[18px] bg-surface-i shadow-[inset_0_0_0_1.5px_color-mix(in_oklab,var(--accent),transparent_45%)]" />}
                <span className="relative">{tc(`scenario.${id}`)}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="type-label text-text-3 uppercase">{t('seed')}</span>
            <input
              value={sd}
              onChange={(e) => setSd(e.target.value.replace(/[^0-9]/g, ''))}
              inputMode="numeric"
              className={cx(
                'type-mono mt-2 block h-10 w-40 rounded-[var(--radius-input)] bg-surface-2 px-3 text-[14px] text-text-1 shadow-[inset_0_0_0_1px_var(--line-2)] outline-none focus-visible:shadow-[inset_0_0_0_1.5px_var(--accent)]',
                !seedOk && 'shadow-[inset_0_0_0_1.5px_var(--critical)]',
              )}
            />
          </label>
          <Button size="md" variant="ghost" onClick={() => setSd(String(Math.floor(Math.random() * 1e8)))}>
            {t('random')}
          </Button>
          <Button size="md" variant="primary" icon="reset" disabled={!seedOk} onClick={() => useWorld.getState().reset(sc, seedNum)}>
            {t('restart')}
          </Button>
        </div>
        <div>
          <div className="type-label mb-2 text-text-3 uppercase">{t('speed')}</div>
          <Segmented layoutId="set-speed" value={speed} onChange={(v) => useWorld.getState().setSpeed(v)} options={SPEEDS.map((s) => ({ value: s, label: `${s}×` }))} />
        </div>
      </div>
    </Block>
  )
}

// --- privacy ----------------------------------------------------------------------------
function Privacy() {
  const t = useT('settings')
  const role = useAppStore((s) => s.user?.role)
  const face = useAppStore((s) => s.faceAnonymization)
  const days = useAppStore((s) => s.retentionDays)
  const allowed = can(role, 'configure')
  return (
    <Block title={t('sec.privacy')} aside={!allowed && <AdminNote />}>
      <div className="space-y-5">
        <div className="flex items-start justify-between gap-6">
          <div>
            <div className="text-[14px] font-[560]">{t('faceAnon')}</div>
            <p className="type-support mt-0.5 max-w-[560px] text-text-3">{t('faceAnonBody')}</p>
          </div>
          <Toggle checked={face} disabled={!allowed} onChange={(v) => useAppStore.getState().setFaceAnonymization(v)} label={t('faceAnon')} />
        </div>
        <div className="flex flex-wrap items-start justify-between gap-4 border-t border-line-1 pt-5">
          <div>
            <div className="text-[14px] font-[560]">{t('retention')}</div>
            <p className="type-support mt-0.5 max-w-[560px] text-text-3">{t('retentionBody')}</p>
          </div>
          <div className={cx(!allowed && 'pointer-events-none opacity-60')}>
            <Segmented layoutId="set-ret" size="sm" value={days} onChange={(d) => useAppStore.getState().setRetentionDays(d)} options={[7, 14, 30, 90].map((d) => ({ value: d, label: t('days', { n: d }) }))} />
          </div>
        </div>
      </div>
    </Block>
  )
}

// --- interface --------------------------------------------------------------------------
function Interface() {
  const t = useT('settings')
  const locale = useAppStore((s) => s.locale)
  const theme = useAppStore((s) => s.theme)
  return (
    <Block title={t('sec.interface')}>
      <div className="flex flex-wrap gap-x-10 gap-y-5">
        <div>
          <div className="type-label mb-2 text-text-3 uppercase">{t('language')}</div>
          <Segmented layoutId="set-loc" value={locale} onChange={(l) => useAppStore.getState().setLocale(l)} options={LOCALES.map((l) => ({ value: l.id, label: l.label }))} />
        </div>
        <div>
          <div className="type-label mb-2 text-text-3 uppercase">{t('theme')}</div>
          <Segmented
            layoutId="set-theme"
            value={theme}
            onChange={(v) => useAppStore.getState().setTheme(v)}
            options={[
              { value: 'dark' as const, label: t('dark') },
              { value: 'light' as const, label: t('light') },
            ]}
          />
        </div>
      </div>
    </Block>
  )
}

// --- roles ------------------------------------------------------------------------------
const ROLES: Role[] = ['admin', 'operator', 'analyst']
const PERMS = ['view', 'decide', 'calibrate', 'configure'] as const

function RolesMatrix() {
  const t = useT('settings')
  const me = useAppStore((s) => s.user?.role)
  return (
    <Block title={t('sec.roles')}>
      <div className="-mx-2 overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse text-[13.5px]">
          <thead>
            <tr>
              <th />
              {ROLES.map((r) => (
                <th key={r} className={cx('px-3 py-2 text-center text-[12.5px] font-[600]', r === me ? 'text-accent' : 'text-text-2')}>
                  {t(`role.${r}`)}
                  {r === me && <span className="block text-[11px] font-[500] text-text-3">({t('you')})</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PERMS.map((p) => (
              <tr key={p} className="border-t border-line-1">
                <td className="px-3 py-3 text-text-1">{t(`perm.${p}`)}</td>
                {ROLES.map((r) => (
                  <td key={r} className={cx('px-3 py-3 text-center', r === me && 'bg-[color-mix(in_oklab,var(--accent),transparent_94%)]')}>
                    {can(r, p) ? <Icon name="check" size={16} className="inline text-accent" /> : <Icon name="minus" size={16} className="inline text-text-3" />}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Block>
  )
}

// --- audit ------------------------------------------------------------------------------
function AuditLog() {
  const t = useT('settings')
  const audit = useAppStore((s) => s.audit)
  const rows = audit.slice(0, 100)
  return (
    <Block title={t('sec.audit')} aside={<span className="type-support text-text-3">{t('auditCount', { n: rows.length })}</span>}>
      {rows.length === 0 ? (
        <div className="text-[13px] text-text-3">{t('auditEmpty')}</div>
      ) : (
        <div className="-mx-2 max-h-[420px] overflow-auto">
          <table className="w-full min-w-[640px] border-collapse text-[12.5px]">
            <thead className="sticky top-0 bg-surface-1">
              <tr className="text-left text-[11px] font-[600] tracking-[0.04em] text-text-3 uppercase">
                <th className="px-3 py-2">{t('col.time')}</th>
                <th className="px-3 py-2">{t('col.user')}</th>
                <th className="px-3 py-2">{t('col.action')}</th>
                <th className="px-3 py-2">{t('col.target')}</th>
                <th className="px-3 py-2">{t('col.details')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id} className="border-t border-line-1 align-top">
                  <td className="type-mono px-3 py-2 whitespace-nowrap text-text-3">{new Date(a.at).toLocaleTimeString([], { hour12: false })}</td>
                  <td className="px-3 py-2 text-text-1">
                    {a.user}
                    <span className="block text-[11px] text-text-3">{a.role === 'system' ? 'system' : t(`role.${a.role}`)}</span>
                  </td>
                  <td className="type-mono px-3 py-2 text-text-1">{a.action}</td>
                  <td className="type-mono px-3 py-2 text-text-2">{a.target}</td>
                  <td className="px-3 py-2 text-text-2">{a.details || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Block>
  )
}

// --- cameras ----------------------------------------------------------------------------
function CameraRegistry() {
  const t = useT('settings')
  const cameras = useWorld((s) => s.venue.cameras)
  const zones = useWorld((s) => s.venue.zones)
  const navigate = useAppStore((s) => s.navigate)
  const tone = (s: string) => (s === 'online' ? 'accent' : s === 'degraded' ? 'warning' : 'neutral')
  const calTone = (s: string) => (s === 'valid' ? 'accent' : s === 'incomplete' ? 'warning' : 'critical')
  return (
    <Block title={t('sec.cameras')}>
      <div className="-mx-2 overflow-x-auto">
        <table className="w-full min-w-[680px] border-collapse text-[13px]">
          <thead>
            <tr className="text-left text-[11px] font-[600] tracking-[0.04em] text-text-3 uppercase">
              <th className="px-3 py-2">{t('col.camera')}</th>
              <th className="px-3 py-2">{t('col.zone')}</th>
              <th className="px-3 py-2">{t('col.status')}</th>
              <th className="px-3 py-2">{t('col.calib')}</th>
              <th className="px-3 py-2 text-right">{t('col.fov')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {cameras.map((c) => (
              <tr key={c.id} className="border-t border-line-1">
                <td className="px-3 py-2.5">
                  <span className="type-mono text-[11.5px] text-text-3">{c.id}</span>
                  <span className="block text-text-1">{c.name}</span>
                  <span className="block text-[11px] text-text-3">{t('simulatedSource')}</span>
                </td>
                <td className="px-3 py-2.5 text-text-2">{zones.find((z) => z.id === c.zoneId)?.name}</td>
                <td className="px-3 py-2.5">
                  <Pill tone={tone(c.status)} dot>
                    {t(`cam.${c.status}`)}
                  </Pill>
                </td>
                <td className="px-3 py-2.5">
                  <Pill tone={calTone(c.calibration.status)}>{t(`calib.${c.calibration.status}`)}</Pill>
                </td>
                <td className="type-mono px-3 py-2.5 text-right text-text-2">{c.fovDeg}°</td>
                <td className="px-3 py-2.5 text-right">
                  <Button size="sm" variant="ghost" iconRight="chevronRight" onClick={() => navigate('cameras', { cameraId: c.id })}>
                    {t('open')}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Block>
  )
}
