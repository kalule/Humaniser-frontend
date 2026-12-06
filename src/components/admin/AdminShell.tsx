import type { ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, LogOut } from 'lucide-react'
import { cn } from '../../lib/utils'
import { useAuthStore } from '../../store/authStore'
import { authApi } from '../../api/auth'

const TABS = [
  { label: 'Overview', to: '/admin' },
  { label: 'Users', to: '/admin/users' },
  { label: 'Subscriptions', to: '/admin/subscriptions' },
  { label: 'Payments', to: '/admin/payments' },
  { label: 'Points', to: '/admin/points' },
  { label: 'Communications', to: '/admin/communications' },
  { label: 'Plans', to: '/admin/plans' },
  { label: 'Audit Log', to: '/admin/audit-log' },
]

export function AdminShell({ children }: { children: ReactNode }) {
  const location = useLocation()
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const logout = useAuthStore((s) => s.logout)

  // Same sign-out as the app's account menu: end the server session (clears the refresh cookie),
  // then clear the local session even if that call fails.
  const handleLogout = async () => {
    try { await authApi.logout() } catch { /* ignore */ }
    logout()
    navigate('/login')
  }

  return (
    <div className="theme-legacy-dark min-h-screen bg-dark">
      <div className="border-b border-border px-4 sm:px-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center justify-between py-4">
            <div>
              <h1 className="text-lg font-bold text-text-main">Admin</h1>
              <p className="text-xs text-muted">Operational management — not visible to normal users</p>
            </div>
            <div className="flex items-center gap-4">
              {user?.email && <span className="hidden sm:inline text-xs text-muted">{user.email}</span>}
              <Link
                to="/app"
                className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-text-main transition-colors"
              >
                <ArrowLeft size={13} />
                Back to app
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border text-xs text-muted hover:text-text-main hover:border-text-main/40 transition-colors"
              >
                <LogOut size={13} />
                Log out
              </button>
            </div>
          </div>
          <nav className="flex gap-1 -mb-px overflow-x-auto">
            {TABS.map((tab) => {
              const active = tab.to === '/admin' ? location.pathname === '/admin' : location.pathname.startsWith(tab.to)
              return (
                <Link
                  key={tab.to}
                  to={tab.to}
                  className={cn(
                    'px-3.5 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap',
                    active
                      ? 'border-primary text-text-main'
                      : 'border-transparent text-muted hover:text-text-main',
                  )}
                >
                  {tab.label}
                </Link>
              )
            })}
          </nav>
        </div>
      </div>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">{children}</div>
    </div>
  )
}
