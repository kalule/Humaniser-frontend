// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const item = (key: string, over: Record<string, unknown> = {}) => ({
  key, label: key === 'sampleSize' ? 'Sample size' : 'Sampling', value: key === 'sampleSize' ? '92' : 'Simple random sampling',
  state: 'Planned', needsConfirmation: true, isPlaceholder: false, rationale: 'Power analysis', assumptions: [], missingInformation: [],
  sections: ['5.5'], ...over,
})

const getStudyDecisions = vi.fn()
const chooseStudyDecisions = vi.fn()
vi.mock('../../api/studyDecisions', () => ({
  getStudyDecisions: (...a: unknown[]) => getStudyDecisions(...a),
  chooseStudyDecisions: (...a: unknown[]) => chooseStudyDecisions(...a),
}))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))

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
})
