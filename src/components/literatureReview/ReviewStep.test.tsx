// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Issue, IssueList, Review } from '../../lib/literatureReview'
import { reachedStep, STEPS, stepIndex } from '../../lib/literatureReview'

const issue = (id: string, over: Partial<Issue> = {}): Issue => ({
  id, sectionCode: 'evidence', severity: 'Blocking', code: 'PLACEHOLDER_TEXT', message: 'Unfinished or leaked text ("…") is in the document.',
  claimText: `Cross-sectional survey of nurses in rural district hospitals ${id}…`, sourceIds: [], status: 'Open', repairAttempts: 0, canDismiss: true,
  dismissReason: null, createdAt: '2026-12-10T09:00:00Z', sectionTitle: 'Characteristics of the included studies', ...over,
})
let list: IssueList
const api = {
  issues: vi.fn(async () => list), latestRun: vi.fn(async () => null), verify: vi.fn(), repair: vi.fn(), dismiss: vi.fn(),
  exportFile: vi.fn(async () => new Blob(['PK'])), handOff: vi.fn(async () => ({ isLiteratureReview: true })),
  // Nothing to check: the construct control (C2/D-5) stays hidden in these tests.
  constructCheckEstimate: vi.fn(async () => ({ available: true, reason: null, studiesToCheck: 0, studiesRecorded: 0, creditsPerStudy: 1, totalCredits: 0, outcome: null, outcomeSource: 'none' })),
}
vi.mock('../../api/literatureReview', () => ({ literatureReviewApi: api }))
vi.mock('../../store/libraryStore', () => ({ useLibraryStore: (sel: (s: unknown) => unknown) => sel({ createDocument: vi.fn(async () => ({ id: 'doc1' })) }) }))
vi.mock('../sharing/ShareDocumentDialog', () => ({ ShareDocumentButton: () => null }))
const navigate = vi.fn()
vi.mock('react-router-dom', async (orig) => ({ ...(await orig<typeof import('react-router-dom')>()), useNavigate: () => navigate }))

const { ReviewStep, ISSUES_SHOWN_PER_CODE, acknowledgePrompt } = await import('./ReviewStep')
const review = { id: 'r1', title: 'Burnout review', citationStyle: 'harvard' } as unknown as Review
const mount = async () => {
  const view = render(<MemoryRouter><ReviewStep review={review} onChanged={() => {}} /></MemoryRouter>)
  await screen.findByText(/^Blocking \(/)
  return view
}
const readiness = (over: Partial<IssueList['readiness']> = {}): IssueList['readiness'] =>
  ({ ready: false, blockingOpen: 7, warningsOpen: 0, notDrafted: [], notVerified: [], issuesShown: true, acknowledgeRequired: true, ...over })

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
  list = { issues: Array.from({ length: 7 }, (_, i) => issue(`i${i}`)), readiness: readiness() }
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('Review step issue list (B1)', () => {
  it('lists every issue even when the server says issuesShown is false', async () => {
    list = { issues: [issue('a')], readiness: readiness({ issuesShown: false, ready: true, acknowledgeRequired: false, blockingOpen: 1 }) }
    await mount()
    expect(screen.getByText('Blocking (1)')).toBeTruthy()
    expect(screen.getByText(/Cross-sectional survey of nurses in rural district hospitals a…/)).toBeTruthy()
  })

  it('shows the section title, the offending text, the rule and a link to the section', async () => {
    await mount()
    const section = screen.getByRole('region', { name: 'Characteristics of the included studies' })
    expect(within(section).getByText('PLACEHOLDER_TEXT (7)')).toBeTruthy()
    expect(within(section).getAllByText('PLACEHOLDER_TEXT').length).toBeGreaterThan(0)
    const link = within(section).getByRole('link', { name: 'Go to section' })
    expect(link.getAttribute('href')).toBe('?step=draft#lr-sec-evidence')
    fireEvent.click(link)
    expect(navigate).toHaveBeenCalledWith({ search: '?step=draft', hash: '#lr-sec-evidence' })
  })

  it('groups repeats of one rule: the first five, the rest behind "Show all"', async () => {
    await mount()
    expect(screen.getAllByText(/Cross-sectional survey of nurses/).length).toBe(ISSUES_SHOWN_PER_CODE)
    fireEvent.click(screen.getByRole('button', { name: 'Show all 7' }))
    expect(screen.getAllByText(/Cross-sectional survey of nurses/).length).toBe(7)
  })
})

describe('Review step export gate (B2)', () => {
  it('asks before exporting with blocking issues open, and sends the acknowledgement', async () => {
    await mount()
    fireEvent.click(screen.getByRole('button', { name: /Word/ }))
    expect(await screen.findByText(acknowledgePrompt(7))).toBeTruthy()
    expect(screen.getByText('7 blocking issues are open. Export anyway? This is recorded.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Export anyway' }))
    await waitFor(() => expect(api.exportFile).toHaveBeenCalledWith('r1', 'docx', true))
  })

  it('exports nothing when the student cancels', async () => {
    await mount()
    fireEvent.click(screen.getByRole('button', { name: /PDF/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByText(acknowledgePrompt(7))).toBeNull())
    expect(api.exportFile).not.toHaveBeenCalled()
  })

  it('exports as before when nothing blocking is open', async () => {
    list = { issues: [], readiness: readiness({ ready: true, blockingOpen: 0, acknowledgeRequired: false }) }
    await mount()
    fireEvent.click(screen.getByRole('button', { name: /Word/ }))
    await waitFor(() => expect(api.exportFile).toHaveBeenCalledWith('r1', 'docx', false))
    expect(screen.queryByText(/Export anyway\?/)).toBeNull()
  })

  it('asks when the server finds something the check had not, then repeats with the acknowledgement', async () => {
    list = { issues: [], readiness: readiness({ ready: true, blockingOpen: 0, acknowledgeRequired: false }) }
    api.exportFile.mockRejectedValueOnce({ code: 'ERROR', serverCode: 'EXPORT_BLOCKED', message: '2 blocking issues are open. Fix them, or export anyway: the export is then recorded.' })
    await mount()
    fireEvent.click(screen.getByRole('button', { name: /Word/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Export anyway' }))
    await waitFor(() => expect(api.exportFile).toHaveBeenLastCalledWith('r1', 'docx', true))
  })

  it('keeps export closed while a section is not written (a hard stop)', async () => {
    list = { issues: [], readiness: readiness({ ready: false, blockingOpen: 0, acknowledgeRequired: false, notDrafted: ['Conclusion'] }) }
    await mount()
    expect((screen.getByRole('button', { name: /Word/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('lets a section changed since the check be exported after confirming it', async () => {
    list = { issues: [], readiness: readiness({ ready: false, blockingOpen: 0, acknowledgeRequired: true, notVerified: ['Introduction'] }) }
    await mount()
    expect((screen.getByRole('button', { name: /Word/ }) as HTMLButtonElement).disabled).toBe(false)
  })
})

describe('Step lists come from STEPS (G4)', () => {
  it('the Review & export step reaches a list that includes "Screen & extract"', async () => {
    const { StudioStepRail } = await import('./StudioStepRail')
    render(<StudioStepRail steps={STEPS} current={stepIndex('review')} reached={reachedStep('Reviewing')} onSelect={() => {}} />)
    expect(screen.getAllByText('Screen & extract').length).toBeGreaterThan(0)
    expect(screen.getByRole('option', { name: /Screen & extract/ })).toBeTruthy()
    expect(reachedStep('Reviewing')).toBe(STEPS.length - 1)
    expect(reachedStep('Extracting')).toBe(stepIndex('screen'))
  })

  it('B2: names sections changed since the last check in the export confirmation', () => {
    expect(acknowledgePrompt(0, 1)).toBe('1 section has changed since the last check. Export anyway? This is recorded.')
    expect(acknowledgePrompt(2, 3)).toBe('2 blocking issues are open and 3 sections have changed since the last check. Export anyway? This is recorded.')
  })
})
