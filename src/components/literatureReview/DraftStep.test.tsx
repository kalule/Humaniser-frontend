// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { Review, Section } from '../../lib/literatureReview'

const sec = (code: string, over: Partial<Section> = {}): Section => ({
  code, title: `Section ${code}`, kind: 'Theme', sortOrder: 0, status: 'Drafted', failureReason: null,
  text: 'Leadership matters {{cite:s1}}.', wordCount: 150, targetWords: 150, citedSourceIds: ['s1'], unknownCitations: [], draftedAt: null, editedAt: null, ...over,
})
const outlineOf = (sections: Section[], over: Record<string, Partial<{ title: string }>> = {}) => ({
  sections: sections.map(s => ({ code: s.code, title: s.title, kind: s.kind, purpose: null, themeIds: ['t1'], targetWords: s.targetWords, ...over[s.code] })), totalWords: 0,
})
let sections: Section[] = []
let outline: ReturnType<typeof outlineOf>
const api = {
  outline: vi.fn(async () => outline), sections: vi.fn(async () => sections),
  sources: vi.fn(async () => [{ id: 's1', title: 'leadership in south africa', authors: 'Thusi, P.', year: 2023, journal: 'J Pub Adm', doi: '10.1/abc', evidenceLevel: 'FullText', origin: 'Search' }]),
  themes: vi.fn(async () => [{ id: 't1', points: [{ verified: true, evidence: [{ source: 's1', field: 'findings', quote: 'Leaders who listen raise output.' }] }] }]),
  latestRun: vi.fn(async () => null), draftAll: vi.fn(async () => ({ status: 'Queued' })), draftSection: vi.fn(async () => ({ id: 'run', status: 'Queued', done: 0, total: 1 })),
  editSection: vi.fn(), saveOutline: vi.fn(), overrideSourceGate: vi.fn(),
  sectionVersions: vi.fn(async () => []), restoreSectionVersion: vi.fn(), setSectionState: vi.fn(), searchStrategy: vi.fn(),
}
vi.mock('../../api/literatureReview', () => ({ literatureReviewApi: api }))
let plan = 'Pro'
let creditsLimit = 10_000
vi.mock('../../store/authStore', () => ({ useAuthStore: (sel: (s: unknown) => unknown) => sel({ user: { plan, creditsLimit } }) }))

const { DraftStep } = await import('./DraftStep')
const review = { id: 'r1', researchProjectId: 'p1' } as unknown as Review
const mount = async (props: { onNext?: () => void; onBack?: () => void; onAddEvidence?: () => void } = {}) => {
  const view = render(<DraftStep review={review} onChanged={() => {}} onNext={props.onNext ?? (() => {})} onBack={props.onBack ?? (() => {})} onAddEvidence={props.onAddEvidence} />)
  await screen.findByTestId('step-footer')
  await screen.findAllByRole('article')
  return view
}
const fourteen = () => [
  ...Array.from({ length: 12 }, (_, i) => sec(`t${i}`)),
  sec('m', { kind: 'Methods', title: 'Search and selection', wordCount: 469, targetWords: 100 }),
  sec('e', { kind: 'Evidence', title: 'Characteristics and quality of the sources' }),
]

beforeEach(() => { localStorage.clear(); plan = 'Pro'; creditsLimit = 10_000; sections = fourteen(); outline = outlineOf(sections) })
afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('Draft step summary and footer', () => {
  it('states charged and uncharged sections exactly, and totals the words', async () => {
    await mount()
    expect(screen.getByTestId('credit-summary').textContent).toContain('12 sections written from your evidence (48 credits).')
    expect(screen.getByTestId('credit-summary').textContent).toContain('not charged: Search and selection; Characteristics and quality of the sources.')
    expect(screen.getByTestId('word-total').textContent).toMatch(/^Total [\d\s,\u00a0\u202f]+ words · outline target ~/)
  })
  it('charges credits on Professional, which has a 35,000 credit limit', async () => {
    plan = 'Unlimited'; creditsLimit = 35_000
    await mount()
    expect(screen.getByTestId('credit-summary').textContent).toContain('(48 credits)')
  })
  it('shows "Included in your plan" only when credits are truly uncapped', async () => {
    creditsLimit = 2_147_483_647
    await mount()
    expect(screen.getByTestId('credit-summary').textContent).not.toMatch(/\d+ credits/)
    expect(screen.getByTestId('credit-summary').textContent).toContain('included in your plan')
  })
  it('has exactly one "Continue to review", in the sticky footer', async () => {
    const onNext = vi.fn()
    await mount({ onNext })
    const buttons = screen.getAllByRole('button', { name: 'Continue to review' })
    expect(buttons).toHaveLength(1)
    expect(within(screen.getByTestId('step-footer')).getByRole('button', { name: 'Continue to review' })).toBe(buttons[0])
    fireEvent.click(buttons[0]); expect(onNext).toHaveBeenCalledOnce()
  })
  it('counts reviewed sections in the footer, and marking one updates it', async () => {
    await mount()
    expect(screen.getByTestId('step-footer').textContent).toContain('0 of 14 sections reviewed')
    fireEvent.click(within(screen.getByRole('group', { name: 'Actions for Section t0' })).getByRole('button', { name: /Mark as reviewed/ }))
    expect(screen.getByTestId('step-footer').textContent).toContain('1 of 14 sections reviewed')
  })
  it('puts "Draft N sections" in the footer when nothing is written', async () => {
    sections = [sec('a', { status: 'NotDrafted', text: '', wordCount: 0, citedSourceIds: [] })]; outline = outlineOf(sections)
    render(<DraftStep review={review} onChanged={() => {}} onNext={() => {}} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Draft 1 section' }))
    await waitFor(() => expect(api.draftAll).toHaveBeenCalled())
  })
})

describe('Draft step cards', () => {
  it('flags an over-length section and "Accept length" silences it, keeping it after a remount', async () => {
    sections = [sec('a', { wordCount: 469, targetWords: 100 })]; outline = outlineOf(sections)
    const { unmount } = await mount()
    expect(screen.getByText(/over target/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Accept length' }))
    expect(screen.queryByText(/over target/)).toBeNull()
    unmount(); await mount()
    expect(screen.queryByText(/over target/)).toBeNull()
  })
  it('does not flag the generated methods section for length', async () => {
    await mount()
    const card = screen.getByRole('article', { name: 'Search and selection' })
    expect(within(card).queryByText(/over target/)).toBeNull()
  })
  it('regenerate states the cost and the overwrite, and does nothing on cancel', async () => {
    sections = [sec('a')]; outline = outlineOf(sections)
    await mount()
    fireEvent.click(screen.getByRole('button', { name: /Regenerate/ }))
    const confirm = within(await screen.findByRole('dialog'))
    expect(confirm.getByText(/costs 4 credits/)).toBeTruthy()
    expect(confirm.getByText(/will be replaced/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(api.draftSection).not.toHaveBeenCalled()
  })
  it('regenerate confirms then starts the run', async () => {
    sections = [sec('a')]; outline = outlineOf(sections)
    await mount()
    fireEvent.click(screen.getByRole('button', { name: /Regenerate/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Regenerate' }))
    await waitFor(() => expect(api.draftSection).toHaveBeenCalledWith('r1', 'a'))
  })
  it('opens a citation popover with the checked quote and an Open source link, closing with Escape', async () => {
    sections = [sec('a')]; outline = outlineOf(sections)
    await mount()
    fireEvent.click(screen.getByRole('button', { name: 'Thusi, 2023' }))
    const dialog = screen.getByRole('dialog', { name: 'Source for Thusi, 2023' })
    expect(dialog.textContent).toContain('Leaders who listen raise output.')
    expect(dialog.textContent).toContain('Leadership in South Africa')
    expect(within(dialog).getByRole('link', { name: 'Open source' }).getAttribute('href')).toBe('https://doi.org/10.1/abc')
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: /Source for/ })).toBeNull()
  })
  it('shows a no-evidence section as such, with a way back to Themes', async () => {
    const onAdd = vi.fn()
    sections = [sec('a'), sec('b', { status: 'Failed', text: '', wordCount: 0, failureReason: 'There is no verified evidence for this section yet.' })]; outline = outlineOf(sections)
    await mount({ onAddEvidence: onAdd })
    fireEvent.click(screen.getByRole('button', { name: 'Add evidence in Themes' }))
    expect(onAdd).toHaveBeenCalled()
    expect(screen.getAllByText('No evidence').length).toBeGreaterThan(0)
  })
})

describe('Staleness and navigator', () => {
  it('marks sections stale after the outline changes, with the banner count and cost, and asks before overwriting edits', async () => {
    sections = [sec('a'), sec('b', { status: 'Edited' })]; outline = outlineOf(sections)
    const { unmount } = await mount()
    unmount()
    outline = outlineOf(sections, { a: { title: 'Renamed in outline' }, b: { title: 'Also renamed' } })
    await mount()
    expect(await screen.findByText(/2 sections need regenerating/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Regenerate stale sections · 8 credits/ }))
    expect(await screen.findByText(/You edited "Section b"/)).toBeTruthy()
    expect(api.draftSection).not.toHaveBeenCalled()
  })
  it('jumps to a section from the navigator and lists a status per section', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    sections = [sec('a'), sec('b', { status: 'Edited' })]; outline = outlineOf(sections)
    await mount()
    const nav = screen.getByRole('navigation', { name: 'Sections' })
    expect(within(nav).getByRole('button', { name: /Section b \(Edited by you\)/ })).toBeTruthy()
    fireEvent.click(within(nav).getByRole('button', { name: /Section a/ }))
    expect(scroll).toHaveBeenCalled()
  })
})

// A server that keeps section history sends stale / reviewed / lengthAccepted / versionCount on every section.
const tracked = (code: string, over: Partial<Section> = {}) => sec(code, { stale: false, reviewed: false, lengthAccepted: false, versionCount: 0, ...over })

describe('Draft step with a server that keeps section history', () => {
  it('reads stale, reviewed and accepted length from the server, not the browser', async () => {
    sections = [tracked('a', { stale: true }), tracked('b', { reviewed: true }), tracked('c', { wordCount: 469, targetWords: 100, lengthAccepted: true })]; outline = outlineOf(sections)
    await mount()
    expect(await screen.findByText(/1 section needs regenerating/)).toBeTruthy()
    expect(screen.getByTestId('step-footer').textContent).toContain('1 of 3 sections reviewed · 1 stale')
    expect(screen.queryByText(/over target/)).toBeNull()    // accepted on the server
  })
  it('saves a review mark and an accepted length on the server', async () => {
    sections = [tracked('a', { wordCount: 469, targetWords: 100 })]; outline = outlineOf(sections)
    api.setSectionState.mockImplementation(async (_id: string, _code: string, state: object) => ({ ...sections[0], ...state }))
    await mount()
    fireEvent.click(screen.getByRole('button', { name: /Mark as reviewed/ }))
    await waitFor(() => expect(api.setSectionState).toHaveBeenCalledWith('r1', 'a', { reviewed: true }))
    fireEvent.click(screen.getByRole('button', { name: 'Accept length' }))
    await waitFor(() => expect(api.setSectionState).toHaveBeenCalledWith('r1', 'a', { lengthAccepted: true }))
    expect(localStorage.getItem('lr-draft:accepted:r1')).toBeNull()
  })
  it('says the replaced text is kept in the history when regenerating', async () => {
    sections = [tracked('a')]; outline = outlineOf(sections)
    await mount()
    fireEvent.click(screen.getByRole('button', { name: /Regenerate/ }))
    const confirm = within(await screen.findByRole('dialog'))
    expect(confirm.getByText(/kept in the section.s history \(the last five versions\)/)).toBeTruthy()
    expect(confirm.queryByText(/no version history/)).toBeNull()
  })
  it('lists earlier versions, compares one with the current text, and restores it', async () => {
    sections = [tracked('a', { versionCount: 2, text: 'Current wording {{cite:s1}}.' })]; outline = outlineOf(sections)
    api.sectionVersions.mockResolvedValue([
      { id: 'v2', reason: 'Regenerate', text: 'Newest earlier wording.', wordCount: 3, createdAt: '2026-11-29T10:00:00Z' },
      { id: 'v1', reason: 'Edit', text: 'The first draft wording.', wordCount: 4, createdAt: '2026-11-29T09:00:00Z' },
    ])
    api.restoreSectionVersion.mockResolvedValue({ ...sections[0], text: 'The first draft wording.', status: 'Edited' })
    await mount()
    fireEvent.click(screen.getByRole('button', { name: 'History (2)' }))
    const region = await screen.findByRole('region', { name: 'History of Section a' })
    expect(await within(region).findByText(/The draft, before your first edit/)).toBeTruthy()
    fireEvent.click(within(region).getAllByRole('button', { name: 'Compare' })[1])
    expect(within(region).getByText('The first draft wording.')).toBeTruthy()
    expect(within(region).getByText(/Current wording \(Thusi, 2023\)\./)).toBeTruthy()
    fireEvent.click(within(region).getAllByRole('button', { name: 'Restore' })[1])
    await waitFor(() => expect(api.restoreSectionVersion).toHaveBeenCalledWith('r1', 'a', 'v1'))
    await waitFor(() => expect(screen.queryByRole('region', { name: /History of/ })).toBeNull())
  })
  it('does not offer history from a server that does not keep it', async () => {
    sections = [sec('a')]; outline = outlineOf(sections)
    await mount()
    expect(screen.queryByRole('button', { name: /History/ })).toBeNull()
  })
  it('shows the Methods search strategy on request, from the stored run, and says so when no search ran', async () => {
    sections = [tracked('m', { kind: 'Methods', title: 'Search and selection', text: 'Two search strings were used; they are given in full in the Search strategy appendix.' })]; outline = outlineOf(sections)
    api.searchStrategy.mockResolvedValue({ text: 'Searched on 29 November 2026 in OpenAlex (148 records).\n\nSearch strings, used for each database:\n1. (a AND b)', queries: ['(a AND b)'] })
    await mount()
    const summary = screen.getByText(/Search strategy \(appendix to the exported review\)/)
    const details = summary.closest('details') as HTMLDetailsElement
    details.open = true; fireEvent(details, new Event('toggle'))
    expect(await screen.findByText(/1\. \(a AND b\)/)).toBeTruthy()
    expect(api.searchStrategy).toHaveBeenCalledWith('r1')
  })
  it('does not show the appendix for a methods section written with the strings inline', async () => {
    sections = [tracked('m', { kind: 'Methods', title: 'Search and selection', text: 'Two search strings were used: “a AND b”.' })]; outline = outlineOf(sections)
    await mount()
    expect(screen.queryByText(/Search strategy \(appendix/)).toBeNull()
  })
})
