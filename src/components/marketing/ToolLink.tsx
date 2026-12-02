import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuthStore } from '../../store/authStore'
import { AUTH_LINKS } from '../../content/home/site'
import { track } from '../../lib/analytics'

/**
 * A link to an app tool. Signed in: straight to the tool. Signed out: to register, carrying the tool as the
 * destination (router state `from`), which GuestRoute follows once the account exists or they log in.
 */
export function ToolLink({ to, className, children, ariaLabel, section }: { to: string; className?: string; children: ReactNode; ariaLabel?: string; section: string }) {
  const isAuthenticated = useAuthStore(s => s.isAuthenticated)
  const onClick = () => track({ name: 'feature_interaction', tool: to, section, action: 'link' })
  return isAuthenticated
    ? <Link to={to} className={className} aria-label={ariaLabel} onClick={onClick}>{children}</Link>
    : <Link to={AUTH_LINKS.register} state={{ from: to }} className={className} aria-label={ariaLabel} onClick={onClick}>{children}</Link>
}
