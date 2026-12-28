// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const item = (key: string, over: Record<string, unknown> = {}) => ({
  key, label: key === 'sampleSize' ? 'Sample size' : 'Sampling', value: key === 'sampleSize' ? '92' : 'Simple random sampling',
  state: 'Planned', needsConfirmation: true, isPlaceholder: false, rationale: 'Power analysis', assumptions: [], missingInformation: [],
  sections: ['5.5'], ...over,
})

const getStudyDecisions = vi.fn()
const chooseStudyDecisions = vi.fn()
const restoreStudyQuestions = vi.fn()
vi.mock('../../api/studyDecisions', () => ({
  getStudyDecisions: (...a: unknown[]) => getStudyDecisions(...a),
  chooseStudyDecisions: (...a: unknown[]) => chooseStudyDecisions(...a),
  restoreStudyQuestions: (...a: unknown[]) => restoreStudyQuestions(...a),
}))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))

import { useResearchStore } from '../../store/researchStore'
import { StudyDecisionsPanel } from './StudyDecisionsPanel'

const view = (...items: ReturnType<typeof item>[]) => ({
  items, unconfirmedCount: items.filter(i => i.needsConfirmation).length, placeholderCount: 0, plannedBy: 'planner', plannedAt: null,
})

describe('StudyDecisionsPanel (standard 1.2)', () => {
  afterEach(() => { cleanup(); vi.clearAllMocks() })

  it('lists unconfirmed decisions with their assumptions, and confirms one with its current value', async () => {
    getStudyDecisions.mockResolvedValue(view(item('sampleSize', { assumptions: ['5 predictors'] }), item('samplingTechnique', { needsConfirmation: false })))
    chooseStudyDecisions.mockResolvedValue(view(item('sampleSize', { needsConfirmation: false })))
    const onChanged = vi.fn()
    render(<StudyDecisionsPanel projectId="p1" onChanged={onChanged} />)

    expect(await screen.findByText('Decisions to confirm (1)')).toBeTruthy()
    expect(screen.getByText('Assumed: 5 predictors')).toBeTruthy()
    expect(screen.queryByTestId('decision-samplingTechnique')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => expect(chooseStudyDecisions).toHaveBeenCalledWith('p1', [{ key: 'sampleSize', value: '92' }]))
    await waitFor(() => expect(screen.queryByLabelText('Decisions to confirm')).toBeNull())
    expect(onChanged).toHaveBeenCalled()
  })

  it('changes a decision to the typed value', async () => {
    getStudyDecisions.mockResolvedValue(view(item('sampleSize')))
    chooseStudyDecisions.mockResolvedValue(view(item('sampleSize', { value: '120', needsConfirmation: false })))
    render(<StudyDecisionsPanel projectId="p1" />)

    fireEvent.click(await screen.findByRole('button', { name: 'Change' }))
    fireEvent.change(screen.getByLabelText('New value for Sample size'), { target: { value: '120' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(chooseStudyDecisions).toHaveBeenCalledWith('p1', [{ key: 'sampleSize', value: '120' }]))
  })

  it('stays hidden when the project has no planned decisions', async () => {
    getStudyDecisions.mockRejectedValue({ code: 'ERROR', message: 'No planned study decisions for this project.' })
    render(<StudyDecisionsPanel projectId="p1" />)
    await waitFor(() => expect(getStudyDecisions).toHaveBeenCalled())
    expect(screen.queryByLabelText('Decisions to confirm')).toBeNull()
  })

  const designCheck = (over: Record<string, unknown> = {}) => ({
    status: 'changed', checkedAt: '2026-12-24T10:00:00Z', restored: false, canRestore: true, open: ['The number of test queries'],
    changes: [{ what: 'Research question 4', from: 'Does the effect vary by discipline?', to: 'Does the effect vary by query length?', reason: 'The dataset has no discipline field.' }],
    variables: [{ name: 'discipline', role: 'grouping', varies: 'between', basis: 'Not recorded in the data', quote: null, source: null, confirmed: false }],
    originalQuestions: 'RQ4: Does the effect vary by discipline across fields?', originalObjectives: null, ...over,
  })

  it('shows what the design check changed and puts the student\'s questions back in one click', async () => {
    getStudyDecisions.mockResolvedValue({ ...view(), designCheck: designCheck() })
    restoreStudyQuestions.mockResolvedValue({ ...view(), designCheck: designCheck({ restored: true, canRestore: false }) })
    const onChanged = vi.fn()
    render(<StudyDecisionsPanel projectId="p1" onChanged={onChanged} />)

    expect(await screen.findByText('Now: Does the effect vary by query length?')).toBeTruthy()
    expect(screen.getByText('Why: The dataset has no discipline field.')).toBeTruthy()
    expect(screen.getByText('The number of test queries')).toBeTruthy()
    expect(screen.getByText('discipline: Not recorded in the data')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Show my original questions' }))
    expect(screen.getByText(/across fields/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Restore my originals' }))
    await waitFor(() => expect(restoreStudyQuestions).toHaveBeenCalledWith('p1'))
    expect(await screen.findByText(/Your own questions and objectives are in use/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Restore my originals' })).toBeNull()
    expect(onChanged).toHaveBeenCalled()
  })

  it('lists what was found about an accepted design and offers no change to it', async () => {
    getStudyDecisions.mockResolvedValue({
      ...view(), designCheck: {
        status: 'open', checkedAt: '2026-12-25T10:00:00Z', changes: [], open: ['The design uses existing data but does not name the dataset.'],
        variables: [{ name: 'Income', role: 'exposure', varies: 'between', basis: 'no evidence says that the data holds it', quote: null, source: null, confirmed: false }],
        originalQuestions: null, originalObjectives: null, canRestore: false, restored: false, accepted: true,
      },
    })
    render(<StudyDecisionsPanel projectId="p1" />)
    expect(await screen.findByText(/You accepted this research design, so nothing was changed/)).toBeTruthy()
    expect(screen.getByText('The design uses existing data but does not name the dataset.')).toBeTruthy()
    expect(screen.getByText('Income: no evidence says that the data holds it')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('says when the design check could not be completed', async () => {
    getStudyDecisions.mockResolvedValue({ ...view(), designCheck: designCheck({ status: 'failed', changes: [], open: [], variables: [], canRestore: false }) })
    render(<StudyDecisionsPanel projectId="p1" />)
    expect(await screen.findByText(/could not be completed/)).toBeTruthy()
  })

  const fault = (over: Record<string, unknown> = {}) => ({
    code: 'marker', where: 'Methodology, Study Design', quote: 'Used widely [CITATION NEEDED].', message: 'A marker is left in the text.', attention: true, sectionCode: '5.2', ...over,
  })
  const finalCheck = (status: string, ...faults: ReturnType<typeof fault>[]) => ({ status, checkedAt: '2026-12-24T10:00:00Z', rounds: 1, repaired: [], faults })

  it('lists each fault left in the Word file with its place, and reads the result again after a download', async () => {
    getStudyDecisions.mockResolvedValueOnce({ ...view(), finalCheck: finalCheck('attention', fault(), fault({ code: 'repeated-explanation', message: 'Explain it once.', attention: false })) })
    render(<StudyDecisionsPanel projectId="p1" />)
    expect(await screen.findByText('Needs attention (1)')).toBeTruthy()
    expect(screen.getByText('Methodology, Study Design')).toBeTruthy()
    expect(screen.getByText('A marker is left in the text.')).toBeTruthy()
    expect(screen.queryByText('Explain it once.')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show advice (1)' }))
    expect(screen.getByText('Explain it once.')).toBeTruthy()

    getStudyDecisions.mockResolvedValue({ ...view(), finalCheck: finalCheck('passed') })
    act(() => useResearchStore.setState(s => ({ exportTick: s.exportTick + 1 })))
    await waitFor(() => expect(screen.queryByLabelText('Final check of the Word file')).toBeNull())
  })

  it('shows what each rule said, and a rule that does not apply as not applicable', async () => {
    getStudyDecisions.mockResolvedValue({ ...view(), finalCheck: { ...finalCheck('attention', fault()), rules: [
      { rule: 'X2', name: 'Leaked text', result: 'found', found: 1, reason: null }, { rule: 'X3', name: 'Broken text', result: 'none', found: 0, reason: null },
      { rule: 'D6', name: 'Interview detail', result: 'not applicable', found: 0, reason: 'The study holds no interviews or focus groups.' }] } })
    render(<StudyDecisionsPanel projectId="p1" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Show what was checked' }))
    expect(screen.getByText(/1 to correct/)).toBeTruthy()
    expect(screen.getByText(/nothing found/)).toBeTruthy()
    expect(screen.getByText(/not applicable\. The study holds no interviews/)).toBeTruthy()
  })

  it('never shows a check that did not run as a pass', async () => {
    getStudyDecisions.mockResolvedValue({ ...view(), finalCheck: finalCheck('failed') })
    render(<StudyDecisionsPanel projectId="p1" />)
    expect(await screen.findByText('Needs attention: the Word file was not checked')).toBeTruthy()
  })
})
