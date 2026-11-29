// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ReviewSummary, TypeRecommendation } from '../../lib/literatureReview'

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

function setup(props: { existing?: ReviewSummary[]; onOpenExisting?: (r: ReviewSummary) => void } = {}) {
  const onCreated = vi.fn()
  const onCancel = vi.fn()
  render(<MemoryRouter><NewReviewForm onCreated={onCreated} onCancel={onCancel} {...props} /></MemoryRouter>)
  fireEvent.change(screen.getByLabelText('Research question or topic'), { target: { value: topic } })
  return { onCreated, onCancel }
}

async function analyse() {
  fireEvent.click(screen.getByRole('button', { name: 'Suggest review type' }))
  return screen.findByRole('region', { name: 'Recommended: Narrative (thematic)' })
}

const summary = (over: Partial<ReviewSummary>): ReviewSummary => ({
  id: 'x', title: 'T', question: 'Q', reviewType: 'Thematic', status: 'Scoping', currentStep: 0, sourceCount: 0, progressPercent: 0,
  createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z', ...over,
})

describe('Create literature review: state A', () => {
  it('shows the topic, one primary action and the examples as helper text', () => {
    setup()
    expect(screen.getByRole('button', { name: 'Suggest review type' })).toBeTruthy()
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.getByText(/Topic: Employee performance/)).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Create literature review' })).toBeNull()
  })

  it('creates straight away with a manually chosen type', async () => {
    api.create.mockResolvedValue({ id: 'r1' })
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Choose type manually' }))
    fireEvent.change(screen.getByLabelText('Type of review'), { target: { value: 'Integrative' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create review' }))
    await vi.waitFor(() => expect(api.create).toHaveBeenCalledWith({ question: topic, reviewType: 'Integrative' }))
    expect(api.recommendType).not.toHaveBeenCalled()
  })

  it('shows a loading line while analysing and keeps the topic visible', async () => {
    let resolve!: (r: TypeRecommendation) => void
    api.recommendType.mockReturnValue(new Promise<TypeRecommendation>(r => { resolve = r }))
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Suggest review type' }))
    expect(screen.getByText('Choosing the best review type…')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Analysing…' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByLabelText('Research question or topic') as HTMLTextAreaElement).value).toBe(topic)
    resolve(rec)
    await screen.findByRole('region', { name: 'Recommended: Narrative (thematic)' })
  })

  it('keeps the text, offers a retry and the manual type when the suggestion fails', async () => {
    api.recommendType.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce(rec)
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Suggest review type' }))
    expect(await screen.findByText(/A suggestion is not available right now/)).toBeTruthy()
    expect((screen.getByLabelText('Research question or topic') as HTMLTextAreaElement).value).toBe(topic)
    expect((screen.getByLabelText('Type of review') as HTMLSelectElement).value).toBe('Thematic')
    expect(screen.queryByText(/no evidence|missing/i)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'try again' }))
    expect(await screen.findByRole('region', { name: 'Recommended: Narrative (thematic)' })).toBeTruthy()
  })
})

describe('Create literature review: state B', () => {
  it('replaces state A with one result card and exactly one primary action', async () => {
    api.recommendType.mockResolvedValue(rec)
    setup()
    const card = await analyse()
    expect(screen.queryByRole('button', { name: 'Suggest review type' })).toBeNull()
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Create review' })).toHaveLength(1)
    expect(within(card).getByRole('button', { name: 'Back' })).toBeTruthy()
    expect(screen.getByRole('radio', { name: /Narrative \(thematic\)/ })).toHaveProperty('checked', true)
    // The "what it will do" bullets are collapsed until asked for.
    expect(screen.queryByText('Groups studies into themes')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show what this review will do' }))
    expect(screen.getByText('Groups studies into themes')).toBeTruthy()
  })

  it('creates with the recommended type and the suggested question', async () => {
    api.recommendType.mockResolvedValue(rec)
    api.create.mockResolvedValue({ id: 'r1' })
    const { onCreated } = setup()
    await analyse()
    fireEvent.click(screen.getByRole('button', { name: 'Create review' }))
    await vi.waitFor(() => expect(onCreated).toHaveBeenCalled())
    expect(api.create).toHaveBeenCalledWith({ question: rec.suggestedQuestion, reviewType: 'Thematic' })
  })

  it('Edit and Back return to state A with the text preserved', async () => {
    api.recommendType.mockResolvedValue(rec)
    setup()
    await analyse()
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect((screen.getByLabelText('Research question or topic') as HTMLTextAreaElement).value).toBe(topic)
    expect(screen.getByRole('button', { name: 'Suggest review type' })).toBeTruthy()

    await analyse()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect((screen.getByLabelText('Research question or topic') as HTMLTextAreaElement).value).toBe(topic)
  })

  it('submits the alternative type once it is selected', async () => {
    api.recommendType.mockResolvedValue(rec)
    api.create.mockResolvedValue({ id: 'r1' })
    setup()
    await analyse()
    expect(screen.getByText(/Choose this if you want to map what kinds of studies exist/)).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: /Scoping/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Create review' }))
    await vi.waitFor(() => expect(api.create).toHaveBeenCalledWith({ question: rec.suggestedQuestion, reviewType: 'Scoping' }))
  })

  it('submits the edited question', async () => {
    api.recommendType.mockResolvedValue(rec)
    api.create.mockResolvedValue({ id: 'r1' })
    setup()
    await analyse()
    fireEvent.change(screen.getByLabelText('Your question'), { target: { value: 'My own question about performance?' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create review' }))
    await vi.waitFor(() => expect(api.create).toHaveBeenCalledWith({ question: 'My own question about performance?', reviewType: 'Thematic' }))
  })

  it('offers the original wording as a selectable alternative', async () => {
    api.recommendType.mockResolvedValue(rec)
    api.create.mockResolvedValue({ id: 'r1' })
    setup()
    await analyse()
    fireEvent.click(screen.getByRole('button', { name: 'My wording' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create review' }))
    await vi.waitFor(() => expect(api.create).toHaveBeenCalledWith({ question: topic, reviewType: 'Thematic' }))
  })

  it('asks one clarifying question before creating when confidence is low', async () => {
    api.recommendType.mockResolvedValue({ ...rec, confidenceLabel: 'Low', clarifyingQuestion: 'What do you want to find out about this topic?' })
    api.create.mockResolvedValue({ id: 'r1' })
    setup()
    await analyse()
    expect((screen.getByRole('button', { name: 'Create review' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Map what kinds of studies exist' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create review' }))
    await vi.waitFor(() => expect(api.create).toHaveBeenCalledWith({ question: rec.suggestedQuestion, reviewType: 'Scoping' }))
  })

  it('shows an inline error when creating fails and keeps the card', async () => {
    api.recommendType.mockResolvedValue(rec)
    api.create.mockRejectedValue(new Error('boom'))
    setup()
    await analyse()
    fireEvent.click(screen.getByRole('button', { name: 'Create review' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByLabelText('Your question')).toBeTruthy()
  })
})

describe('Duplicate guard', () => {
  const dup = summary({ id: 'old', title: 'Employee performance in public sector', question: topic })

  it('asks before creating a near-duplicate and offers both options', async () => {
    api.recommendType.mockResolvedValue({ ...rec, questionSuitability: 'question', suggestedQuestion: null })
    api.create.mockResolvedValue({ id: 'r2' })
    const onOpenExisting = vi.fn()
    setup({ existing: [dup], onOpenExisting })
    await analyse()
    fireEvent.click(screen.getByRole('button', { name: 'Create review' }))
    expect(await screen.findByText('You already have a review on this topic.')).toBeTruthy()
    expect(api.create).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Open existing review' }))
    expect(onOpenExisting).toHaveBeenCalledWith(dup)

    fireEvent.click(screen.getByRole('button', { name: 'Create a new one' }))
    await vi.waitFor(() => expect(api.create).toHaveBeenCalledWith({ question: topic, reviewType: 'Thematic' }))
  })

  it('does not interfere with an unrelated topic', async () => {
    api.recommendType.mockResolvedValue(rec)
    api.create.mockResolvedValue({ id: 'r2' })
    setup({ existing: [summary({ title: 'Climate adaptation', question: 'How do farmers adapt to drought in Kenya?' })] })
    await analyse()
    fireEvent.click(screen.getByRole('button', { name: 'Create review' }))
    await vi.waitFor(() => expect(api.create).toHaveBeenCalled())
  })
})
