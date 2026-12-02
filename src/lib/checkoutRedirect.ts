import type { CheckoutResponse } from '../types'

/**
 * Where to send the browser after a checkout session is created.
 *
 * The Mock provider builds its checkout link from the backend's `Frontend:Url` setting, which
 * can point at a different port than the app is actually served from (e.g. 3000 vs Vite's 4000),
 * leaving the user on a dead page. The mock checkout screen is one of our own routes, so keep
 * the user on the current origin and use only the link's path. Real providers (Stripe) are
 * external and their URL is used unchanged.
 */
export function checkoutRedirectUrl(d: Pick<CheckoutResponse, 'url' | 'provider'>, origin = window.location.origin): string {
  if (d.provider !== 'Mock') return d.url
  try {
    const u = new URL(d.url, origin)
    return `${origin}${u.pathname}${u.search}${u.hash}`
  } catch {
    return d.url
  }
}
