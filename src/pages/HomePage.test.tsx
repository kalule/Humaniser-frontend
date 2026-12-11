// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import HomePage from './HomePage'
import { useAuthStore } from '../store/authStore'
import { NAV_ITEMS } from '../config/navigation'
import { isToolEnabled } from '../config/features'
import { SEEDED_PLANS } from '../test/plansFixture'
import { clearRecordedEvents, recordedEvents } from '../lib/analytics'

vi.mock('../api/subscription', () => ({ subscriptionApi: { getPlans: () => Promise.resolve({ data: SEEDED_PLANS }) } }))

const PUBLIC_ROUTES = ['/', '/login', '/register', '/pricing', '/about', '/contact', '/feedback', '/privacy', '/terms', '/cookies', '/popia', '/app']

function Where() { const l = useLocation(); return <p data-testid="where">{l.pathname}|{JSON.stringify(l.state)}</p> }

function renderHome() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => { clearRecordedEvents(); useAuthStore.setState({ isAuthenticated: false, isLoading: false, user: null, token: null }) })
afterEach(cleanup)

describe('HomePage', () => {
  it('has one h1 and every section heading', () => {
    renderHome()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    for (const h of ['Real tools, doing real work', 'From research question to submission', 'Work you can understand, check and defend', 'Wherever you are in your degree', 'One workspace, not a pile of tabs', 'Start free, upgrade when you need more', 'Frequently asked questions']) {
      expect(screen.getByRole('heading', { level: 2, name: h })).toBeTruthy()
    }
  })

  it('links only to real pages, app tools or on-page sections', () => {
    const { container } = renderHome()
    const toolLinks = new Set(NAV_ITEMS.map(t => t.link))
    const ids = new Set(Array.from(container.querySelectorAll('[id]'), e => e.id))
    for (const a of Array.from(container.querySelectorAll('a[href]'))) {
      const href = a.getAttribute('href')!
      if (href.startsWith('#')) expect(ids.has(href.slice(1)), href).toBe(true)
      else expect(PUBLIC_ROUTES.includes(href) || toolLinks.has(href), href).toBe(true)
    }
  })

  it('shows Beta exactly where the app sidebar does', () => {
    renderHome()
    const grid = screen.getByRole('heading', { level: 2, name: /tools for academic work/ }).closest('section')!
    const links = within(grid).getAllByRole('link')
    // The grid follows the launch flags as the sidebar does: a tool held back (Thesis Studio, 2026-12-06) is not offered.
    for (const t of NAV_ITEMS) {
      const link = links.find(a => a.textContent?.includes(t.description))
      if (!isToolEnabled(t.id)) { expect(link, t.label).toBeUndefined(); continue }
      expect(link, t.label).toBeTruthy()
      expect(link!.textContent!.includes('Beta'), t.label).toBe(t.badge === 'Beta')
    }
  })

  it('sends a signed-out visitor to register with the tool as the destination', async () => {
    renderHome()
    const grid = screen.getByRole('heading', { level: 2, name: /tools for academic work/ }).closest('section')!
    await userEvent.click(within(grid).getByRole('link', { name: /Verify Citations/ }))
    expect(screen.getByTestId('where').textContent).toBe('/register|{"from":"/app/citation-check"}')
  })

  it('prices plans from the API, monthly or annual, with the API feature lines', async () => {
    renderHome()
    const pricing = screen.getByRole('heading', { level: 2, name: /Start free, upgrade/ }).closest('section')!
    expect(await within(pricing).findByRole('heading', { level: 3, name: 'Starter' })).toBeTruthy()
    expect(within(pricing).getByText('$10')).toBeTruthy()
    expect(within(pricing).getAllByText('Every tool in the workspace')).toHaveLength(3)
    await userEvent.click(within(pricing).getByRole('radio', { name: /Annual/ }))
    expect(within(pricing).getByText('$8')).toBeTruthy()
    expect(within(pricing).getByText(/Billed \$96 a year, save 20%/)).toBeTruthy()
    await userEvent.click(within(pricing).getByRole('link', { name: 'Choose Starter' }))
    expect(screen.getByTestId('where').textContent).toBe('/register|{"from":"/app/upgrade"}')
    expect(recordedEvents().map(e => e.name)).toContain('pricing_cta_click')
  })

  it('records the homepage view and tool clicks', async () => {
    renderHome()
    expect(recordedEvents()[0]?.name).toBe('homepage_view')
    const grid = screen.getByRole('heading', { level: 2, name: /tools for academic work/ }).closest('section')!
    await userEvent.click(within(grid).getByRole('link', { name: /Reviewer/ }))
    expect(recordedEvents().at(-1)).toMatchObject({ name: 'feature_interaction', tool: '/app/reviewer', section: 'tools' })
  })
})
