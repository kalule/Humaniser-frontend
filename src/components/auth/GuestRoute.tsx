import { Outlet, useLocation } from 'react-router-dom'
import { useAuthStore } from '../../store/authStore'
import { RedirectAfterAuth } from './RedirectAfterAuth'

// Signed-in users never see login/register: they go where they were heading (a homepage topic, or the page
// that sent them to log in), else the app. Every sign-in path (email, register, Google) ends here.
export function GuestRoute() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const location = useLocation()
  if (isAuthenticated) return <RedirectAfterAuth routerState={location.state} />
  return <Outlet />
}
