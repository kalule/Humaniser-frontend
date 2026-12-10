// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { Review } from '../../lib/literatureReview'
import type { DiscoveryStatus } from '../../types/research'

const lr = {
  sources: vi.fn(), reasons: vi.fn(), coverage: vi.fn(), addSaved: vi.fn(), addMatrix: vi.fn(), removeSource: vi.fn(),
}
const research = {
  getDiscoveryStatus: vi.fn(), getDiscoveryConfig: vi.fn(), listDiscoveryQueries: vi.fn(), updateDiscoveryConfig: vi.fn(),
  startDiscovery: vi.fn(), stopDiscovery: vi.fn(), retryFailedSources: vi.fn(), getScreeningCandidates: vi.fn(),
  generateTopicScope: vi.fn(), generateDiscoveryDimensions: vi.fn(), generateDiscoveryQueries: vi.fn(),
}
const downloadBlob = vi.fn()
vi.mock('../../api/literatureReview', () => ({ literatureReviewApi: lr }))
vi.mock('../../api/literatureMatrix', () => ({ literatureMatrixApi: { list: vi.fn().mockResolvedValue([]) } }))
vi.mock('../../api/research', () => ({ researchApi: research }))
vi.mock('../webLibrary/SavedSourcePicker', () => ({ SavedSourcePicker: () => null }))
vi.mock('../../lib/utils', async importOriginal => ({ ...(await importOriginal<typeof import('../../lib/utils')>()), downloadBlob: (...a: unknown[]) => downloadBlob(...a) }))

const { SourcesStep } = await import('./SourcesStep')

const review = { id: 'r1', researchProjectId: 'p1', question: 'How do leadership styles relate to productivity?', yearFrom: 2015, yearTo: null, literatureMatrixId: null, sourceCount: 0 } as unknown as Review

const DBS = [['consensus', 'Consensus'], ['semanticscholar', 'Semantic Scholar'], ['openalex', 'OpenAlex'], ['arxiv', 'arXiv'], ['pubmed', 'PubMed']]
const config = {
  strategy: 'Balanced', candidateCap: 500, topicScope: {}, dimensions: [], queries: [],
  databases: DBS.map(([id, name]) => ({ id, name, recommended: true, enabled: true, available: true, description: `${name} note` })),
}
const base: DiscoveryStatus = {
  status: 'NotStarted', stageIndex: 1, statusMessage: '', liveActivityMessage: '', progressPct: 0, resultCount: 0, duplicateCount: 0, uniqueCount: 0,
  likelyRelevantCount: 0, coveragePct: 0, sourceCounts: {}, stopReason: null, failedSources: [], completedAt: null,
}
const prov = (id: string, name: string, state: string, count = 0, message = '') => ({ id, name, state, count, message })
const coverage = (providers: unknown[]) => ({ providers, discoveryStatus: '', found: 0, unique: 0, duplicates: 0 })

const runningStatus: DiscoveryStatus = { ...base, status: 'Running', progressPct: 60, resultCount: 72 }
const runningProviders = [
  prov('consensus', 'Consensus', 'ProviderUnavailable'), prov('semanticscholar', 'Semantic Scholar', 'Results', 24), prov('openalex', 'OpenAlex', 'Results', 24),
  prov('arxiv', 'arXiv', 'Results', 24), prov('pubmed', 'PubMed', 'Searching'),
]
const finishedStatus = (run = true): DiscoveryStatus => ({
  ...base, status: 'Completed', progressPct: 100, resultCount: 444, duplicateCount: 47, uniqueCount: 397, stopReason: 'Completed all queries and databases', completedAt: '2026-11-29T08:00:00Z',
  run: run ? { startedAt: '2026-11-29T07:58:00Z', queryCount: 9, candidateCap: 500, databases: {
    semanticscholar: { limit: 16, calls: 9, callsAtLimit: 9 }, openalex: { limit: 16, calls: 9, callsAtLimit: 9 }, pubmed: { limit: 16, calls: 9, callsAtLimit: 9 }, arxiv: { limit: 16, calls: 9, callsAtLimit: 0 },
  } } : undefined,
})
const finishedProviders = [
  prov('consensus', 'Consensus', 'ProviderUnavailable'), prov('semanticscholar', 'Semantic Scholar', 'Results', 148), prov('openalex', 'OpenAlex', 'Results', 148),
  prov('arxiv', 'arXiv', 'NoSearchResults', 0, 'arXiv answered with no matching papers.'), prov('pubmed', 'PubMed', 'Results', 148),
]

let current: DiscoveryStatus
let providers: unknown[]

beforeEach(() => {
  current = base; providers = DBS.map(([id, name]) => prov(id, name, 'NotSearched', 0, 'Not searched yet'))
  lr.sources.mockResolvedValue([]); lr.reasons.mockResolvedValue([])
  lr.coverage.mockImplementation(async () => coverage(providers))
  research.getDiscoveryStatus.mockImplementation(async () => current)
  research.getDiscoveryConfig.mockResolvedValue(config)
  research.listDiscoveryQueries.mockResolvedValue([{ id: 'q1', title: 'Core', queryText: '("leadership") AND (productivity)', targets: [], enabled: true, sortOrder: 0 }])
  research.updateDiscoveryConfig.mockResolvedValue(config)
  research.startDiscovery.mockResolvedValue(undefined)
  research.retryFailedSources.mockResolvedValue(undefined)
  research.getScreeningCandidates.mockResolvedValue({ items: [{ id: 'c1', title: 'Leadership and output', publicationYear: '2021', source: 'openalex' }], totalCount: 1, page: 1, pageSize: 10 })
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

const onNext = vi.fn(); const onBack = vi.fn(); const onEditScope = vi.fn(); const onSearchStatus = vi.fn()
const renderStep = () => render(<SourcesStep review={review} onChanged={() => {}} onNext={onNext} onBack={onBack} onEditScope={onEditScope} onSearchStatus={onSearchStatus} />)
/** The purple primary buttons on screen: the design allows exactly one per canvas. */
const primaries = () => screen.queryAllByRole('button').filter(b => b.className.includes('bg-purple-accent'))

describe('Sources step: idle', () => {
  it('shows the settings the search will use, one primary button and no dead content', async () => {
    renderStep()
    expect(await screen.findByRole('heading', { name: 'Search settings' })).toBeTruthy()
    expect(screen.getByText('How do leadership styles relate to productivity?')).toBeTruthy()
    expect(screen.getByText('2015 to now')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Edit question and dates/ }))
    expect(onEditScope).toHaveBeenCalled()
    expect(await screen.findAllByRole('checkbox')).toHaveLength(5)
    expect(screen.queryByText(/Not searched yet/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Continue to screening' })).toBeNull()
    expect(primaries().map(b => b.textContent)).toEqual(['Search databases'])
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy()
  })

  it('keeps at least one database selected and searches only the ones left on', async () => {
    renderStep()
    const boxes = await screen.findAllByRole('checkbox')
    // Turn off Consensus and arXiv; the others stay.
    fireEvent.click(screen.getByRole('checkbox', { name: /Consensus/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /arXiv/ }))
    expect((screen.getByRole('checkbox', { name: /Consensus/ }) as HTMLInputElement).checked).toBe(false)
    // Remove down to one: the last checkbox cannot be unchecked.
    fireEvent.click(screen.getByRole('checkbox', { name: /Semantic Scholar/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /OpenAlex/ }))
    const last = screen.getByRole('checkbox', { name: /PubMed/ }) as HTMLInputElement
    fireEvent.click(last)
    expect(last.checked).toBe(true)
    expect(screen.getByText('Keep at least one database selected.')).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: /OpenAlex/ }))
    expect(boxes).toHaveLength(5)

    fireEvent.click(screen.getByRole('button', { name: 'Search databases' }))
    await waitFor(() => expect(research.startDiscovery).toHaveBeenCalledWith('p1'))
    expect(research.updateDiscoveryConfig).toHaveBeenCalledTimes(1)
    const sent = research.updateDiscoveryConfig.mock.calls[0][1] as { selectedDatabases: string[] }
    expect([...sent.selectedDatabases].sort()).toEqual(['openalex', 'pubmed'])
  })

  // F1 (review 398a5e8f): the selection is saved on every start, so an untouched default can never fall back to a database the
  // student did not see ticked (Consensus was searched though unticked).
  it('saves the selection the student sees on every start, even when unchanged, before the search starts', async () => {
    renderStep()
    const boxes = await screen.findAllByRole('checkbox')
    const ticked = boxes.filter(b => (b as HTMLInputElement).checked).length
    fireEvent.click(screen.getByRole('button', { name: 'Search databases' }))
    await waitFor(() => expect(research.startDiscovery).toHaveBeenCalled())
    expect(research.updateDiscoveryConfig).toHaveBeenCalledTimes(1)
    const sent = research.updateDiscoveryConfig.mock.calls[0][1] as { selectedDatabases: string[] }
    expect(sent.selectedDatabases).toHaveLength(ticked)
    expect(research.updateDiscoveryConfig.mock.invocationCallOrder[0]).toBeLessThan(research.startDiscovery.mock.invocationCallOrder[0])
  })

  // F2/F4 (review 398a5e8f): the tab says how long a search takes and how many records it collects; the cap is changed under Advanced.
  it('states the time estimate and the cap, and sends a cap changed under Advanced with the search', async () => {
    renderStep()
    expect(await screen.findByText(/Usually 1–2 minutes/)).toBeTruthy()
    expect(screen.getByText(/500 unique records in total/)).toBeTruthy()
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Most unique records to collect' }), { target: { value: '1000' } })
    expect(screen.getByText(/1,000 unique records in total/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Search databases' }))
    await waitFor(() => expect(research.startDiscovery).toHaveBeenCalled())
    expect((research.updateDiscoveryConfig.mock.calls[0][1] as { candidateCap: number }).candidateCap).toBe(1000)
  })
})

describe('Sources step: searching', () => {
  beforeEach(() => { current = runningStatus; providers = runningProviders })

  it('counts a failed database as finished and never shows 0 beside records found', async () => {
    renderStep()
    expect(await screen.findByText('4 of 5 databases finished · 1 failed · 72 records found')).toBeTruthy()
    expect(screen.getByText('72 records found. They are added to the review after duplicates are removed.')).toBeTruthy()
    expect(screen.queryByText(/In this review \(0\)/)).toBeNull()
    expect(screen.queryByText(/0 papers/)).toBeNull()
    expect(screen.getByText('Your methods section will report this database as incomplete.')).toBeTruthy()
    expect((screen.getByRole('button', { name: /Retry Consensus/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('offers one control, "Stop and continue to screening", and renders no disabled Continue', async () => {
    renderStep()
    await screen.findByText(/databases finished/)
    expect(screen.queryByRole('button', { name: 'Continue to screening' })).toBeNull()
    expect(primaries().map(b => b.textContent)).toEqual(['Stop and continue to screening'])
    expect(screen.queryByText(/Stop and use what's found/)).toBeNull()
  })

  it('stops the run, keeps what was found and routes to screening once it has ended', async () => {
    research.stopDiscovery.mockImplementation(async () => { current = { ...finishedStatus(), stopReason: 'Stopped by user' }; providers = finishedProviders })
    renderStep()
    fireEvent.click(await screen.findByRole('button', { name: 'Stop and continue to screening' }))
    await waitFor(() => expect(onNext).toHaveBeenCalled())
    expect(research.stopDiscovery).toHaveBeenCalledWith('p1')
  })
})

describe('Sources step: finished', () => {
  beforeEach(() => { current = finishedStatus(); providers = finishedProviders })

  it('summarises records, duplicates and papers to screen, and the side panel agrees', async () => {
    renderStep()
    const results = await screen.findByRole('list', { name: 'Search results' })
    expect(within(results).getByText('444')).toBeTruthy()
    expect(within(results).getByText('47')).toBeTruthy()
    expect(within(results).getByText('397')).toBeTruthy()
    expect(screen.getByText('397 candidate papers ready to screen')).toBeTruthy()
    expect(screen.getByText(/Added to the review:/).textContent).toContain('0')
    expect(screen.queryByText(/Nothing added yet/)).toBeNull()
    expect(screen.queryByText(/In this review \(0\)/)).toBeNull()
    expect(screen.getByText(/9 queries/)).toBeTruthy()
  })

  it('shows the cap only where it was reached and says no exhaustive search was done there', async () => {
    renderStep()
    const table = await screen.findByRole('table')
    const row = (name: string) => within(table).getByRole('rowheader', { name }).closest('tr') as HTMLElement
    expect(within(row('OpenAlex')).getByText('Yes: up to 16 per query, reached on 9 of 9')).toBeTruthy()
    expect(within(row('arXiv')).getByText('No')).toBeTruthy()
    expect(within(row('arXiv')).getByText('No matching papers for this topic.')).toBeTruthy()
    expect(within(row('Consensus')).getByText('No response')).toBeTruthy()
    expect(screen.getByText(/An exhaustive search was not performed there/)).toBeTruthy()
    expect(screen.getByText(/Consensus did not respond, so your methods section will report it as incomplete/)).toBeTruthy()
  })

  it('shows nothing extra about a cap when no database reached it', async () => {
    current = { ...finishedStatus(), run: { startedAt: '2026-11-29T07:58:00Z', queryCount: 9, candidateCap: 500, databases: { openalex: { limit: 16, calls: 9, callsAtLimit: 0 } } } }
    renderStep()
    await screen.findByRole('table')
    expect(screen.queryByText(/exhaustive/)).toBeNull()
    expect(screen.queryByText(/Yes: up to/)).toBeNull()
  })

  it('has one primary button, "Continue to screening", with the expectation beside it', async () => {
    renderStep()
    await screen.findByRole('table')
    expect(primaries().map(b => b.textContent)).toEqual(['Continue to screening'])
    expect(screen.getByText(/397 papers to screen\. They are ranked by how closely they match your question/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Continue to screening' }))
    expect(onNext).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(onBack).toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Search again' })).toBeNull()
  })

  it('retries only the failed databases, and offers that only when one failed', async () => {
    renderStep()
    fireEvent.click(await screen.findByRole('button', { name: 'Retry failed databases' }))
    await waitFor(() => expect(research.retryFailedSources).toHaveBeenCalledWith('p1'))
    expect(research.startDiscovery).not.toHaveBeenCalled()
    cleanup()
    providers = finishedProviders.map(p => p.state === 'ProviderUnavailable' ? { ...p, state: 'Results', count: 3 } : p)
    renderStep()
    await screen.findByRole('table')
    expect(screen.queryByRole('button', { name: 'Retry failed databases' })).toBeNull()
  })

  it('asks before a new search replaces the papers, and cancelling keeps them', async () => {
    renderStep()
    fireEvent.click(await screen.findByRole('button', { name: 'Run a new search' }))
    expect(screen.getByText('This replaces the 397 papers. Continue?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Keep these papers' }))
    expect(research.startDiscovery).not.toHaveBeenCalled()
    expect(screen.queryByText('This replaces the 397 papers. Continue?')).toBeNull()
    expect(screen.getByRole('list', { name: 'Search results' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Run a new search' }))
    fireEvent.click(screen.getByRole('button', { name: 'Replace and search again' }))
    await waitFor(() => expect(research.startDiscovery).toHaveBeenCalledWith('p1'))
  })

  it('downloads the search log named by its run date', async () => {
    renderStep()
    fireEvent.click(await screen.findByRole('button', { name: /Download search log/ }))
    expect(downloadBlob).toHaveBeenCalledTimes(1)
    expect(downloadBlob.mock.calls[0][1]).toBe('search-log-2026-11-29.md')
  })

  it('previews the top results read-only, only when asked', async () => {
    renderStep()
    await screen.findByRole('table')
    expect(research.getScreeningCandidates).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Preview top results'))
    expect(await screen.findByText('Leadership and output')).toBeTruthy()
    expect(research.getScreeningCandidates).toHaveBeenCalledWith('p1', { page: 1, pageSize: 10 })
  })
})
