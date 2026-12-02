import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { clearPendingIntent, postAuthDestination } from '../../lib/pendingIntent'

/**
 * Sends a just-signed-in user to postAuthDestination and uses up the homepage intent, so it is followed once.
 * The destination is fixed on first render; clearing the intent afterwards cannot change where they go.
 */
export function RedirectAfterAuth({ routerState }: { routerState: unknown }) {
  const [to] = useState(() => postAuthDestination(routerState))
  useEffect(() => { clearPendingIntent() }, [])
  return <Navigate to={to} replace />
}
