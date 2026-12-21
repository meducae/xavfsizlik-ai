/**
 * Application shell. Floating nav rail + top controls (desktop) or compact
 * top bar + bottom nav (phone). Workspaces render full-bleed underneath and
 * should keep their content inside these CSS variables:
 *   --shell-left   space taken by the rail (96px desktop, 0 phone)
 *   --shell-top    space taken by the top controls (72px)
 *   --shell-bottom space taken by the phone bottom nav (0 desktop)
 */
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import type { CSSProperties, JSX } from 'react'
import { useAppStore, type WorkspaceId } from '@/store/app'
import { useIsMobile } from '@/ui/overlay'
import { CommandWorkspace } from '@/features/command'
import { ForecastWorkspace } from '@/features/forecast'
import { CamerasWorkspace } from '@/features/cameras'
import { IncidentsWorkspace } from '@/features/incidents'
import { AnalyticsWorkspace } from '@/features/analytics'
import { SettingsWorkspace } from '@/features/settings'
import { TwinWorkspace } from '@/features/twin'
import { NavRail } from './NavRail'
import { TopBar } from './TopBar'
import { MobileNav, MobileTopBar } from './MobileNav'
import './i18n'

export { NAV } from './NavRail'

const VIEWS: Record<WorkspaceId, () => JSX.Element> = {
  command: CommandWorkspace,
  forecast: ForecastWorkspace,
  cameras: CamerasWorkspace,
  incidents: IncidentsWorkspace,
  analytics: AnalyticsWorkspace,
  settings: SettingsWorkspace,
  twin: TwinWorkspace,
}

export function AppShell() {
  const ws = useAppStore((s) => s.workspace)
  const mobile = useIsMobile()
  const reduce = useReducedMotion()
  const View = VIEWS[ws]
  const vars = {
    '--shell-left': mobile ? '0px' : '96px',
    '--shell-top': mobile ? 'calc(70px + env(safe-area-inset-top))' : '72px',
    '--shell-bottom': mobile ? 'calc(84px + env(safe-area-inset-bottom))' : '0px',
  } as CSSProperties
  return (
    <div className="relative h-full w-full overflow-hidden bg-bg" style={vars}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.main
          key={ws}
          className="absolute inset-0"
          initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.992, filter: 'blur(4px)' }}
          animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 1.004, filter: 'blur(2px)' }}
          transition={{ duration: reduce ? 0 : 0.42, ease: [0.22, 1, 0.36, 1] }}
        >
          <View />
        </motion.main>
      </AnimatePresence>
      {mobile ? (
        <>
          <MobileTopBar />
          <MobileNav />
        </>
      ) : (
        <>
          <NavRail />
          <TopBar />
        </>
      )}
    </div>
  )
}
