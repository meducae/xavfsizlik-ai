/**
 * Floating navigation rail. 72 px collapsed; expands with labels on hover
 * intent. Active indicator slides between items (shared layoutId).
 */
import { AnimatePresence, motion } from 'motion/react'
import { useRef, useState } from 'react'
import { LogoMark, Wordmark } from '@/brand/Logo'
import { LOCALES, useT } from '@/i18n'
import { useAppStore, type WorkspaceId } from '@/store/app'
import { Icon, type IconName } from '@/ui/Icon'
import { Tooltip, Popover } from '@/ui/overlay'
import { cx, spring } from '@/ui/primitives'
import { useWorld } from '@/data/store'

export const NAV: { id: WorkspaceId; icon: IconName }[] = [
  { id: 'command', icon: 'command' },
  { id: 'cameras', icon: 'cameras' },
  { id: 'forecast', icon: 'forecast' },
  { id: 'twin', icon: 'twin' },
  { id: 'incidents', icon: 'incidents' },
  { id: 'analytics', icon: 'analytics' },
  { id: 'settings', icon: 'settings' },
]

const COLLAPSED = 72
const EXPANDED = 228

export function NavRail() {
  const ws = useAppStore((s) => s.workspace)
  const navigate = useAppStore((s) => s.navigate)
  const t = useT('common')
  const [expanded, setExpanded] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const openIncidents = useWorld((s) => s.incidents.filter((i) => i.status === 'open').length)

  const enter = () => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setExpanded(true), 260)
  }
  const leave = () => {
    window.clearTimeout(timer.current)
    setExpanded(false)
  }

  return (
    <motion.nav
      aria-label="VOQEA"
      onMouseEnter={enter}
      onMouseLeave={leave}
      initial={false}
      animate={{ width: expanded ? EXPANDED : COLLAPSED }}
      transition={{ type: 'spring', stiffness: 380, damping: 36 }}
      className="material squircle absolute top-3 bottom-3 left-3 z-40 flex flex-col overflow-hidden rounded-[28px] py-3"
    >
      <button
        onClick={() => navigate('command')}
        className="mx-[14px] mb-3 flex h-11 shrink-0 items-center gap-3 rounded-[15px] pl-[2px]"
        aria-label="VOQEA AI"
      >
        <span className="grid h-10 w-10 shrink-0 place-items-center">
          <LogoMark size={34} animated />
        </span>
        <AnimatePresence>
          {expanded && (
            <motion.span initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -6 }} transition={{ duration: 0.18 }}>
              <Wordmark className="text-[17px] whitespace-nowrap text-text-1" />
            </motion.span>
          )}
        </AnimatePresence>
      </button>
      <div className="mx-[18px] mb-2 h-px shrink-0 bg-line-1" />

      <ul className="flex flex-1 flex-col gap-1 px-[14px]">
        {NAV.map((n) => {
          const active = ws === n.id
          return (
            <li key={n.id}>
              <Tooltip label={t(`ws.${n.id}`)} disabled={expanded}>
                <button
                  onClick={() => navigate(n.id)}
                  aria-current={active ? 'page' : undefined}
                  aria-label={t(`ws.${n.id}`)}
                  className={cx(
                    'group relative flex h-11 items-center gap-3 rounded-[16px] pl-[11px] transition-colors duration-150',
                    active ? 'text-text-1' : 'text-text-3 hover:text-text-1',
                  )}
                  style={{ width: expanded ? EXPANDED - 28 : 44 }}
                >
                  {active && (
                    <motion.span
                      layoutId="nav-active"
                      transition={spring}
                      className="absolute inset-0 -z-0 rounded-[16px] bg-surface-i shadow-[inset_0_1px_0_var(--highlight)]"
                    />
                  )}
                  {active && <motion.span layoutId="nav-tick" transition={spring} className="absolute top-3 bottom-3 -left-[14px] w-[3px] rounded-r-full bg-accent" />}
                  <span className="relative z-10 grid h-[22px] w-[22px] shrink-0 place-items-center">
                    <Icon name={n.icon} size={21} strokeWidth={active ? 1.8 : 1.6} />
                    {n.id === 'incidents' && openIncidents > 0 && (
                      <span className="absolute -top-1 -right-1.5 grid h-[15px] min-w-[15px] place-items-center rounded-full bg-critical px-1 text-[9.5px] font-[700] text-white tabular shadow-[0_0_0_2px_var(--surface-1)]">
                        {openIncidents}
                      </span>
                    )}
                  </span>
                  <span
                    className={cx(
                      'relative z-10 text-[13.5px] font-[550] whitespace-nowrap transition-opacity duration-200',
                      expanded ? 'opacity-100' : 'opacity-0',
                    )}
                  >
                    {t(`ws.${n.id}`)}
                  </span>
                </button>
              </Tooltip>
            </li>
          )
        })}
      </ul>

      <RailFooter expanded={expanded} />
    </motion.nav>
  )
}

function RailFooter({ expanded }: { expanded: boolean }) {
  const theme = useAppStore((s) => s.theme)
  const setTheme = useAppStore((s) => s.setTheme)
  const locale = useAppStore((s) => s.locale)
  const setLocale = useAppStore((s) => s.setLocale)
  const user = useAppStore((s) => s.user)
  const signOut = useAppStore((s) => s.signOut)
  const ts = useT('shell')
  const [open, setOpen] = useState(false)
  const userRef = useRef<HTMLButtonElement>(null)
  const nextLocale = LOCALES[(LOCALES.findIndex((l) => l.id === locale) + 1) % LOCALES.length]
  const initials = (user?.name ?? '?')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  const row = 'flex h-10 items-center gap-3 rounded-[14px] pl-[11px] text-text-3 transition-colors hover:bg-surface-i hover:text-text-1'
  const w = { width: expanded ? EXPANDED - 28 : 44 }
  return (
    <div className="flex flex-col gap-1 px-[14px] pt-2">
      <div className="mx-1 mb-1 h-px bg-line-1" />
      <Tooltip label={`${ts('theme')}: ${theme === 'dark' ? ts('themeLight') : ts('themeDark')}`} disabled={expanded}>
        <button className={row} style={w} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={ts('theme')}>
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={20} className="shrink-0" />
          <span className={cx('text-[13px] font-[520] whitespace-nowrap', expanded ? 'opacity-100' : 'opacity-0')}>
            {theme === 'dark' ? ts('themeLight') : ts('themeDark')}
          </span>
        </button>
      </Tooltip>
      <Tooltip label={`${ts('language')}: ${nextLocale.label}`} disabled={expanded}>
        <button className={row} style={w} onClick={() => setLocale(nextLocale.id)} aria-label={ts('language')}>
          <span className="grid h-5 w-5 shrink-0 place-items-center font-mono text-[11px] font-[600] tracking-wide">{LOCALES.find((l) => l.id === locale)?.short}</span>
          <span className={cx('text-[13px] font-[520] whitespace-nowrap', expanded ? 'opacity-100' : 'opacity-0')}>{nextLocale.label}</span>
        </button>
      </Tooltip>
      <button ref={userRef} className={cx(row, 'pl-[7px]')} style={w} onClick={() => setOpen((o) => !o)} aria-label={user?.name ?? 'user'}>
        <span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-accent-dark text-[11.5px] font-[650] text-accent">{initials}</span>
        <span className={cx('flex min-w-0 flex-col items-start leading-tight', expanded ? 'opacity-100' : 'opacity-0')}>
          <span className="truncate text-[13px] font-[560] text-text-1">{user?.name}</span>
          <span className="text-[11.5px] text-text-3">{user ? ts(`role_${user.role}`) : ''}</span>
        </span>
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={userRef} side="right" width={240}>
        <div className="p-2">
          <div className="px-3 py-2.5">
            <div className="type-card text-text-1">{user?.name}</div>
            <div className="type-support text-text-3">{user ? ts(`role_${user.role}`) : ''}</div>
          </div>
          <button
            className="flex h-10 w-full items-center gap-2.5 rounded-[13px] px-3 text-[13.5px] text-text-2 hover:bg-surface-i hover:text-text-1"
            onClick={() => {
              setOpen(false)
              signOut()
            }}
          >
            <Icon name="logout" size={18} />
            {ts('signOut')}
          </button>
        </div>
      </Popover>
    </div>
  )
}
