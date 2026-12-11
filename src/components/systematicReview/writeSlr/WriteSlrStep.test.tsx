// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import toast, { Toaster } from 'react-hot-toast'
import type {
  Manuscript, ManuscriptChecks, ManuscriptSection, ManuscriptSectionKey, ManuscriptStatus, SystematicReviewDetail,
} from '../../../types/systematicReview'
import { makeCriterion, makeDetail } from '../testFixtures'

const sr = vi.hoisted(() => ({
  getManuscript: vi.fn(), getManuscriptStatus: vi.fn(), getManuscriptChecks: vi.fn(), startManuscript: vi.fn(), refreshManuscriptTables: vi.fn(),
  restoreManuscriptSection: vi.fn(), regenerateManuscriptSection: vi.fn(), updateManuscriptSection: vi.fn(),
}))
const prisma = vi.hoisted(() => ({ flow: vi.fn(), manuscriptWithFigure: vi.fn() }))
vi.mock('../../../api/systematicReview', () => ({ systematicReviewApi: sr }))
vi.mock('../../../api/prisma', () => ({ prismaApi: prisma, prismaUnreconciled: (e: { code?: string }) => (e?.code === 'PRISMA_UNRECONCILED' ? { issues: [] } : null) }))
vi.mock('../../../hooks/useCreditGate', () => ({ useCreditGate: () => () => true }))
vi.mock('../../prisma/prismaExport', () => ({ prismaPngBase64: vi.fn(async () => null) }))
vi.mock('../../app/PrismaFlowDiagram', () => ({ default: () => <div>PRISMA diagram</div> }))
vi.mock('../../../lib/utils', async () => ({ ...(await vi.importActual<object>('../../../lib/utils')), downloadBlob: vi.fn() }))

import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import { WriteSlrStep } from './WriteSlrStep'

const KEYS: [ManuscriptSectionKey, string, 'Written' | 'Built'][] = [
  ['Abstract', 'Abstract', 'Written'], ['Introduction', 'Introduction', 'Written'], ['Methods', 'Methods', 'Built'],
  ['StudyCharacteristics', 'Study characteristics', 'Built'], ['RiskOfBiasByDomain', 'Risk of bias in included studies', 'Built'],
  ['Results', 'Results', 'Written'], ['Discussion', 'Discussion', 'Written'], ['Limitations', 'Limitations', 'Written'], ['Conclusion', 'Conclusion', 'Written'],
]
const section = (key: ManuscriptSectionKey, kind: 'Written' | 'Built', over: Partial<ManuscriptSection> = {}): ManuscriptSection => ({
  key, title: key, content: kind === 'Built' && key !== 'Methods' ? '| # | Study |\n|---|---|\n| 1 | Okello |' : `Text of ${key} [1].`, wordCount: 120, sortOrder: 0,
  generatedAt: '2026-12-01T08:00:00Z', updatedAt: '', kind, isEdited: false, hasPrevious: false, canRestoreWritten: false, targetWords: kind === 'Written' ? 300 : 0, ...over,
})
const manuscript = (over: Partial<Manuscript> = {}, sections: ManuscriptSection[] = KEYS.map(([k, , kind]) => section(k, kind))): Manuscript => ({
  sections, citations: [{ paperId: 'p1', index: 1, title: 'T', authors: 'A', journal: 'J', publicationDate: '2020', doi: '', citationText: 'Okello, J. (2020). A trial.' }],
  generatedAt: '2026-12-01T08:00:00Z', wordCount: 1080, staleReasons: [], ...over,
})
const status = (over: Partial<ManuscriptStatus> = {}): ManuscriptStatus => ({ sections: 9, expectedSections: 9, generating: false, done: 0, total: 0, error: null, staleCount: 0, editedSections: 0, ...over })
const checks = (over: Partial<ManuscriptChecks> = {}): ManuscriptChecks => ({ readinessBlockers: [], prismaIssues: [], issues: [], ...over })

const loadDetail = vi.fn()
const onGoToStep = vi.fn()
const detail = (over: Partial<SystematicReviewDetail> = {}) => makeDetail({
  criteria: [makeCriterion()], fullTextScreeningSummary: { total: 3, included: 3, excluded: 0, needsManualReview: 0, pending: 0 } as never, ...over,
})

function setup(d: SystematicReviewDetail = detail()) {
  useSystematicReviewStore.setState({ details: { [d.id]: d }, loadDetail })
  return render(<><WriteSlrStep detail={d} onGoToStep={onGoToStep} /><Toaster /></>)
}
const purple = () => screen.getAllByRole('button').filter(b => b.className.split(/\s+/).includes('bg-purple-accent'))

beforeEach(() => {
  vi.clearAllMocks()
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia
  sr.getManuscript.mockResolvedValue(manuscript())
  sr.getManuscriptStatus.mockResolvedValue(status())
  sr.getManuscriptChecks.mockResolvedValue(checks())
  sr.startManuscript.mockResolvedValue({ jobId: 'j' })
  sr.updateManuscriptSection.mockImplementation(async (_id: string, key: ManuscriptSectionKey, content: string) => section(key, 'Written', { content, isEdited: true, canRestoreWritten: true }))
  prisma.flow.mockResolvedValue({ reconciled: true, issues: [] })
  prisma.manuscriptWithFigure.mockResolvedValue(new Blob(['x']))
  loadDetail.mockResolvedValue(undefined)
})
afterEach(() => { cleanup(); toast.remove() })

describe('the manuscript', () => {
  it('shows all nine sections in document order, tables rendered as tables', async () => {
    setup()
    await screen.findByRole('region', { name: 'Conclusion' })
    const headings = screen.getAllByRole('heading', { level: 3 })
    expect(headings.map(h => h.textContent).filter(t => KEYS.some(([, label]) => label === t))).toEqual(KEYS.map(([, label]) => label))
    const study = screen.getByRole('region', { name: 'Study characteristics' })
    expect(within(study).getByRole('table')).toBeTruthy()
    expect(within(study).getByText('Built from your data · 120 words')).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Abstract' })).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'Abstract' })).getByText('Written by the model · 120 words · aim for about 300')).toBeTruthy()
  })

  it('offers export as the one purple action, with the citations listed', async () => {
    setup()
    await screen.findByRole('button', { name: /Export \.docx/ })
    expect(purple()).toHaveLength(1)
    expect(screen.getByText('Okello, J. (2020). A trial.')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Write it all again \(10 credits\)/ })).toBeTruthy()
  })
})

describe('writing it', () => {
  beforeEach(() => { sr.getManuscript.mockResolvedValue(null); sr.getManuscriptStatus.mockResolvedValue(status({ sections: 0 })) })

  it('starts the background writing with the cost shown', async () => {
    setup()
    const write = await screen.findByRole('button', { name: 'Write the manuscript' })
    expect(screen.getByText(/costs 10 credits\. Every section is saved together, or none is/)).toBeTruthy()
    expect(purple()).toHaveLength(1)
    fireEvent.click(write)
    await waitFor(() => expect(sr.startManuscript).toHaveBeenCalledWith('r1', false))
  })

  it('shows progress for a writing in flight, and what went wrong with the last one', async () => {
    sr.getManuscriptStatus.mockResolvedValue(status({ sections: 0, generating: true, done: 2, total: 6 }))
    const { unmount } = setup()
    expect(await screen.findByText('Writing section 3 of 6')).toBeTruthy()
    expect(screen.getByText(/Nothing is saved until every section is done/)).toBeTruthy()
    unmount()

    sr.getManuscriptStatus.mockResolvedValue(status({ sections: 0, error: 'The manuscript could not be written. Nothing was changed and nothing was charged. Try again.' }))
    setup()
    expect((await screen.findByRole('alert')).textContent).toMatch(/Nothing was changed and nothing was charged/)
  })

  it('lists what is outstanding when screening is unfinished, and writes anyway only when asked', async () => {
    sr.startManuscript.mockRejectedValueOnce({ code: 'MANUSCRIPT_NOT_READY', message: 'x', details: { blockers: [{ type: 'TitleAbstractScreeningIncomplete', detail: '639 of 1140 records have not been screened.' }] } })
    setup()
    fireEvent.click(await screen.findByRole('button', { name: 'Write the manuscript' }))
    expect(await screen.findByText('639 of 1140 records have not been screened.')).toBeTruthy()
    sr.startManuscript.mockResolvedValue({ jobId: 'j' })
    const callsBefore = sr.startManuscript.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: 'Write it up anyway' }))
    // L1: a paid write is never started by that button alone; it asks first and says what it costs.
    expect(await screen.findByText(/Write it up with screening unfinished\?/)).toBeTruthy()
    expect(screen.getByText(/This costs 10 credits/)).toBeTruthy()
    expect(sr.startManuscript.mock.calls.length).toBe(callsBefore)
    fireEvent.click(screen.getByRole('button', { name: 'Write it up anyway (10 credits)' }))
    await waitFor(() => expect(sr.startManuscript).toHaveBeenLastCalledWith('r1', true))
  })

  it('shows the PRISMA problems up front, with no way round them', async () => {
    sr.getManuscriptChecks.mockResolvedValue(checks({ prismaIssues: ['Screened (120) is more than records after duplicates (100).'] }))
    setup()
    expect(await screen.findByText(/The PRISMA counts do not reconcile/)).toBeTruthy()
    expect(screen.getByText('Screened (120) is more than records after duplicates (100).')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Open the PRISMA view' }))
    expect(await screen.findByText('PRISMA diagram')).toBeTruthy()
  })
})

describe('keeping it current', () => {
  it('says what changed in the review, and rebuilds the tables for free', async () => {
    sr.getManuscript.mockResolvedValue(manuscript({ staleReasons: ['3 extracted values changed after this was written.', 'The included studies changed since this was written: 1 added, 0 removed.'] }))
    sr.refreshManuscriptTables.mockResolvedValue(manuscript())
    setup()
    expect(await screen.findByText('3 extracted values changed after this was written.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Refresh the tables (free)' }))
    await waitFor(() => expect(sr.refreshManuscriptTables).toHaveBeenCalledWith('r1'))
  })

  it('lists the consistency issues before export, naming the section', async () => {
    sr.getManuscriptChecks.mockResolvedValue(checks({ issues: [{ type: 'Fabricated', section: 'Results', detail: 'A mean difference is stated but nothing was pooled.' }] }))
    setup()
    expect(await screen.findByText(/does not reconcile with the review's own data/)).toBeTruthy()
    expect(screen.getByText(/A mean difference is stated but nothing was pooled\./)).toBeTruthy()
  })

  it('offers "Export anyway" only after the export gate stops it', async () => {
    prisma.manuscriptWithFigure.mockRejectedValueOnce({ code: 'MANUSCRIPT_CONSISTENCY_BLOCKED', message: 'x', details: { issues: [{ type: 'T', section: 'Results', detail: 'Numbers disagree.' }] } })
    setup()
    fireEvent.click(await screen.findByRole('button', { name: /Export \.docx/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Export anyway' }))
    await waitFor(() => expect(prisma.manuscriptWithFigure).toHaveBeenLastCalledWith('r1', null, true))
  })

  it('asks before writing everything again, naming the edited sections it will replace', async () => {
    sr.getManuscript.mockResolvedValue(manuscript({}, KEYS.map(([k, , kind]) => section(k, kind, k === 'Discussion' ? { isEdited: true, canRestoreWritten: true } : {}))))
    setup()
    fireEvent.click(await screen.findByRole('button', { name: /Write it all again/ }))
    expect(await screen.findByText(/1 section you edited will be replaced\. Each keeps its earlier text, so you can go back\./)).toBeTruthy()
    expect(sr.startManuscript).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Write it again' }))
    await waitFor(() => expect(sr.startManuscript).toHaveBeenCalledWith('r1', false))
  })
})

describe('a section', () => {
  it('saves an edit on leaving the box, shows it as edited, and says so when saving fails', async () => {
    setup()
    const card = await screen.findByRole('region', { name: 'Discussion' })
    fireEvent.click(within(card).getByRole('button', { name: 'Edit' }))
    const box = within(card).getByLabelText('Discussion text')
    fireEvent.change(box, { target: { value: 'My own text [1].' } })
    expect(within(card).getByText('Not saved yet')).toBeTruthy()
    fireEvent.blur(box)
    await waitFor(() => expect(sr.updateManuscriptSection).toHaveBeenCalledWith('r1', 'Discussion', 'My own text [1].'))

    sr.updateManuscriptSection.mockRejectedValueOnce(new Error('offline'))
    fireEvent.change(box, { target: { value: 'More [1].' } })
    fireEvent.blur(box)
    expect((await within(card).findByRole('alert')).textContent).toMatch(/Couldn't save your edit\. It is still in the box/)
    expect((within(card).getByLabelText('Discussion text') as HTMLTextAreaElement).value).toBe('More [1].')
  })

  it('shows the cost on a written section, and that a table refreshes for free', async () => {
    setup()
    const written = await screen.findByRole('region', { name: 'Discussion' })
    expect(within(written).getByRole('button', { name: 'Regenerate (10 credits)' })).toBeTruthy()
    const table = screen.getByRole('region', { name: 'Study characteristics' })
    expect(within(table).getByRole('button', { name: 'Refresh (free)' })).toBeTruthy()
  })

  it('goes back to the written text, and swaps with the earlier text', async () => {
    sr.getManuscript.mockResolvedValue(manuscript({}, KEYS.map(([k, , kind]) => section(k, kind, k === 'Discussion' ? { isEdited: true, canRestoreWritten: true, hasPrevious: true } : {}))))
    sr.restoreManuscriptSection.mockResolvedValue(section('Discussion', 'Written'))
    setup()
    const card = await screen.findByRole('region', { name: 'Discussion' })
    expect(within(card).getByText('Edited by you')).toBeTruthy()
    fireEvent.click(within(card).getByRole('button', { name: /Go back to the written version/ }))
    await waitFor(() => expect(sr.restoreManuscriptSection).toHaveBeenCalledWith('r1', 'Discussion', 'written'))
    fireEvent.click(within(card).getByRole('button', { name: /Swap with the earlier text/ }))
    await waitFor(() => expect(sr.restoreManuscriptSection).toHaveBeenCalledWith('r1', 'Discussion', 'previous'))
  })
})

describe('the empty state', () => {
  it('points to full text screening when nothing is included yet', async () => {
    setup(detail({ fullTextScreeningSummary: null }))
    fireEvent.click(await screen.findByRole('button', { name: 'Go to full text screening' }))
    expect(onGoToStep).toHaveBeenCalledWith('screening-ft')
  })
})
