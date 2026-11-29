// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { makeCriterion, makeDetail } from '../../components/systematicReview/testFixtures'
import type { SystematicReviewDetail } from '../../types/systematicReview'

const api = vi.hoisted(() => ({
  getDetail: vi.fn(),
  getProtocolAmendments: vi.fn(),
  getSourceAvailability: vi.fn(),
  updateCriterion: vi.fn(),
  markCheckpointReviewed: vi.fn(),
}))
vi.mock('../../api/systematicReview', () => ({ systematicReviewApi: api }))

import { useSystematicReviewStore } from '../../store/systematicReviewStore'
import SystematicReviewWorkspacePage from './SystematicReviewWorkspacePage'

function renderAt(detail: SystematicReviewDetail, step = 'eligibility') {
  api.getDetail.mockResolvedValue(detail)
  return render(
    <MemoryRouter initialEntries={[`/app/systematic-review/${detail.id}?step=${step}`]}>
      <Routes><Route path="/app/systematic-review/:id" element={<SystematicReviewWorkspacePage />} /></Routes>
    </MemoryRouter>,
  )
}

const purpleButtons = () => screen.getAllByRole('button').filter(b => b.className.split(/\s+/).includes('bg-purple-accent'))

beforeEach(() => {
  vi.clearAllMocks()
  useSystematicReviewStore.setState({ details: {} })
  api.getProtocolAmendments.mockResolvedValue([])
  api.getSourceAvailability.mockResolvedValue([])
})
afterEach(cleanup)

describe('Systematic Review workspace shell', () => {
  it('never says "Not saved yet" on a loaded review', async () => {
    renderAt(makeDetail({ criteria: [makeCriterion()] }))
    expect((await screen.findByTestId('save-status')).textContent).toContain('All changes saved')
    expect(screen.queryByText(/Not saved yet/)).toBeNull()
  })

  it('shows step states in the stepper, with Deduplication locked until papers exist', async () => {
    renderAt(makeDetail({ criteria: [makeCriterion()] }))
    const nav = await screen.findByRole('navigation', { name: 'Review steps' })
    const dedup = within(nav).getByRole('button', { name: /Deduplication & filters/ })
    expect((dedup as HTMLButtonElement).disabled).toBe(true)
    expect(dedup.textContent).toContain('Locked · Needs papers')
    expect(within(nav).getByRole('button', { name: /Eligibility Criteria/ }).getAttribute('aria-current')).toBe('step')
  })

  it('has exactly one primary button, in the footer, and blocks Next with a reason when no source is chosen', async () => {
    renderAt(makeDetail({ criteria: [makeCriterion()], protocol: { ...makeDetail().protocol, databasesSearched: [] } }))
    const footer = await screen.findByTestId('step-footer')
    expect(purpleButtons()).toHaveLength(1)
    const next = within(footer).getByRole('button', { name: 'Next: Form Search Strings' }) as HTMLButtonElement
    expect(purpleButtons()[0]).toBe(next)
    expect(next.disabled).toBe(true)
    expect(within(footer).getByText('Choose at least one source to search.')).toBeTruthy()
  })

  it('keeps the generator as the only primary action while there are no criteria', async () => {
    renderAt(makeDetail())
    await screen.findByRole('button', { name: 'Suggest criteria from your research question' })
    expect(purpleButtons().map(b => b.textContent)).toEqual(['Suggest criteria from your research question'])
  })

  it('moves secondary actions into the "…" menu, with auto-run disabled and explained', async () => {
    renderAt(makeDetail({ criteria: [makeCriterion()] }))
    fireEvent.click(await screen.findByRole('button', { name: 'More review actions' }))
    const menu = screen.getByRole('menu')
    for (const name of [/Mark this step reviewed/, /PRISMA diagram/, /Export papers \(CSV\)/, /Export protocol amendments/, /Save to Library/]) {
      expect(within(menu).getByRole('menuitem', { name })).toBeTruthy()
    }
    const autoRun = within(menu).getByRole('menuitem', { name: /Auto-run all steps/ }) as HTMLButtonElement
    expect(autoRun.disabled).toBe(true)
    expect(autoRun.textContent).toContain('Not built yet')
  })

  it('shows sources and filters read-only in the rail, with an Edit link', async () => {
    renderAt(makeDetail({ criteria: [makeCriterion()] }), 'search-strings')
    const rail = await screen.findByRole('complementary', { name: 'Review summary' })
    expect(within(rail).queryAllByRole('textbox')).toHaveLength(0)
    expect(within(rail).queryAllByRole('checkbox')).toHaveLength(0)
    expect(within(rail).getByText('OpenAlex')).toBeTruthy()
    fireEvent.click(within(rail).getByRole('button', { name: /Edit/ }))
    await waitFor(() => expect(document.getElementById('sources-filters')).not.toBeNull())
  })

  it('puts the full name in a tooltip and offers Rename', async () => {
    const d = makeDetail({ criteria: [makeCriterion()] })
    renderAt(d)
    const h1 = await screen.findByRole('heading', { level: 1 })
    expect(h1.getAttribute('title')).toBe(d.researchQuestion)
    expect(screen.getByRole('button', { name: 'Rename review' })).toBeTruthy()
  })
})
