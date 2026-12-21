/**
 * App-level UI state: workspace routing, theme, locale, signed-in user and a
 * local audit log. Persisted to localStorage.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type Locale = 'uz' | 'ru' | 'en'
export type Theme = 'dark' | 'light'
export type Role = 'admin' | 'operator' | 'analyst'
export type WorkspaceId = 'command' | 'cameras' | 'forecast' | 'twin' | 'incidents' | 'analytics' | 'settings'

export interface User {
  id: string
  name: string
  role: Role
}

export interface AuditEntry {
  id: string
  at: number // epoch ms
  user: string
  role: Role | 'system'
  action: string // e.g. 'incident.decision', 'zone.thresholds', 'calibration.save'
  target: string
  details: string
}

/** Cross-workspace navigation intent, e.g. open a camera at a sim timestamp. */
export interface NavIntent {
  workspace: WorkspaceId
  cameraId?: string
  zoneId?: string
  incidentId?: string
  t?: number // sim seconds
}

export type MapStatus = 'loading' | 'ok' | 'unavailable'

interface AppState {
  workspace: WorkspaceId
  /** Basemap tile status, reported by the Command Center map (not persisted). */
  mapStatus: MapStatus
  setMapStatus: (s: MapStatus) => void
  intent: NavIntent | null
  theme: Theme
  locale: Locale
  user: User | null
  audit: AuditEntry[]
  faceAnonymization: boolean
  retentionDays: number
  navigate: (workspace: WorkspaceId, intent?: Omit<NavIntent, 'workspace'>) => void
  consumeIntent: () => NavIntent | null
  setTheme: (t: Theme) => void
  setLocale: (l: Locale) => void
  signIn: (u: User) => void
  signOut: () => void
  logAudit: (action: string, target: string, details?: string) => void
  setFaceAnonymization: (v: boolean) => void
  setRetentionDays: (d: number) => void
}

const WORKSPACES: WorkspaceId[] = ['command', 'cameras', 'forecast', 'twin', 'incidents', 'analytics', 'settings']

function workspaceFromUrl(): WorkspaceId {
  const seg = window.location.pathname.replace(/^\/+/, '').split('/')[0] as WorkspaceId
  return WORKSPACES.includes(seg) ? seg : 'command'
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      workspace: workspaceFromUrl(),
      mapStatus: 'loading',
      setMapStatus: (mapStatus) => set({ mapStatus }),
      intent: null,
      theme: 'dark',
      locale: 'uz',
      user: null,
      audit: [],
      faceAnonymization: true,
      retentionDays: 30,
      navigate: (workspace, intent) => {
        if (window.location.pathname !== `/${workspace}`) window.history.pushState(null, '', `/${workspace}`)
        set({ workspace, intent: intent ? { workspace, ...intent } : null })
      },
      consumeIntent: () => {
        const i = get().intent
        if (i) set({ intent: null })
        return i
      },
      setTheme: (theme) => {
        set({ theme })
        get().logAudit('settings.theme', 'ui', theme)
      },
      setLocale: (locale) => set({ locale }),
      signIn: (user) => {
        set({ user })
        get().logAudit('auth.sign_in', user.id, user.role)
      },
      signOut: () => {
        get().logAudit('auth.sign_out', get().user?.id ?? '-', '')
        set({ user: null })
      },
      logAudit: (action, target, details = '') => {
        const u = get().user
        const entry: AuditEntry = {
          id: crypto.randomUUID(),
          at: Date.now(),
          user: u?.name ?? 'system',
          role: u?.role ?? 'system',
          action,
          target,
          details,
        }
        set({ audit: [entry, ...get().audit].slice(0, 500) })
      },
      setFaceAnonymization: (v) => {
        set({ faceAnonymization: v })
        get().logAudit('settings.face_anonymization', 'privacy', String(v))
      },
      setRetentionDays: (d) => {
        set({ retentionDays: d })
        get().logAudit('settings.retention', 'privacy', `${d}d`)
      },
    }),
    {
      name: 'voqea.app',
      partialize: (s) => ({
        theme: s.theme,
        locale: s.locale,
        user: s.user,
        audit: s.audit,
        faceAnonymization: s.faceAnonymization,
        retentionDays: s.retentionDays,
      }),
    },
  ),
)

// Keep <html data-theme / lang> in sync and support browser back/forward.
if (typeof window !== 'undefined') {
  const apply = () => {
    const { theme, locale } = useAppStore.getState()
    document.documentElement.dataset.theme = theme
    document.documentElement.lang = locale
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#080B0F' : '#F3F2EE')
  }
  apply()
  useAppStore.subscribe(apply)
  window.addEventListener('popstate', () => useAppStore.setState({ workspace: workspaceFromUrl() }))
}

export const can = (role: Role | undefined, action: 'decide' | 'configure' | 'calibrate' | 'view') => {
  if (!role) return false
  if (action === 'view') return true
  if (action === 'decide') return role === 'admin' || role === 'operator'
  if (action === 'calibrate') return role === 'admin' || role === 'operator'
  return role === 'admin'
}
