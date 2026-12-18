// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import toast, { Toaster } from 'react-hot-toast'
import { MemoryRouter } from 'react-router-dom'
import type { LedgerCounts, ScreeningProgress, ScreeningQueue, ScreeningQueueItem } from '../../../types/screeningLedger'
import type { SystematicReviewDetail } from '../../../types/systematicReview'
import { makeCriterion, makeDetail } from '../testFixtures'

const ledger = vi.hoisted(() => ({
  getSettings: vi.fn(), updateSettings: vi.fn(), getQueue: vi.fn(), getCounts: vi.fn(), getRecordText: vi.fn(), recordDecision: vi.fn(),
  undo: vi.fn(), getHistory: vi.fn(), getRankingStatus: vi.fn(), refreshRanking: vi.fn(), linkReports: vi.fn(), unlinkReport: vi.fn(), setEvidenceRole: vi.fn(),
}))
vi.mock('../../../api/screeningLedger', () => ({ screeningLedgerApi: ledger, ledgerErrorMessage: (_e: unknown, f: string) => f }))
const sr = vi.hoisted(() => ({
  getFetchStatus: vi.fn(), getFullTextScreeningRecords: vi.fn(), getFullTextScreeningRunStatus: vi.fn(), runFullTextScreening: vi.fn(),
  uploadPdf: vi.fn(), useAbstractFallback: vi.fn(), useAbstractFallbackForAll: vi.fn(), findOpenAccess: vi.fn(), getOpenAccessLookupStatus: vi.fn(),
  getDetail: vi.fn(),
}))
vi.mock('../../../api/systematicReview', () => ({ systematicReviewApi: sr }))

import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import { FullTextStep } from './FullTextStep'

const progress = (over: Partial<ScreeningProgress> = {}): ScreeningProgress => ({
  stage: 'FullText', uniqueRecords: 10, screened: 0, unscreened: 10, unresolved: 0, relevantIdentified: 0, needsReassessment: 0, recentWindow: 0, recentRelevant: 0,
  stateCounts: {}, includedReports: 0, includedStudies: 0, latestStop: null, conflicts: 0, awaitingOtherReviewers: 0, myDecisions: 0, myIncluded: 0, myExcluded: 0,
  recordsSinceLastRelevant: null, withoutAbstract: 0, requiredReviewers: 1, agreement: null, ...over,
})
const item = (over: Partial<ScreeningQueueItem> = {}): ScreeningQueueItem => ({
  paperId: 'p1', title: 'Tablets and engagement', authors: 'Okello', publicationDate: '2014', journal: 'Computers & Education', doi: null,
  abstract: 'Abstract about undergraduate students.', sourceUrl: null, source: 'OpenAlex', hasAbstract: true, fullTextAvailable: true,
  state: 'AwaitingFullTextAssessment', resolution: 'None', rankPosition: null, rankingRunId: null, otherReviewerCount: 0, needsReassessment: false,
  evidenceRole: 'Direct', studyGroupId: null, linkedDuplicates: 0, aiSuggestion: null, currentLabel: null, fullTextBasis: 'FullText', fullTextSource: 'Uploaded PDF', ...over,
})
const queue = (items: ScreeningQueueItem[], view = 'next'): ScreeningQueue => ({
  stage: 'FullText', view: view as never, items, progress: progress(),
  ranking: { state: 'none', runId: null, rankedAt: null, relevantLabels: 0, irrelevantLabels: 0, canTrain: false, message: null, modelName: null, asReviewVersion: null, seed: null, trainedOnLabels: null, serviceAvailable: null },
  criteria: [{ id: 'c1', type: 'Population', name: 'Population', description: 'Students in Africa', include: 'Undergraduate students', exclude: 'Secondary school pupils' }],
  access: 'owner', mode: 'ReviewerLedger', requiredReviewers: 1,
})
const counts = (over: Partial<LedgerCounts> = {}): LedgerCounts => ({
  recordsImported: 20, uniqueRecords: 10, fullTextSought: 0, fullTextUnavailable: 0, fullTextAwaitingAssessment: 6, fullTextExcluded: 0, fullTextUnresolved: 0,
  includedReports: 0, includedStudies: 0, contextualSources: 0, fullTextExclusionReasons: null, ...over,
})
const settings = (mode: 'AiAssisted' | 'ReviewerLedger') => ({ mode, requiredReviewers: 1, ownerId: 'u1', access: 'owner', members: [] })
const detail = (over: Partial<SystematicReviewDetail> = {}) => makeDetail({ criteria: [makeCriterion()], ...over })

function setup(d: SystematicReviewDetail = detail()) {
  useSystematicReviewStore.setState({ details: { [d.id]: d } })
  return render(<MemoryRouter><FullTextStep detail={d} /><Toaster /></MemoryRouter>)
}
const purple = () => screen.getAllByRole('button').filter(b => b.className.split(/\s+/).includes('bg-purple-accent'))

beforeEach(() => {
  vi.clearAllMocks()
  try { localStorage.clear() } catch { /* ignore */ }
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia
  ledger.getSettings.mockResolvedValue(settings('ReviewerLedger'))
  ledger.getQueue.mockImplementation(async (_id: string, _stage: string, view: string) => queue(view === 'included' ? [] : [item()], view))
  ledger.getCounts.mockResolvedValue(counts())
  ledger.getRankingStatus.mockResolvedValue(queue([]).ranking)
  ledger.getRecordText.mockResolvedValue({ basis: 'FullText', source: 'Uploaded PDF', text: 'Methods. Undergraduate students used tablets. Tablets improved engagement.', truncated: false })
  ledger.recordDecision.mockResolvedValue({})
  ledger.linkReports.mockResolvedValue({ studyGroupId: 'g1', reportCount: 2 })
  ledger.unlinkReport.mockResolvedValue(undefined)
  ledger.setEvidenceRole.mockResolvedValue(undefined)
  sr.getFetchStatus.mockResolvedValue({ isFetching: false, fetchedQueries: [], sourceCounts: { OpenAlex: 5, PubMed: 2, Scopus: 0 }, totalFetched: 7, truncatedSources: [] })
  sr.getFullTextScreeningRecords.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 10, summary: { total: 0, included: 0, excluded: 0, needsManualReview: 0, needsPdf: 0, abstractOnly: 0, pending: 0 } })
  sr.getFullTextScreeningRunStatus.mockResolvedValue({ isRunning: false, done: 0, total: 0, skipped: 0 })
  sr.uploadPdf.mockResolvedValue({})
  sr.useAbstractFallback.mockResolvedValue({})
  sr.useAbstractFallbackForAll.mockResolvedValue({ affectedCount: 4 })
})
afterEach(() => { cleanup(); toast.remove() })

describe('reading the full text', () => {
  it('shows what the decision rests on and the full text, with the student\'s terms marked', async () => {
    setup()
    const record = await screen.findByRole('region', { name: 'Record to screen' })
    expect(within(record).getByText('Full text', { selector: 'span' })).toBeTruthy()
    const text = await within(record).findByRole('region', { name: 'Full text' })
    expect(text.textContent).toContain('Undergraduate students used tablets.')
    expect(Array.from(text.querySelectorAll('mark')).some(m => /Undergraduate/.test(m.textContent!))).toBe(true)
    expect(ledger.getRecordText).toHaveBeenCalledWith('r1', 'p1')
    expect(within(record).getByText('You are deciding from the full text.')).toBeTruthy()
    expect(within(record).getByRole('button', { name: /Include study/ })).toBeTruthy()
  })

  it('finds words in the text and can switch to the abstract', async () => {
    setup()
    const record = await screen.findByRole('region', { name: 'Record to screen' })
    await within(record).findByRole('region', { name: 'Full text' })
    fireEvent.change(within(record).getByLabelText('Find in the text'), { target: { value: 'tablets' } })
    expect(await within(record).findByText('1 of 2')).toBeTruthy()
    fireEvent.click(within(record).getByRole('button', { name: 'Next match' }))
    expect(within(record).getByText('2 of 2')).toBeTruthy()

    fireEvent.click(within(record).getByRole('button', { name: 'Abstract' }))
    expect(within(record).getByText(/Abstract about/)).toBeTruthy()
    expect(within(record).getByRole('button', { name: 'Abstract' }).getAttribute('aria-pressed')).toBe('true')
  })
})

describe('a record with no full text', () => {
  beforeEach(() => ledger.getQueue.mockImplementation(async (_i: string, _s: string, view: string) =>
    queue(view === 'included' ? [] : [item({ fullTextBasis: 'None', fullTextSource: null, state: 'FullTextSought' })], view)))

  it('offers to get it, and does not allow a judgement on a report nobody has read', async () => {
    setup()
    const record = await screen.findByRole('region', { name: 'Record to screen' })
    expect(await within(record).findByText('This record has no full text yet')).toBeTruthy()
    expect((within(record).getByRole('button', { name: /^Include/ }) as HTMLButtonElement).disabled).toBe(true)
    expect((within(record).getByRole('button', { name: /^Exclude/ }) as HTMLButtonElement).disabled).toBe(true)
    expect((within(record).getByRole('button', { name: /Full text unavailable/ }) as HTMLButtonElement).disabled).toBe(false)

    record.focus()
    fireEvent.keyDown(record, { key: 'i' })
    expect(ledger.recordDecision).not.toHaveBeenCalled()
    fireEvent.keyDown(record, { key: 'n' })
    await waitFor(() => expect(ledger.recordDecision).toHaveBeenCalledWith('r1', 'p1', expect.objectContaining({ decision: 'FullTextUnavailable' })))
  })

  it('uploads a PDF or assesses on the abstract only from the record itself', async () => {
    setup()
    const record = await screen.findByRole('region', { name: 'Record to screen' })
    const file = new File(['%PDF'], 'paper.pdf', { type: 'application/pdf' })
    fireEvent.change(within(record).getByLabelText('PDF for Tablets and engagement'), { target: { files: [file] } })
    await waitFor(() => expect(sr.uploadPdf).toHaveBeenCalledWith('r1', 'p1', file))

    fireEvent.click(within(record).getByRole('button', { name: 'Assess on the abstract only' }))
    await waitFor(() => expect(sr.useAbstractFallback).toHaveBeenCalledWith('r1', 'p1'))
  })
})

describe('abstract-only records', () => {
  it('say so, and the include button says so', async () => {
    ledger.getQueue.mockImplementation(async (_i: string, _s: string, view: string) =>
      queue(view === 'included' ? [] : [item({ fullTextBasis: 'AbstractOnly', fullTextSource: null })], view))
    setup()
    const record = await screen.findByRole('region', { name: 'Record to screen' })
    expect(within(record).getByText('Abstract only', { selector: 'span' })).toBeTruthy()
    expect(within(record).getByRole('button', { name: /Include \(abstract only\)/ })).toBeTruthy()
    expect(within(record).getByText(/reported as assessed on the abstract/)).toBeTruthy()
    expect(within(record).queryByText('This record has no full text yet')).toBeNull()
  })
})

describe('the Full texts card', () => {
  it('counts the stages and assesses the rest on the abstract only after confirming', async () => {
    ledger.getCounts.mockResolvedValue(counts({ fullTextSought: 4, fullTextUnavailable: 1, fullTextAwaitingAssessment: 6 }))
    setup()
    const card = await screen.findByRole('region', { name: 'Full texts' })
    expect(within(card).getByText(/6 reports ready to assess · 4 still need a full text · 1 not obtained/)).toBeTruthy()
    fireEvent.click(within(card).getByRole('button', { name: 'Assess all 4 on the abstract only' }))
    expect(await screen.findByText(/They are reported as assessed on the abstract/)).toBeTruthy()
    expect(sr.useAbstractFallbackForAll).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Assess on the abstract only' }))
    await waitFor(() => expect(sr.useAbstractFallbackForAll).toHaveBeenCalledWith('r1'))
  })

  it('in an AI-assisted review counts the records needing a PDF from the AI summary and offers the free-copy lookup', async () => {
    ledger.getSettings.mockResolvedValue(settings('AiAssisted'))
    ledger.getCounts.mockResolvedValue(counts({ fullTextSought: 0, fullTextAwaitingAssessment: 0 }))
    sr.getFullTextScreeningRecords.mockResolvedValue({ items: [], total: 57, page: 1, pageSize: 1, summary: { total: 57, included: 0, excluded: 0, needsManualReview: 0, needsPdf: 37, abstractOnly: 0, pending: 20 } })
    setup()
    const card = await screen.findByRole('region', { name: 'Full texts' })
    expect(await within(card).findByText(/20 reports ready to assess · 37 still need a full text/)).toBeTruthy()
    expect(within(card).getByRole('button', { name: /Find free copies/ })).toBeTruthy()
    expect(within(card).getByRole('button', { name: 'Assess all 37 on the abstract only' })).toBeTruthy()
    expect(within(card).queryByText(/Every report in this stage has a full text/)).toBeNull()
  })
})

describe('included studies', () => {
  const reports = [item({ paperId: 'a', title: 'Report A' }), item({ paperId: 'b', title: 'Report B' }), item({ paperId: 'c', title: 'Report C' })]
  const withIncluded = (list: ScreeningQueueItem[]) => ledger.getQueue.mockImplementation(async (_i: string, _s: string, view: string) =>
    queue(view === 'included' ? list : [item()], view))

  it('links selected reports into one study', async () => {
    withIncluded(reports)
    setup()
    const section = await screen.findByRole('region', { name: /You included/ })
    expect(within(section).getByText('3 reports, 3 studies')).toBeTruthy()
    const link = within(section).getByRole('button', { name: /Link selected as one study/ }) as HTMLButtonElement
    expect(link.disabled).toBe(true)
    fireEvent.click(within(section).getByRole('checkbox', { name: 'Report A' }))
    fireEvent.click(within(section).getByRole('checkbox', { name: 'Report B' }))
    fireEvent.click(within(section).getByRole('button', { name: 'Link 2 as one study' }))
    await waitFor(() => expect(ledger.linkReports).toHaveBeenCalledWith('r1', ['a', 'b']))
  })

  it('shows linked reports as one study and can unlink one', async () => {
    withIncluded([item({ paperId: 'a', title: 'Report A', studyGroupId: 'g1' }), item({ paperId: 'b', title: 'Report B', studyGroupId: 'g1' }), reports[2]])
    setup()
    const section = await screen.findByRole('region', { name: /You included/ })
    expect(within(section).getByText('3 reports, 2 studies')).toBeTruthy()
    expect(within(section).getByText('Study 1: 2 reports of one study')).toBeTruthy()
    fireEvent.click(within(section).getByRole('button', { name: /Unlink.*Report B/ }))
    await waitFor(() => expect(ledger.unlinkReport).toHaveBeenCalledWith('r1', 'b'))
  })

  it('keeps a background source out of the counts, and can count it again', async () => {
    withIncluded([reports[0], item({ paperId: 'z', title: 'Background report', evidenceRole: 'Contextual' })])
    setup()
    const section = await screen.findByRole('region', { name: /You included/ })
    expect(within(section).getByText('1 report, 1 study')).toBeTruthy()
    expect(within(section).getByText('Background sources (1)')).toBeTruthy()
    fireEvent.click(within(section).getByRole('button', { name: /Count as a study.*Background report/ }))
    await waitFor(() => expect(ledger.setEvidenceRole).toHaveBeenCalledWith('r1', 'z', 'Direct'))
  })
})

describe('reasons for exclusion', () => {
  it('lists the reasons with their counts', async () => {
    ledger.getCounts.mockResolvedValue(counts({ fullTextExcluded: 8, fullTextExclusionReasons: { 'Wrong population': 5, 'Wrong outcome': 3 } }))
    setup()
    const section = await screen.findByRole('region', { name: /Reasons for exclusion/ })
    const rows = within(section).getAllByRole('row').slice(1).map(r => r.textContent)
    expect(rows).toEqual(['Wrong population5', 'Wrong outcome3'])
    expect(within(section).getByText(/8 reports/)).toBeTruthy()
  })
})

describe('AI-assisted reviews', () => {
  it('keep the AI table with one primary action and only the databases that returned records', async () => {
    ledger.getSettings.mockResolvedValue(settings('AiAssisted'))
    setup()
    await screen.findByRole('button', { name: /Run Full Text Screening/ })
    expect(purple().map(b => b.textContent)).toEqual([expect.stringMatching(/Run Full Text Screening/)])
    const options = Array.from(document.querySelectorAll('select option')).map(o => o.textContent)
    expect(options).toEqual(expect.arrayContaining(['All sources', 'OpenAlex', 'PubMed']))
    expect(options).not.toContain('Scopus')
    expect(options).not.toContain('Snowball')
  })

  it('show the records the AI left for the reviewer, so the resolved count adds up', async () => {
    ledger.getSettings.mockResolvedValue(settings('AiAssisted'))
    sr.getFullTextScreeningRecords.mockResolvedValue({ items: [], total: 39, page: 1, pageSize: 10, summary: { total: 39, included: 8, excluded: 6, needsManualReview: 24, needsPdf: 0, abstractOnly: 39, pending: 1 } })
    setup()
    expect(await screen.findByText('38 resolved · 8 included · 6 excluded · 24 need your review · 0 need PDF decision')).toBeTruthy()
  })
})
