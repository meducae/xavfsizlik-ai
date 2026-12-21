/**
 * Login — demo authentication for simulation mode. The role chosen here only
 * sets interface permissions (see `can()`); every sign-in is audit-logged.
 */
import { motion } from 'motion/react'
import { useMemo, useState } from 'react'
import { useWorld } from '@/data/store'
import { useT, LOCALES } from '@/i18n'
import { useAppStore, type Role } from '@/store/app'
import { Logo } from '@/brand/Logo'
import { Icon, type IconName } from '@/ui/Icon'
import { Button, Panel, Segmented, SimBadge, cx, spring } from '@/ui/primitives'
import { riskVar } from '@/ui/risk'
import './i18n'

const ROLES: { id: Role; icon: IconName }[] = [
  { id: 'operator', icon: 'command' },
  { id: 'analyst', icon: 'analytics' },
  { id: 'admin', icon: 'shield' },
]

export function LoginScreen() {
  const t = useT('auth')
  const tc = useT('common')
  const locale = useAppStore((s) => s.locale)
  const setLocale = useAppStore((s) => s.setLocale)
  const signIn = useAppStore((s) => s.signIn)
  const [role, setRole] = useState<Role>('operator')
  const [name, setName] = useState('')

  const submit = () => {
    const display = name.trim() || t(`defaultName.${role}`)
    signIn({ id: `${role}-${Date.now().toString(36)}`, name: display, role })
  }

  return (
    <div className="relative h-full w-full overflow-y-auto bg-bg">
      <div className="mx-auto grid min-h-full max-w-[1320px] grid-cols-1 items-center gap-10 px-6 py-10 md:px-10 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16 lg:py-12">
        {/* brand + live network */}
        <section className="order-2 flex min-w-0 flex-col gap-8 lg:order-1">
          <Logo size={40} animated />
          <div>
            <h1 className="type-display-xl max-w-[640px] text-text-1 max-md:text-[38px]">{t('heading')}</h1>
            <p className="type-body mt-4 max-w-[520px] text-[15.5px] text-text-2">{t('lead')}</p>
          </div>
          <NetworkPreview />
          <p className="type-support flex max-w-[560px] items-start gap-2 text-text-3">
            <Icon name="shield" size={16} className="mt-px shrink-0" />
            {t('privacy')}
          </p>
        </section>

        {/* sign-in card */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} className="order-1 lg:order-2">
          <Panel strong className="mx-auto w-full max-w-[460px] rounded-[var(--radius-modal)] p-7 md:p-8">
            <div className="flex items-center justify-between gap-3">
              <h2 className="type-page">{t('signInTitle')}</h2>
              <Segmented layoutId="login-locale" size="sm" value={locale} onChange={setLocale} options={LOCALES.map((l) => ({ value: l.id, label: l.short }))} />
            </div>

            <div className="mt-6">
              <div className="type-label text-text-3 uppercase">{t('roleLabel')}</div>
              <div className="mt-2.5 space-y-2" role="radiogroup" aria-label={t('roleLabel')}>
                {ROLES.map((r) => {
                  const active = role === r.id
                  return (
                    <button
                      key={r.id}
                      role="radio"
                      aria-checked={active}
                      onClick={() => setRole(r.id)}
                      className={cx('relative flex w-full items-start gap-3.5 rounded-[20px] p-3.5 text-left transition-colors duration-150', !active && 'hover:bg-surface-2')}
                    >
                      {active && <motion.span layoutId="login-role" transition={spring} className="absolute inset-0 rounded-[20px] bg-surface-2 shadow-[inset_0_0_0_1.5px_color-mix(in_oklab,var(--accent),transparent_45%)]" />}
                      <span className={cx('relative grid h-10 w-10 shrink-0 place-items-center rounded-[14px]', active ? 'bg-accent-soft text-accent' : 'bg-surface-i text-text-2')}>
                        <Icon name={r.icon} size={19} />
                      </span>
                      <span className="relative min-w-0">
                        <span className="type-card block text-text-1">{t(`role.${r.id}`)}</span>
                        <span className="type-support mt-0.5 block text-text-3">{t(`roleBody.${r.id}`)}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            <label className="mt-5 block">
              <span className="type-label text-text-3 uppercase">{t('nameLabel')}</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submit()}
                placeholder={t(`defaultName.${role}`)}
                maxLength={40}
                className="mt-2 h-12 w-full rounded-[var(--radius-input)] bg-surface-2 px-4 text-[14.5px] text-text-1 shadow-[inset_0_0_0_1px_var(--line-2)] outline-none placeholder:text-text-3 focus-visible:shadow-[inset_0_0_0_1.5px_var(--accent)]"
              />
            </label>

            <Button variant="primary" size="lg" className="mt-6 w-full" iconRight="chevronRight" onClick={submit}>
              {t('signIn')}
            </Button>

            <div className="mt-6 rounded-[18px] bg-sim-soft px-4 py-3.5">
              <div className="flex items-center gap-2">
                <SimBadge label={tc('simMode')} />
                <span className="text-[12.5px] font-[600] text-sim">{t('demoTitle')}</span>
              </div>
              <p className="type-support mt-2 text-text-2">{t('demoBody')}</p>
            </div>
          </Panel>
          <p className="type-support mt-4 text-center text-text-3">{t('footer')}</p>
        </motion.div>
      </div>
    </div>
  )
}

/** Live schematic of the simulated zone network (real simulator output). */
function NetworkPreview() {
  const tc = useT('common')
  const zones = useWorld((s) => s.venue.zones)
  const links = useWorld((s) => s.venue.links)
  const rt = useWorld((s) => s.zones)
  const lr = useWorld((s) => s.links)
  const W = 560
  const H = 230
  const proj = useMemo(() => {
    const xs = zones.map((z) => z.centroid[0])
    const ys = zones.map((z) => z.centroid[1])
    const [x0, x1] = [Math.min(...xs), Math.max(...xs)]
    const [y0, y1] = [Math.min(...ys), Math.max(...ys)]
    return (p: [number, number]) => [40 + ((p[0] - x0) / (x1 - x0 || 1)) * (W - 80), H - 34 - ((p[1] - y0) / (y1 - y0 || 1)) * (H - 70)] as const
  }, [zones])
  const pos = Object.fromEntries(zones.map((z) => [z.id, proj(z.centroid)]))
  return (
    <div className="relative max-w-[600px]">
      <SimBadge label={tc('simMode')} />
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Zone network">
        <style>{`@keyframes vq-dash{to{stroke-dashoffset:-24}} .vq-flow{animation:vq-dash 1.6s linear infinite} @media (prefers-reduced-motion: reduce){.vq-flow{animation:none}}`}</style>
        {links
          .filter((l) => l.from !== 'outside' && l.to !== 'outside')
          .map((l) => {
            const a = pos[l.from]
            const b = pos[l.to]
            const rate = lr[l.id]?.ratePmin ?? 0
            const mx = (a[0] + b[0]) / 2 + (b[1] - a[1]) * 0.18
            const my = (a[1] + b[1]) / 2 - (b[0] - a[0]) * 0.18
            return (
              <path
                key={l.id}
                d={`M${a[0]} ${a[1]} Q${mx} ${my} ${b[0]} ${b[1]}`}
                fill="none"
                stroke="var(--text-3)"
                strokeOpacity={0.55}
                strokeWidth={0.8 + Math.min(3, rate / 80)}
                strokeDasharray="2 10"
                strokeLinecap="round"
                className="vq-flow"
              />
            )
          })}
        {zones.map((z) => {
          const [x, y] = pos[z.id]
          const r = rt[z.id]
          const load = r?.load ?? null
          const color = riskVar[r?.risk ?? 'unknown']
          const rad = 7 + Math.sqrt(z.capacity) * 0.32
          return (
            <g key={z.id}>
              <circle cx={x} cy={y} r={rad} fill="var(--surface-2)" stroke="var(--line-3)" />
              {load !== null ? (
                <circle cx={x} cy={y} r={Math.max(2, rad * Math.min(1, Math.sqrt(load)))} fill={color} fillOpacity={0.85} />
              ) : (
                <circle cx={x} cy={y} r={rad - 3} fill="none" stroke="var(--text-3)" strokeDasharray="2 3" />
              )}
              <text x={x} y={y + rad + 14} textAnchor="middle" fontSize={10.5} fill="var(--text-3)" fontFamily="var(--font-ui)">
                {z.name.length > 24 ? `${z.name.slice(0, 22)}…` : z.name}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}
