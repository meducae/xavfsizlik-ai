/** Phone chrome: compact top bar + bottom navigation with a "more" sheet. */
import { motion } from 'motion/react'
import { useState } from 'react'
import { LogoMark } from '@/brand/Logo'
import { LOCALES, useT } from '@/i18n'
import { useWorld } from '@/data/store'
import { useAppStore, type WorkspaceId } from '@/store/app'
import { Icon, type IconName } from '@/ui/Icon'
import { BottomSheet } from '@/ui/overlay'
import { Segmented, SimBadge, cx, spring } from '@/ui/primitives'
import { SearchBox } from './SearchBox'
import { Notifications } from './Notifications'
import { SimControls } from './SimControls'

const PRIMARY: { id: WorkspaceId; icon: IconName }[] = [
  { id: 'command', icon: 'command' },
  { id: 'cameras', icon: 'cameras' },
  { id: 'forecast', icon: 'forecast' },
  { id: 'incidents', icon: 'incidents' },
]
const SECONDARY: { id: WorkspaceId; icon: IconName }[] = [
  { id: 'twin', icon: 'twin' },
  { id: 'analytics', icon: 'analytics' },
  { id: 'settings', icon: 'settings' },
]

export const MOBILE_NAV_H = 76

export function MobileTopBar() {
  const tc = useT('common')
  const ts = useT('shell')
  const ws = useAppStore((s) => s.workspace)
  const [search, setSearch] = useState(false)
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-30 px-3 pt-[max(10px,env(safe-area-inset-top))]">
      <div className="pointer-events-auto flex items-center gap-2">
        <div className="material flex h-12 min-w-0 flex-1 items-center gap-2.5 rounded-[20px] pr-2 pl-2.5">
          <LogoMark size={28} />
          {/* the bottom nav already names the workspace; on narrow phones the sim badge takes priority */}
          <span className="hidden min-w-0 flex-1 truncate font-display text-[15px] font-[600] tracking-[-0.01em] text-text-1 min-[440px]:block">{tc(`ws.${ws}`)}</span>
          <SimBadge label={tc('simMode')} className="max-[439px]:mr-auto" />
          <button onClick={() => setSearch(true)} className="grid h-9 w-9 place-items-center rounded-[13px] text-text-2" aria-label={ts('searchShort')}>
            <Icon name="search" size={19} />
          </button>
        </div>
        <Notifications />
      </div>
      <BottomSheet open={search} onClose={() => setSearch(false)} label={ts('searchShort')} peek={0.7} full={0.9}>
        <div className="px-4 pb-6">
          <SearchBox compact onDone={() => setSearch(false)} />
        </div>
      </BottomSheet>
    </div>
  )
}

export function MobileNav() {
  const tc = useT('common')
  const ts = useT('shell')
  const ws = useAppStore((s) => s.workspace)
  const navigate = useAppStore((s) => s.navigate)
  const theme = useAppStore((s) => s.theme)
  const setTheme = useAppStore((s) => s.setTheme)
  const locale = useAppStore((s) => s.locale)
  const setLocale = useAppStore((s) => s.setLocale)
  const user = useAppStore((s) => s.user)
  const signOut = useAppStore((s) => s.signOut)
  const openIncidents = useWorld((s) => s.incidents.filter((i) => i.status === 'open').length)
  const [more, setMore] = useState(false)
  const moreActive = SECONDARY.some((s) => s.id === ws)

  const item = (id: WorkspaceId | 'more', icon: IconName, label: string, active: boolean, onClick: () => void, badge?: number) => (
    <button key={id} onClick={onClick} className={cx('relative flex flex-1 flex-col items-center justify-center gap-1 rounded-[18px] py-1.5', active ? 'text-text-1' : 'text-text-3')} aria-current={active ? 'page' : undefined}>
      {active && <motion.span layoutId="mnav-active" transition={spring} className="absolute inset-x-1.5 inset-y-0 -z-0 rounded-[18px] bg-surface-i" />}
      <span className="relative z-10">
        <Icon name={icon} size={22} strokeWidth={active ? 1.8 : 1.6} />
        {!!badge && (
          <span className="absolute -top-1 -right-2 grid h-[15px] min-w-[15px] place-items-center rounded-full bg-critical px-1 text-[9.5px] font-[700] text-white">{badge}</span>
        )}
      </span>
      <span className="relative z-10 max-w-full truncate px-0.5 text-[10.5px] font-[560]">{label}</span>
    </button>
  )

  return (
    <>
      <nav className="material-strong absolute inset-x-2 bottom-[max(8px,env(safe-area-inset-bottom))] z-40 flex h-[64px] items-stretch gap-0.5 rounded-[26px] px-1.5 py-1.5">
        {PRIMARY.map((n) => item(n.id, n.icon, n.id === 'command' ? ts('commandShort') : tc(`ws.${n.id}`), ws === n.id && !more, () => navigate(n.id), n.id === 'incidents' ? openIncidents : undefined))}
        {item('more', 'more', ts('more'), moreActive || more, () => setMore(true))}
      </nav>
      <BottomSheet open={more} onClose={() => setMore(false)} label={ts('menu')} peek={0.62} full={0.86}>
        <div className="flex flex-col gap-4 px-4 pb-8">
          <div className="grid grid-cols-3 gap-2">
            {SECONDARY.map((n) => (
              <button
                key={n.id}
                onClick={() => {
                  navigate(n.id)
                  setMore(false)
                }}
                className={cx('flex flex-col items-center gap-2 rounded-[20px] py-4', ws === n.id ? 'bg-accent-soft text-accent' : 'bg-surface-2 text-text-2')}
              >
                <Icon name={n.icon} size={22} />
                <span className="text-[12px] font-[560]">{tc(`ws.${n.id}`)}</span>
              </button>
            ))}
          </div>
          <SimControls compact />
          <div className="flex items-center justify-between">
            <span className="type-support text-text-3">{ts('theme')}</span>
            <Segmented layoutId="m-theme" size="sm" value={theme} onChange={setTheme} options={[{ value: 'dark', label: ts('themeDark') }, { value: 'light', label: ts('themeLight') }]} />
          </div>
          <div className="flex items-center justify-between">
            <span className="type-support text-text-3">{ts('language')}</span>
            <Segmented layoutId="m-lang" size="sm" value={locale} onChange={setLocale} options={LOCALES.map((l) => ({ value: l.id, label: l.short }))} />
          </div>
          <div className="flex items-center justify-between rounded-[18px] bg-surface-2 px-4 py-3">
            <div>
              <div className="type-card">{user?.name}</div>
              <div className="type-support text-text-3">{user ? ts(`role_${user.role}`) : ''}</div>
            </div>
            <button onClick={signOut} className="flex items-center gap-2 text-[13px] text-text-2">
              <Icon name="logout" size={17} />
              {ts('signOut')}
            </button>
          </div>
          <p className="type-support text-text-3">{tc('simModeHint')}</p>
        </div>
      </BottomSheet>
    </>
  )
}
