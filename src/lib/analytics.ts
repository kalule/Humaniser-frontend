// Product analytics events. There is no analytics provider today, and the Privacy and Cookie policies say none
// is used, so track() sends nothing anywhere: it records the event in this tab and announces it as a DOM event
// ("humaniser:analytics") that a provider adapter can subscribe to later. Wiring a provider also needs a
// consent banner and policy updates; nothing here sets cookies or makes network requests.

export type AnalyticsEvent =
  | { name: 'homepage_view' }
  | { name: 'hero_cta_click'; signedIn: boolean; kind: string }
  | { name: 'topic_submit'; kind: string; signedIn: boolean }
  | { name: 'feature_interaction'; tool?: string; section: string; action: 'link' | 'tab' }
  | { name: 'pricing_view' }
  | { name: 'pricing_cta_click'; tier: string; interval: 'Monthly' | 'Annual' }
  | { name: 'registration_start'; method: 'email' | 'google'; fromHomepage: boolean }
  | { name: 'registration_complete'; method: 'email' | 'google' }
  // Known reliably only on the server (first project, confirmed payment): see the Phase 4 report.

export const ANALYTICS_DOM_EVENT = 'humaniser:analytics'
const BUFFER_LIMIT = 50
const buffer: (AnalyticsEvent & { at: number })[] = []

export function track(event: AnalyticsEvent): void {
  const entry = { ...event, at: Date.now() }
  buffer.push(entry)
  if (buffer.length > BUFFER_LIMIT) buffer.shift()
  try {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(ANALYTICS_DOM_EVENT, { detail: entry }))
  } catch { /* CustomEvent unavailable: the buffer still has it */ }
  if (import.meta.env.DEV && import.meta.env.MODE !== 'test') console.debug('[analytics]', entry)
}

/** Events recorded in this tab (newest last), for tests and a future provider's catch-up. */
export function recordedEvents(): readonly (AnalyticsEvent & { at: number })[] {
  return buffer
}

export function clearRecordedEvents(): void {
  buffer.length = 0
}
