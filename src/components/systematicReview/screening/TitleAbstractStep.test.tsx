// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import toast, { Toaster } from 'react-hot-toast'
import { MemoryRouter } from 'react-router-dom'
import type { ScreeningProgress, ScreeningQueue, ScreeningQueueItem } from '../../../types/screeningLedger'
import type { SystematicReviewDetail } from '../../../types/systematicReview'
import { makeCriterion, makeDetail } from '../testFixtures'

const ledger = vi.hoisted(() => ({
  getSettings: vi.fn(), updateSettings: vi.fn(), getQueue: vi.fn(), recordDecision: vi.fn(), undo: vi.fn(),
  getHistory: vi.fn(), getRankingStatus: vi.fn(), refreshRanking: vi.fn(),
}))
vi.mock('../../../api/screeningLedger', () => ({ screeningLedgerApi: ledger, ledgerErrorMessage: (_e: unknown, f: string) => f }))
const sr = vi.hoisted(() => ({
  getFetchStatus: vi.fn(), getScreeningRecords: vi.fn(), getScreeningRunStatus: vi.fn(), runAiScreening: vi.fn(), getDetail: vi.fn(),
  getScreeningAgreementSummary: vi.fn(),
}))
vi.mock('../../../api/systematicReview', () => ({ systematicReviewApi: sr }))
const rq = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('../../../api/reviewQuality', () => ({ reviewQualityApi: rq }))

import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import LedgerScreeningPanel from '../../app/screening/LedgerScreeningPanel'
import { TitleAbstractStep } from './TitleAbstractStep'

const progress = (over: Partial<ScreeningProgress> = {}): ScreeningProgress => ({
  stage: 'TitleAbstract', uniqueRecords: 120, screened: 0, unscreened: 120, unresolved: 0, relevantIdentified: 0, needsReassessment: 0,
  recentWindow: 0, recentRelevant: 0, stateCounts: {}, includedReports: 0, includedStudies: 0, latestStop: null, conflicts: 0,
  awaitingOtherReviewers: 0, myDecisions: 0, myIncluded: 0, myExcluded: 0, recordsSinceLastRelevant: null, withoutAbstract: 0,
  requiredReviewers: 1, agreement: null, ...over,
})
const item = (over: Partial<ScreeningQueueItem> = {}): ScreeningQueueItem => ({
  paperId: 'p1', title: 'Undergraduate engagement with mobile learning', authors: 'Okello', publicationDate: '2014', journal: 'Computers & Education',
  doi: null, abstract: 'Undergraduate students used apps. Secondary school pupils were not included.', sourceUrl: null, source: 'OpenAlex', hasAbstract: true,
  fullTextAvailable: false, state: 'AwaitingTitleAbstract', resolution: 'None', rankPosition: null, rankingRunId: null, otherReviewerCount: 0,
  needsReassessment: false, evidenceRole: 'Direct', studyGroupId: null, linkedDuplicates: 0, aiSuggestion: null, currentLabel: null, ...over,
})
const queue = (over: Partial<ScreeningQueue> = {}, p: Partial<ScreeningProgress> = {}): ScreeningQueue => ({
  stage: 'TitleAbstract', view: 'next', items: [item()], progress: progress(p),
  ranking: { state: 'none', runId: null, rankedAt: null, relevantLabels: 0, irrelevantLabels: 0, canTrain: false, message: null, modelName: null, asReviewVersion: null, seed: null, trainedOnLabels: null, serviceAvailable: null },
  criteria: [{ id: 'c1', type: 'Population', name: 'Population', description: 'Higher-education students in Africa', include: 'Undergraduate students\nUniversity students', exclude: 'Secondary school pupils' }],
  access: 'owner', mode: 'ReviewerLedger', requiredReviewers: 1, ...over,
})
const settings = (mode: 'AiAssisted' | 'ReviewerLedger') => ({ mode, requiredReviewers: 1, ownerId: 'u1', access: 'owner', members: [] })

const detail = (over: Partial<SystematicReviewDetail> = {}) => makeDetail({
  criteria: [makeCriterion()],
  screeningSummary: { total: 120, pending: 120, included: 0, excluded: 0, needsManualReview: 0, manual: 0 },
  ...over,
})
function setup(d: SystematicReviewDetail) {
  useSystematicReviewStore.setState({ details: { [d.id]: d } })
  return render(<MemoryRouter><TitleAbstractStep detail={d} /><Toaster /></MemoryRouter>)
}
const purple = () => screen.getAllByRole('button').filter(b => b.className.split(/\s+/).includes('bg-purple-accent'))

beforeEach(() => {
  vi.clearAllMocks()
  try { localStorage.clear() } catch { /* ignore */ }
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia
  ledger.getSettings.mockResolvedValue(settings('ReviewerLedger'))
  ledger.getQueue.mockResolvedValue(queue())
  ledger.getRankingStatus.mockResolvedValue(queue().ranking)
  ledger.recordDecision.mockResolvedValue({})
  sr.getFetchStatus.mockResolvedValue({ isFetching: false, fetchedQueries: [], sourceCounts: { OpenAlex: 100, PubMed: 20, Library: 0, Scopus: 0 }, totalFetched: 120, truncatedSources: [] })
  sr.getScreeningRecords.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 50, summary: { total: 120, pending: 2000, included: 0, excluded: 0, needsManualReview: 0, manual: 0 } })
  sr.getScreeningRunStatus.mockResolvedValue({ isRunning: false, done: 0, total: 0 })
  sr.getScreeningAgreementSummary.mockResolvedValue(null)
  rq.get.mockResolvedValue({ agreement: [] })
})
afterEach(() => { cleanup(); toast.remove() })

describe('reviewer-led screening', () => {
  it('shows the record with the criteria as lists, and no purple button of its own', async () => {
    setup(detail())
    expect(await screen.findByRole('heading', { name: /Undergraduate engagement with mobile learning/ })).toBeTruthy()
    const aside = screen.getByText('Eligibility criteria').closest('aside')!
    const include = within(aside).getAllByText('Include')[0].parentElement!
    expect(within(include).getAllByRole('listitem').map(li => li.textContent)).toEqual(['Undergraduate students', 'University students'])
    expect(purple()).toHaveLength(0)
  })

  it('marks the student\'s Include and Exclude terms, not by colour alone, and can switch the marks off', async () => {
    setup(detail())
    const record = await screen.findByRole('region', { name: 'Record to screen' })
    const marks = Array.from(record.querySelectorAll('mark'))
    expect(marks.some(m => m.textContent === 'Undergraduate' || m.textContent === 'Undergraduate students')).toBe(true)
    expect(marks.find(m => m.textContent === 'Secondary school pupils')!.className).toContain('decoration-wavy')
    expect(marks.find(m => /Undergraduate/.test(m.textContent!))!.className).toContain('underline')

    fireEvent.click(screen.getByRole('checkbox', { name: /Mark my Include and Exclude terms/ }))
    expect(record.querySelectorAll('mark')).toHaveLength(0)
    expect(localStorage.getItem('ledger.highlight')).toBe('0')
  })

  it('lists my own Included and Excluded records as views', async () => {
    ledger.getQueue.mockImplementation(async (_id: string, _stage: string, view: string) =>
      queue({ view: view as never, items: view === 'excluded' ? [item({ paperId: 'p9', title: 'An excluded record' })] : [item()] }, { myIncluded: 3, myExcluded: 7, screened: 10 }))
    setup(detail())
    const group = await screen.findByRole('group', { name: 'Which records to show' })
    expect(within(group).getByRole('button', { name: 'Included (3)' })).toBeTruthy()
    fireEvent.click(within(group).getByRole('button', { name: 'Excluded (7)' }))
    await waitFor(() => expect(ledger.getQueue).toHaveBeenCalledWith('r1', 'TitleAbstract', 'excluded', 25, 0, undefined))
    expect(await screen.findByRole('heading', { name: 'An excluded record' })).toBeTruthy()
    expect(within(group).getByRole('button', { name: 'Excluded (7)' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('decides with a shortcut only while the record has focus, and announces the result', async () => {
    ledger.getQueue
      .mockResolvedValueOnce(queue())
      .mockResolvedValue(queue({ items: [item({ paperId: 'p2', title: 'Next record' })] }, { screened: 1, unscreened: 119 }))
    setup(detail())
    const record = await screen.findByRole('region', { name: 'Record to screen' })

    // Focus is elsewhere: the key does nothing.
    fireEvent.keyDown(document.body, { key: 'i' })
    expect(ledger.recordDecision).not.toHaveBeenCalled()

    record.focus()
    fireEvent.keyDown(record, { key: 'i' })
    await waitFor(() => expect(ledger.recordDecision).toHaveBeenCalledWith('r1', 'p1', expect.objectContaining({ stage: 'TitleAbstract', decision: 'Include' })))
    expect(await screen.findByText('Included. 1 of 120 decided · 119 not screened.')).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Record to screen' })))
  })

  it('has a real progress bar with its value in words', async () => {
    ledger.getQueue.mockResolvedValue(queue({}, { screened: 30, unresolved: 5, unscreened: 85 }))
    setup(detail())
    const bar = await screen.findByRole('progressbar', { name: 'Records decided' })
    expect(bar.getAttribute('aria-valuenow')).toBe('30')
    expect(bar.getAttribute('aria-valuetext')).toBe('30 of 120 decided · 5 uncertain · 85 not screened')
  })

  it('puts export, stop and settings in one options menu', async () => {
    setup(detail())
    fireEvent.click(await screen.findByRole('button', { name: 'Screening options' }))
    const menu = screen.getByRole('menu')
    for (const name of [/Export the screening ledger/, /Export the audit history/, /Methods text from the record/, /Stop screening/, /Screening settings/])
      expect(within(menu).getByRole('menuitem', { name })).toBeTruthy()
  })
})

describe('AI suggestions and their cost', () => {
  it('in reviewer-led mode: the AI run is secondary, limited to the next 100 records, and priced from the server formula', async () => {
    setup(detail())
    fireEvent.click(await screen.findByRole('button', { name: /AI suggestions/ }))
    const run = await screen.findByRole('button', { name: 'Suggest for the next 100 records' })
    expect(run.className).not.toContain('bg-purple-accent')
    expect(screen.getByText(/About 10 credits \(1 per 10 records, at least 8, so up to 80 records cost 8\)/)).toBeTruthy()
    expect(screen.queryByText(/about \d+ min/i)).toBeNull()
  })

  it('in reviewer-led mode: the batch is chosen, and nothing starts until the cost is confirmed (#118.6e)', async () => {
    sr.runAiScreening.mockResolvedValue({ jobId: 'j1' })
    setup(detail())
    fireEvent.click(await screen.findByRole('button', { name: /AI suggestions/ }))
    fireEvent.change(await screen.findByRole('combobox', { name: 'Records' }), { target: { value: '25' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Suggest for the next 25 records' }))
    expect(sr.runAiScreening).not.toHaveBeenCalled()
    const confirm = screen.getByRole('group', { name: 'Confirm the AI run' })
    expect(confirm.textContent).toContain('Suggest for the next 25 records for 8 credits?')
    expect(confirm.textContent).toContain('Runs of 80 records or fewer all cost the minimum 8 credits.')
    fireEvent.click(within(confirm).getByRole('button', { name: 'Start for 8 credits' }))
    await waitFor(() => expect(sr.runAiScreening).toHaveBeenCalledWith('r1', 25))
  })

  it('shows the run as starting, then running, and only polls once the server has accepted it (#118.7a)', async () => {
    let accept: (v: { jobId: string }) => void = () => {}
    sr.runAiScreening.mockReturnValue(new Promise(r => { accept = r }))
    setup(detail())
    fireEvent.click(await screen.findByRole('button', { name: /AI suggestions/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Suggest for the next 100 records' }))
    fireEvent.click(within(screen.getByRole('group', { name: 'Confirm the AI run' })).getByRole('button', { name: /^Start for/ }))
    expect(await screen.findByText('Starting the AI run…')).toBeTruthy()
    const pollsBefore = sr.getScreeningRunStatus.mock.calls.length
    sr.getScreeningRunStatus.mockResolvedValue({ isRunning: true, done: 0, total: 100 })
    expect(sr.getScreeningRunStatus.mock.calls.length).toBe(pollsBefore) // no poll while the start is in flight
    accept({ jobId: 'j1' })
    expect(await screen.findByText('Running in the background. You can keep screening.')).toBeTruthy()
    await waitFor(() => expect(sr.getScreeningRunStatus.mock.calls.length).toBeGreaterThan(pollsBefore))
  })

  it('in AI-assisted mode: one purple button, priced for the whole pool, and the mode switch asks first', async () => {
    ledger.getSettings.mockResolvedValue(settings('AiAssisted'))
    setup(detail())
    const run = await screen.findByRole('button', { name: 'Run AI screening on 2000 records' })
    expect(purple().map(b => b.textContent)).toEqual(['Run AI screening on 2000 records'])
    expect(screen.getByText(/About 200 credits/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Switch to reviewer-led' }))
    // (The shared confirmation modal has no dialog role, so it is found by its text.)
    expect(await screen.findByText(/AI verdicts become suggestions only/)).toBeTruthy()
    expect(ledger.updateSettings).not.toHaveBeenCalled()
    expect(run).toBeTruthy()
  })

  it('shows the two-screener kappa in the consistency check instead of an empty 0%', async () => {
    ledger.getSettings.mockResolvedValue(settings('AiAssisted'))
    sr.getScreeningAgreementSummary.mockResolvedValue({ compared: 0, agreements: 0, disagreements: 0, percentAgreement: 0, disagreementList: [] })
    rq.get.mockResolvedValue({ agreement: [{ stage: 'TitleAbstract', records: 1431, kappa: 0.31515, kappaLabel: 'fair', percentAgreement: 71.488,
      adjudicated: 539, changedByAdjudication: 501, passAModel: 'deepseek/deepseek-v4.1-flash', passBModel: 'google/gemini-3.1-flash-lite', adjudicatorModel: 'deepseek/deepseek-v4-pro' }] })
    setup(detail())
    expect(await screen.findByText('κ 0.32 (fair) · 71.5% agreement')).toBeTruthy()
    expect(screen.queryByText(/0% consistent/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /AI consistency check/ }))
    const group = await screen.findByRole('group', { name: 'Two-screener agreement' })
    expect(group.textContent).toMatch(/Cohen's κ 0\.32 \(fair\),\s+71\.5% agreement on 1,431 records/)
    expect(group.textContent).toMatch(/539 disagreements went to an adjudicator, which changed the first screener's decision on 501/)
    await waitFor(() => expect(sr.getScreeningAgreementSummary).toHaveBeenCalled())
    expect(screen.queryByText(/No comparable pairs yet/)).toBeNull()
  })

  it('lists only the databases that returned records in the source filter', async () => {
    ledger.getSettings.mockResolvedValue(settings('AiAssisted'))
    setup(detail())
    await screen.findByRole('button', { name: /Run AI screening/ })
    const options = Array.from(document.querySelectorAll('select option')).map(o => o.textContent)
    expect(options).toEqual(expect.arrayContaining(['All sources', 'OpenAlex', 'PubMed']))
    expect(options).not.toContain('Scopus')
    expect(options).not.toContain('Snowball')
  })
})

describe('the same panel at the full text stage', () => {
  it('offers the same views and keeps its own decisions', async () => {
    ledger.getQueue.mockResolvedValue(queue({ stage: 'FullText', items: [item({ title: 'A full text record', state: 'AwaitingFullTextAssessment' })] }, { stage: 'FullText', myIncluded: 2, myExcluded: 1 }))
    render(<LedgerScreeningPanel reviewId="r1" stage="FullText" />)
    expect(await screen.findByRole('heading', { name: 'A full text record' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Included (2)' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Include study/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Full text unavailable/ })).toBeTruthy()
  })
})
