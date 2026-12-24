// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import type { ReviewSummary } from '../../lib/literatureReview'

const api = { availability: vi.fn(), list: vi.fn(), create: vi.fn(), recommendType: vi.fn(), remove: vi.fn(), update: vi.fn() }
vi.mock('../../api/literatureReview', () => ({ literatureReviewApi: api }))
vi.mock('./LiteratureMatrixPage', () => ({ MatrixListPanel: () => null }))

const { default: Page } = await import('./LiteratureReviewStudioPage')

afterEach(() => { cleanup(); vi.clearAllMocks() })

const review = (over: Partial<ReviewSummary>): ReviewSummary => ({
  id: 'a', title: 'Leadership and productivity', question: 'How does leadership relate to productivity in the public sector?',
  reviewType: 'Thematic', status: 'Reviewing', currentStep: 5, sourceCount: 12, progressPercent: 80,
  createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-20T00:00:00Z', ...over,
})
const checking = review({ id: 'a' })
const ready = review({ id: 'b', title: 'Climate adaptation', question: 'How do farmers adapt to drought in Kenya?', status: 'Ready', progressPercent: 100 })
const scoping = review({ id: 'c', title: 'Sleep and memory', question: 'Does sleep affect memory consolidation in students?', reviewType: 'Scoping', status: 'Scoping', progressPercent: 0 })

function Where() { const l = useLocation(); return <p data-testid="where">{l.pathname}{l.search}</p> }

function renderPage(reviews: ReviewSummary[]) {
  api.availability.mockResolvedValue({ enabled: true })
  api.list.mockResolvedValue(reviews)
  render(
    <MemoryRouter initialEntries={['/app/literature-review']}>
      <Routes><Route path="/app/literature-review" element={<Page />} /><Route path="/app/literature-review/:id" element={<Where />} /></Routes>
    </MemoryRouter>,
  )
}

describe('Literature review list', () => {
  it('shows the list first with the form closed, and opens the form from "New literature review"', async () => {
    renderPage([checking, ready])
    expect(await screen.findByText('Leadership and productivity')).toBeTruthy()
    expect(screen.queryByLabelText('Research question or topic')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Create literature review' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /New literature review/ }))
    expect(screen.getByLabelText('Research question or topic')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /New literature review/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByLabelText('Research question or topic')).toBeNull()
    expect(screen.getByRole('button', { name: /New literature review/ })).toBeTruthy()
  })

  it('shows the form open as the empty state when there are no reviews', async () => {
    renderPage([])
    expect(await screen.findByLabelText('Research question or topic')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull()
    expect(screen.queryByRole('button', { name: /New literature review/ })).toBeNull()
  })

  it('filters by status', async () => {
    renderPage([checking, ready, scoping])
    await screen.findByText('Climate adaptation')
    fireEvent.click(screen.getByRole('radio', { name: 'Ready' }))
    expect(screen.getByText('Climate adaptation')).toBeTruthy()
    expect(screen.queryByText('Leadership and productivity')).toBeNull()

    fireEvent.click(screen.getByRole('radio', { name: 'In progress' }))
    expect(screen.queryByText('Climate adaptation')).toBeNull()
    expect(screen.getByText('Leadership and productivity')).toBeTruthy()
    expect(screen.getByText('Sleep and memory')).toBeTruthy()
  })

  it('says so when a filter leaves nothing', async () => {
    renderPage([checking])
    await screen.findByText('Leadership and productivity')
    fireEvent.click(screen.getByRole('radio', { name: 'Ready' }))
    expect(screen.getByText('No reviews match')).toBeTruthy()
  })

  it('shows the type once as a muted tag and the stage only as the status pill, with a labelled step', async () => {
    renderPage([scoping])
    await screen.findByText('Sleep and memory')
    expect(screen.getByText('Setting scope')).toBeTruthy() // the stage
    expect(screen.getAllByText('Scoping')).toHaveLength(1) // the type tag only
    expect(screen.getByText('Step 1 of 6')).toBeTruthy()
    expect(screen.getByText(/0 sources|12 sources/)).toBeTruthy()
  })

  it('offers Continue on in-progress rows and Export on ready rows, and the whole row opens the review', async () => {
    renderPage([checking, ready])
    await screen.findByText('Leadership and productivity')
    expect(screen.getByRole('button', { name: 'Continue Leadership and productivity' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Export Climate adaptation' }))
    expect(screen.getByTestId('where').textContent).toBe('/app/literature-review/b?step=review')
  })

  it('opens a review when its row is clicked', async () => {
    renderPage([checking])
    fireEvent.click(await screen.findByRole('button', { name: 'Open Leadership and productivity' }))
    expect(screen.getByTestId('where').textContent).toBe('/app/literature-review/a')
  })

  it('keeps rename and delete in the menu, and asks before deleting', async () => {
    api.remove.mockResolvedValue(undefined)
    renderPage([checking])
    await screen.findByText('Leadership and productivity')
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    expect(screen.getByRole('menuitem', { name: /Rename/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('menuitem', { name: /Delete/ }))
    const dialog = await screen.findByText('Delete this review?')
    expect(api.remove).not.toHaveBeenCalled()
    fireEvent.click(within(dialog.closest('[role="dialog"], [role="alertdialog"]') as HTMLElement ?? document.body).getByRole('button', { name: 'Delete' }))
    await vi.waitFor(() => expect(api.remove).toHaveBeenCalledWith('a'))
  })

  it('renames a review', async () => {
    api.update.mockResolvedValue({})
    renderPage([checking])
    await screen.findByText('Leadership and productivity')
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Rename/ }))
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Leadership review' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await vi.waitFor(() => expect(api.update).toHaveBeenCalledWith('a', { title: 'Leadership review' }))
  })

  it('warns about a near-duplicate before creating and can open the existing review', async () => {
    api.recommendType.mockResolvedValue({
      recommendedType: 'Thematic', confidenceLabel: 'High', reasonPlainLanguage: 'Reason.', questionSuitability: 'question',
      suggestedQuestion: null, alternativeQuestion: null, alternativeType: null, alternativeCondition: null, whatItWillDo: ['x'],
      caution: null, limitations: [], clarifyingQuestion: null, keywords: [], basis: 'rules',
    })
    renderPage([checking])
    await screen.findByText('Leadership and productivity')
    fireEvent.click(screen.getByRole('button', { name: /New literature review/ }))
    fireEvent.change(screen.getByLabelText('Research question or topic'), { target: { value: 'How does leadership relate to productivity in the public sector?' } })
    fireEvent.click(screen.getByRole('button', { name: 'Suggest review type' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Create review' }))
    expect(await screen.findByText('You already have a review on this topic.')).toBeTruthy()
    expect(api.create).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Open existing review' }))
    expect(screen.getByTestId('where').textContent).toBe('/app/literature-review/a')
  })
})
