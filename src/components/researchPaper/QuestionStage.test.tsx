// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Paper, TopicSuggestion } from '../../lib/researchPaper'

const api = vi.hoisted(() => ({ update: vi.fn(), suggestTopic: vi.fn(), approveQuestion: vi.fn() }))
vi.mock('../../api/researchPaper', () => ({ researchPaperApi: api }))
import { QuestionStage } from './QuestionStage'

const paper = (over: Partial<Paper> = {}): Paper => ({
  id: 'p1', title: 'T', paperType: 'LiteratureReview', topic: 'Leadership and productivity', problemStatement: null, researchQuestions: ['What leaders do students in South African schools trust?'],
  objectives: [], scope: 'Public sector', recommendedApproach: null, questionApproved: false, questionApprovedAt: null, academicLevel: 'Masters', discipline: null,
  citationStyle: 'APA', targetWords: 5000, minSourceTarget: 15, status: 'Question', progressPercent: 0, studentMode: true, evidenceReviewId: 'r', researchProjectId: 'rp',
  sourceCount: 0, revision: 1, createdAt: '', updatedAt: '2026-11-29T10:00:00Z', ...over,
})
const sugg = (over: Partial<TopicSuggestion> = {}): TopicSuggestion => ({
  problemStatement: 'A new problem.', researchQuestions: ['Another question?'], objectives: ['Do a thing'], scope: 'Public sector', recommendedApproach: 'Thematic', keyConcepts: [], droppedStatements: 0, notice: 'Not checked against the literature.', ...over,
})
const setup = (p: Paper = paper()) => {
  const onChanged = vi.fn(); const onNext = vi.fn()
  const view = render(<QuestionStage paper={p} onChanged={onChanged} onNext={onNext} />)
  return { onChanged, onNext, ...view }
}

beforeEach(() => { try { window.localStorage.clear() } catch { /* */ } api.update.mockImplementation(async (_id: string, input: object) => ({ ...paper(), ...input, revision: 2 })) })
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.useRealTimers() })

describe('QuestionStage footer and approval', () => {
  it('has one primary action in the sticky footer and no Save or bottom Approve button', () => {
    setup()
    expect(screen.getByTestId('step-footer').className).toContain('sticky')
    expect(screen.getByRole('button', { name: 'Approve and continue to sources' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Approve the question' })).toBeNull()
    expect(screen.getByText(/Not approved yet/)).toBeTruthy()
    expect(screen.getByText(/The search will run on this question/)).toBeTruthy()
  })

  it('disables approval with a reason when there is no research question', () => {
    setup(paper({ researchQuestions: [] }))
    const button = screen.getByRole('button', { name: 'Approve and continue to sources' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    expect(screen.getByText('Add at least one research question to approve.').id).toBe(button.getAttribute('aria-describedby'))
  })

  it('approves, then moves on to sources', async () => {
    api.approveQuestion.mockResolvedValue(paper({ questionApproved: true, questionApprovedAt: '2026-11-29T10:00:00Z', revision: 2 }))
    const { onNext, onChanged } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Approve and continue to sources' }))
    await waitFor(() => expect(onNext).toHaveBeenCalledOnce())
    expect(api.approveQuestion).toHaveBeenCalledWith('p1', 1)
    expect(onChanged).toHaveBeenCalled()
  })

  it('locks an approved question until Revise question, and warns about downstream impact', () => {
    setup(paper({ questionApproved: true, questionApprovedAt: '2026-11-29T10:00:00Z', sourceCount: 4 }))
    expect(screen.getByText(/Approved on 29 /)).toBeTruthy()
    expect((screen.getByLabelText('Topic') as HTMLTextAreaElement).readOnly).toBe(true)
    expect(screen.getByRole('button', { name: 'Continue to sources' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Revise question' }))
    expect((screen.getByLabelText('Topic') as HTMLTextAreaElement).readOnly).toBe(false)
    expect(screen.getByText(/withdraws the approval/)).toBeTruthy()
    expect(screen.getByText(/Your 4 approved sources/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Approve and continue to sources' })).toBeTruthy()
  })
})

describe('QuestionStage autosave', () => {
  it('saves edits by itself after a pause and reports each state', async () => {
    vi.useFakeTimers()
    setup()
    fireEvent.change(screen.getByLabelText('Scope'), { target: { value: 'Schools only' } })
    expect(screen.getByText(/Unsaved changes/)).toBeTruthy()
    await act(async () => { await vi.advanceTimersByTimeAsync(1300) })
    expect(api.update).toHaveBeenCalledOnce()
    expect(api.update.mock.calls[0][1]).toMatchObject({ scope: 'Schools only', revision: 1, researchQuestions: ['What leaders do students in South African schools trust?'] })
    expect(screen.getByText(/Saved just now/)).toBeTruthy()
  })

  it('shows an error with Retry when saving fails', async () => {
    vi.useFakeTimers()
    api.update.mockRejectedValueOnce(new Error('boom'))
    setup()
    fireEvent.change(screen.getByLabelText('Scope'), { target: { value: 'x' } })
    await act(async () => { await vi.advanceTimersByTimeAsync(1300) })
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retry' })) })
    expect(api.update).toHaveBeenCalledTimes(2)
    expect(screen.getByText(/Saved just now/)).toBeTruthy()
  })
})

describe('QuestionStage suggestions', () => {
  it('has no separate Suggestions card; shows alternatives inline only when different', async () => {
    api.suggestTopic.mockResolvedValue(sugg())
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Suggest improvements' }))
    await screen.findByText(/suggested alternative/i, { selector: '[role=status]' })
    expect(screen.queryByRole('heading', { name: 'Suggestions' })).toBeNull()
    // Scope is identical to the suggestion, so it shows nothing; the questions differ, so they do.
    expect(screen.getByRole('button', { name: 'Use suggested research questions' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Use suggested scope' })).toBeNull()
    // Details-only suggestions open "More details".
    expect(screen.getByRole('button', { name: 'Use suggested problem statement' })).toBeTruthy()
  })

  it('never changes a field until Use is clicked; Use applies and tags it; Dismiss hides', async () => {
    api.suggestTopic.mockResolvedValue(sugg())
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Suggest improvements' }))
    await screen.findByRole('button', { name: 'Use suggested research questions' })
    expect((screen.getByLabelText('Research questions 1') as HTMLTextAreaElement).value).toContain('South African')
    fireEvent.click(screen.getByRole('button', { name: 'Use suggested research questions' }))
    expect((screen.getByLabelText('Research questions 1') as HTMLTextAreaElement).value).toBe('Another question?')
    expect(screen.getAllByText('Suggested').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Use suggested research questions' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss suggested problem statement' }))
    expect(screen.queryByRole('button', { name: 'Use suggested problem statement' })).toBeNull()
  })

  it('says so when nothing differs', async () => {
    api.suggestTopic.mockResolvedValue(sugg({ researchQuestions: ['What leaders do students in South African schools trust?'], problemStatement: null, objectives: [], recommendedApproach: null }))
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Suggest improvements' }))
    await screen.findByText(/No different suggestions/)
  })
})

describe('QuestionStage form', () => {
  it('keeps Problem statement, Objectives, Approach and the sources target under a collapsible More details that remembers its state', () => {
    const first = setup()
    expect(screen.queryByLabelText('Problem statement')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /More details/ }))
    expect(screen.getByLabelText('Problem statement')).toBeTruthy()
    expect(screen.getByText(/tracks your progress against this number/)).toBeTruthy()
    first.unmount()
    setup()
    expect(screen.getByLabelText('Problem statement')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /More details/ }))
    expect(screen.queryByLabelText('Problem statement')).toBeNull()
  })

  it('adds, reorders and removes list items with accessible names, and can undo a removal', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Add research question' }))
    fireEvent.change(screen.getByLabelText('Research questions 2'), { target: { value: 'Second?' } })
    fireEvent.click(screen.getByRole('button', { name: 'Move research question 2 up' }))
    expect((screen.getByLabelText('Research questions 1') as HTMLTextAreaElement).value).toBe('Second?')
    fireEvent.click(screen.getByRole('button', { name: 'Remove research question 1' }))
    expect(screen.queryByDisplayValue('Second?')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect((screen.getByLabelText('Research questions 1') as HTMLTextAreaElement).value).toBe('Second?')
  })

  it('shows a long question in full (a text area, not a one-line input)', () => {
    setup()
    expect(screen.getByLabelText('Research questions 1').tagName).toBe('TEXTAREA')
  })

  it('validates the sources target and blocks approval with a reason, without a Save button', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: /More details/ }))
    fireEvent.change(screen.getByLabelText('Target number of approved sources'), { target: { value: '1' } })
    expect(screen.getByText('Enter a whole number from 3 to 200.')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Approve and continue to sources' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Increase target number of sources' }))
    expect(screen.queryByText('Enter a whole number from 3 to 200.')).toBeNull()
  })

  it('updates the who / what / where check as the first question changes and never blocks approval', () => {
    setup(paper({ researchQuestions: ['Vague?'] }))
    const list = screen.getByRole('list', { name: /Question check/ })
    expect(list.textContent).toContain('Name the people')
    fireEvent.change(screen.getByLabelText('Research questions 1'), { target: { value: 'What is the effect of leadership on employee productivity in the South African public sector?' } })
    expect(list.textContent).not.toContain('Name the people')
    expect((screen.getByRole('button', { name: 'Approve and continue to sources' }) as HTMLButtonElement).disabled).toBe(false)
    fireEvent.change(screen.getByLabelText('Research questions 1'), { target: { value: 'Vague?' } })
    expect((screen.getByRole('button', { name: 'Approve and continue to sources' }) as HTMLButtonElement).disabled).toBe(false)
  })
})
