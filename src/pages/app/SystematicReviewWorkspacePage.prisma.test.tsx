// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { makeCriterion, makeDetail } from '../../components/systematicReview/testFixtures'
import { prismaFlowFixture } from '../../test/prismaFixture'
import type { SystematicReviewDetail } from '../../types/systematicReview'

const api = vi.hoisted(() => ({
  getDetail: vi.fn(),
  getProtocolAmendments: vi.fn(),
  getSourceAvailability: vi.fn(),
}))
vi.mock('../../api/systematicReview', () => ({ systematicReviewApi: api }))

const prisma = vi.hoisted(() => ({
  flow: vi.fn(),
  snapshots: vi.fn(),
  boxRecords: vi.fn(),
  checklist: vi.fn(),
}))
vi.mock('../../api/prisma', () => ({ prismaApi: prisma, prismaUnreconciled: () => null }))

import { useSystematicReviewStore } from '../../store/systematicReviewStore'
import SystematicReviewWorkspacePage from './SystematicReviewWorkspacePage'

let search = ''
function Location() {
  search = useLocation().search
  return null
}

function renderAt(detail: SystematicReviewDetail, query: string) {
  api.getDetail.mockResolvedValue(detail)
  return render(
    <MemoryRouter initialEntries={[`/app/systematic-review/${detail.id}?${query}`]}>
      <Routes><Route path="/app/systematic-review/:id" element={<><SystematicReviewWorkspacePage /><Location /></>} /></Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  useSystematicReviewStore.setState({ details: {} })
  api.getProtocolAmendments.mockResolvedValue([])
  api.getSourceAvailability.mockResolvedValue([])
  prisma.flow.mockResolvedValue(prismaFlowFixture())
  prisma.snapshots.mockResolvedValue({ latest: null, outOfDate: false, changes: [], history: [] })
})
afterEach(cleanup)

describe('PRISMA view as a workspace tab', () => {
  it('opens from the step rail in place of the step, keeping the step in the URL', async () => {
    renderAt(makeDetail({ criteria: [makeCriterion()] }), 'step=eligibility')
    fireEvent.click(await screen.findByRole('button', { name: 'PRISMA 2020 flow' }))

    expect(await screen.findByRole('heading', { name: 'Study selection flow' })).toBeTruthy()
    expect(search).toContain('view=prisma')
    expect(search).toContain('step=eligibility')
    // The step's footer gives way to the PRISMA view's own: Back to the step, the counts, and Export bundle as the one primary.
    const footer = screen.getByTestId('step-footer')
    expect(within(footer).getByRole('button', { name: 'Export bundle' })).toBeTruthy()
    expect(within(footer).getByRole('button', { name: 'Back to Eligibility Criteria' })).toBeTruthy()
    expect(within(footer).queryByRole('button', { name: /^Next:/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'PRISMA 2020 flow' }).getAttribute('aria-current')).toBe('page')
  })

  it('highlights the boxes the current step produces', async () => {
    // Mounted straight into the tab, so the title/abstract step itself (and its own API calls) never renders.
    renderAt(makeDetail({ criteria: [makeCriterion()] }), 'step=screening-ta&view=prisma')
    expect(await screen.findByRole('button', { name: /^Records screened: 85\. Current step/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Records identified from databases and registers: 100$/ })).toBeTruthy()
  })

  it('mounts straight from ?view=prisma, and returns to the step from "Back to"', async () => {
    renderAt(makeDetail({ criteria: [makeCriterion()] }), 'step=eligibility&view=prisma')
    fireEvent.click(await screen.findByRole('button', { name: 'Back to Eligibility Criteria' }))

    expect(await screen.findByRole('button', { name: 'Next: Form Search Strings' })).toBeTruthy()
    expect(search).not.toContain('view=prisma')
  })

  it('returns to the step view when another step is chosen in the rail', async () => {
    renderAt(makeDetail({ criteria: [makeCriterion()] }), 'step=eligibility&view=prisma')
    await screen.findByRole('heading', { name: 'Study selection flow' })
    const nav = screen.getByRole('navigation', { name: 'Review steps' })
    fireEvent.click(within(nav).getByRole('button', { name: /Form Search Strings/ }))

    expect(await screen.findByRole('button', { name: /^Next: Fetch Papers/ })).toBeTruthy()
    expect(search).toContain('step=search-strings')
    expect(search).not.toContain('view=prisma')
  })

  it('opens the same tab from the header menu', async () => {
    renderAt(makeDetail({ criteria: [makeCriterion()] }), 'step=eligibility')
    fireEvent.click(await screen.findByRole('button', { name: 'More review actions' }))
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: /PRISMA diagram/ }))

    expect(await screen.findByRole('heading', { name: 'Study selection flow' })).toBeTruthy()
    expect(screen.queryByRole('dialog', { name: 'Study selection flow' })).toBeNull() // a tab, not the old overlay
  })
})
