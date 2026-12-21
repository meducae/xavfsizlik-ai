import '@/i18n/common'
import { useAppStore } from '@/store/app'
import { AppShell } from '@/shell/AppShell'
import { LoginScreen } from '@/features/auth'

export default function App() {
  const user = useAppStore((s) => s.user)
  return user ? <AppShell /> : <LoginScreen />
}
