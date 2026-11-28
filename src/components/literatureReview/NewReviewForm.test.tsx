// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { TypeRecommendation } from '../../lib/literatureReview'

const api = { recommendType: vi.fn(), create: vi.fn() }
vi.mock('../../api/literatureReview', () => ({ literatureReviewApi: api }))

const { NewReviewForm } = await import('./NewReviewForm')

afterEach(() => { cleanup(); vi.clearAllMocks() })

const topic = 'Employee performance in public sector institutions in South Africa'
const rec: TypeRecommendation = {
  recommendedType: 'Thematic', confidenceLabel: 'Medium',
  reasonPlainLanguage: 'Your topic is best covered by grouping the studies into themes and comparing them.',
  questionSuitability: 'topic',
  suggestedQuestion: 'What factors influence employee performance in public sector institutions in South Africa?',
  alternativeQuestion: null, alternativeType: 'Scoping', alternativeCondition: 'choose this if you want to map what kinds of studies exist.',
  whatItWillDo: ['Groups studies into themes', 'Compares and evaluates what they found', 'Identifies gaps from what the studies show'],
  caution: null, limitations: [], clarifyingQuestion: null, keywords: ['employee performance'], basis: 'rules+model',
}

function setup() {
  const onCreated = vi.fn()
  render(<MemoryRouter><NewReviewForm onCreated={onCreated} onCancel={() => {}} /></MemoryRouter>)
  fireEvent.change(screen.getByLabelText('Research question or topic'), { target: { value: topic } })
  return onCreated
}

describe('Create literature review', () => {
  it('analyses by default and creates with the recommended type and the suggested question', async () => {
    api.recommendType.mockResolvedValue(rec)
    api.create.mockResolvedValue({ id: 'r1' })
    const onCreated = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Analyse topic' }))

    expect(await screen.findByRole('region', { name: 'Narrative (thematic)' })).toBeTruthy()
    expect(screen.getByText('Groups studies into themes')).toBeTruthy()
    expect(screen.getByText(/Alternative: Scoping/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Use this recommendation' }))

    await vi.waitFor(() => expect(onCreated).toHaveBeenCalled())
    expect(api.create).toHaveBeenCalledWith({ question: rec.suggestedQuestion, reviewType: 'Thematic' })
  })

  it('creates straight away when a type is chosen, and respects the override', async () => {
    api.create.mockResolvedValue({ id: 'r1' })
    setup()
    fireEvent.change(screen.getByLabelText('Type of review'), { target: { value: 'Integrative' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create review' }))
    await vi.waitFor(() => expect(api.create).toHaveBeenCalledWith({ question: topic, reviewType: 'Integrative' }))
    expect(api.recommendType).not.toHaveBeenCalled()
  })

  it('falls back to the manual select with a neutral message when the suggestion fails', async () => {
    api.recommendType.mockRejectedValue(new Error('down'))
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Analyse topic' }))
    expect(await screen.findByText('A suggestion is not available right now. Choose the type of review yourself.')).toBeTruthy()
    expect((screen.getByLabelText('Type of review') as HTMLSelectElement).value).toBe('Thematic')
    expect(screen.queryByText(/no evidence|missing/i)).toBeNull()
  })

  it('asks one clarifying question before creating when confidence is low', async () => {
    api.recommendType.mockResolvedValue({ ...rec, confidenceLabel: 'Low', clarifyingQuestion: 'What do you want to find out about this topic?' })
    api.create.mockResolvedValue({ id: 'r1' })
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Analyse topic' }))
    const use = await screen.findByRole('button', { name: 'Use this recommendation' })
    expect((use as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Map what kinds of studies exist' }))
    fireEvent.click(screen.getByRole('button', { name: 'Use this recommendation' }))
    await vi.waitFor(() => expect(api.create).toHaveBeenCalledWith({ question: rec.suggestedQuestion, reviewType: 'Scoping' }))
  })
})
