// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import toast, { Toaster } from 'react-hot-toast'
import type { EligibilityCriterion, SystematicReviewDetail } from '../../../types/systematicReview'
import { makeCriterion, makeDetail } from '../testFixtures'

const api = vi.hoisted(() => ({
  addCriterion: vi.fn(),
  updateCriterion: vi.fn(),
  deleteCriterion: vi.fn(),
  updateProtocol: vi.fn(),
  lockProtocol: vi.fn(),
  suggestCriteria: vi.fn(),
  getProtocolAmendments: vi.fn(),
  getSourceAvailability: vi.fn(),
}))
vi.mock('../../../api/systematicReview', () => ({ systematicReviewApi: api }))

import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import { EligibilityStep } from './EligibilityStep'

function Harness() {
  const d = useSystematicReviewStore(s => s.details.r1)
  return <><EligibilityStep detail={d} /><Toaster /></>
}

let nextId = 100
function setup(detail: SystematicReviewDetail) {
  useSystematicReviewStore.setState({ details: { r1: detail } })
  return render(<Harness />)
}

beforeEach(() => {
  vi.clearAllMocks()
  // react-hot-toast's Toaster reads prefers-reduced-motion; jsdom has no matchMedia.
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia
  api.getProtocolAmendments.mockResolvedValue([])
  api.getSourceAvailability.mockResolvedValue([
    { name: 'Scopus', available: false, reason: 'Needs an institutional Scopus API key.' },
  ])
  api.addCriterion.mockImplementation(async (_id: string, p: Partial<EligibilityCriterion>) => makeCriterion({ ...p, id: `n${nextId++}` } as Partial<EligibilityCriterion>))
  api.updateCriterion.mockImplementation(async (_id: string, cid: string, p: Partial<EligibilityCriterion>) => {
    const cur = useSystematicReviewStore.getState().details.r1.criteria.find(c => c.id === cid)!
    return { ...cur, ...p }
  })
  api.deleteCriterion.mockResolvedValue(undefined)
  api.updateProtocol.mockImplementation(async (_id: string, p: object) => ({ ...useSystematicReviewStore.getState().details.r1.protocol, ...p }))
  api.lockProtocol.mockImplementation(async () => ({ ...useSystematicReviewStore.getState().details.r1.protocol, lockedAt: '2026-11-29T10:00:00Z' }))
})
afterEach(() => { cleanup(); toast.remove() })

const suggestions = [
  { type: 'Population', name: 'Population', description: 'Students in Africa', include: 'Undergraduates', exclude: 'Pupils' },
  { type: 'Intervention', name: 'Intervention', description: 'LMS or mobile learning', include: 'LMS', exclude: 'None' },
  { type: 'Outcome', name: 'Outcome', description: 'Engagement or achievement', include: 'Grades', exclude: 'Attitudes only' },
]

describe('first-run generator', () => {
  it('appears only with no criteria, uses the question without a second input, and adds the suggestions', async () => {
    api.suggestCriteria.mockResolvedValue(suggestions)
    setup(makeDetail())
    const box = screen.getByLabelText('Research question') as HTMLTextAreaElement
    expect(box.value).toContain('Among higher-education students in Africa')
    expect(screen.queryByRole('button', { name: /Regenerate criteria/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Suggest criteria from your research question' }))
    await waitFor(() => expect(api.addCriterion).toHaveBeenCalledTimes(3))
    expect(api.suggestCriteria).toHaveBeenCalledWith('r1', expect.stringContaining('Among higher-education'))
    await waitFor(() => expect(screen.queryByLabelText('Research question')).toBeNull())
    expect(screen.getByRole('button', { name: /Regenerate criteria/ })).toBeTruthy()
  })
})

describe('regenerate', () => {
  it('says which criteria would be replaced, keeps edits when chosen, and can be undone', async () => {
    const pop = makeCriterion({ type: 'Population', description: 'My own wording' })
    const out = makeCriterion({ type: 'Outcome', name: 'Outcome', description: 'My outcome' })
    api.suggestCriteria.mockResolvedValue(suggestions)
    setup(makeDetail({ criteria: [pop, out] }))
    expect(screen.queryByLabelText('Research question')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /Regenerate criteria/ }))
    const dialog = await screen.findByRole('dialog')
    await within(dialog).findByText(/rewrites these 2 criteria, including anything you edited/)
    expect(within(dialog).getByText('Population')).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: /Keep my edits and add missing/ }))
    await waitFor(() => expect(api.addCriterion).toHaveBeenCalledTimes(1))
    expect(api.addCriterion.mock.calls[0][1]).toMatchObject({ type: 'Intervention' })
    expect(api.updateCriterion).not.toHaveBeenCalled()

    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(api.deleteCriterion).toHaveBeenCalledWith('r1', expect.stringMatching(/^n/), null))
  })

  it('Replace all rewrites the existing criteria instead of adding duplicates', async () => {
    const pop = makeCriterion({ type: 'Population', description: 'My own wording' })
    api.suggestCriteria.mockResolvedValue(suggestions.slice(0, 1))
    setup(makeDetail({ criteria: [pop] }))
    fireEvent.click(screen.getByRole('button', { name: /Regenerate criteria/ }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(await within(dialog).findByRole('button', { name: /Replace all/ }))
    await waitFor(() => expect(api.updateCriterion).toHaveBeenCalledWith('r1', pop.id, expect.objectContaining({ description: 'Students in Africa' })))
    expect(api.addCriterion).not.toHaveBeenCalled()
  })
})

describe('criterion cards', () => {
  it('collapse to a summary with a text badge, and hide the name field for standard types', () => {
    setup(makeDetail({ criteria: [makeCriterion({ type: 'Population' }), makeCriterion({ type: 'Custom', name: 'Language', description: 'English only', searchStringUse: 'ScreeningOnly' })] }))
    const pop = screen.getByRole('article', { name: 'Population' })
    expect(within(pop).getByText('Search')).toBeTruthy()
    expect(within(pop).getByText('Higher-education students in Africa')).toBeTruthy()
    expect(within(pop).queryByLabelText('Description')).toBeNull()
    fireEvent.click(within(pop).getByRole('button', { name: /Population/, expanded: false }))
    expect(within(pop).getByLabelText('Description')).toBeTruthy()
    expect(within(pop).queryByLabelText('Name')).toBeNull()
    expect(within(pop).getByText(/Screening ignores a criterion with no description/)).toBeTruthy()

    const lang = screen.getByRole('article', { name: 'Language' })
    expect(within(lang).getByText('Screening only')).toBeTruthy()
    fireEvent.click(within(lang).getByRole('button', { name: /Language/, expanded: false }))
    expect((within(lang).getByLabelText('Name') as HTMLInputElement).value).toBe('Language')
  })

  it('adds and removes Include/Exclude chips', async () => {
    const pop = makeCriterion({ type: 'Population' })
    setup(makeDetail({ criteria: [pop] }))
    const card = screen.getByRole('article', { name: 'Population' })
    fireEvent.click(within(card).getByRole('button', { name: /Population/, expanded: false }))
    const include = within(card).getByLabelText('Include')
    fireEvent.change(include, { target: { value: 'Postgraduates' } })
    fireEvent.keyDown(include, { key: 'Enter' })
    await waitFor(() => expect(api.updateCriterion).toHaveBeenCalledWith('r1', pop.id, expect.objectContaining({ include: 'Undergraduate students\nPostgraduates' })))
    fireEvent.click(within(card).getByRole('button', { name: 'Remove "School pupils" from Exclude' }))
    await waitFor(() => expect(api.updateCriterion).toHaveBeenLastCalledWith('r1', pop.id, expect.objectContaining({ exclude: null })))
  })

  it('offers only the criterion types that are missing', () => {
    setup(makeDetail({ criteria: [makeCriterion({ type: 'Population' }), makeCriterion({ type: 'Outcome', name: 'Outcome' })] }))
    fireEvent.click(screen.getByRole('button', { name: /Add criterion/ }))
    const core = screen.getByRole('group', { name: 'Core criteria' })
    expect(within(core).queryByRole('button', { name: 'Population' })).toBeNull()
    expect(within(core).getAllByRole('button').map(b => b.textContent)).toEqual(['Intervention', 'Comparator', 'Study Design'])
    expect(within(screen.getByRole('group', { name: 'Other common criteria' })).getByRole('button', { name: 'Language' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Custom…' })).toBeTruthy()
  })

  it('confirms a delete, naming the criterion and the decisions that depend on it', async () => {
    const pop = makeCriterion({ type: 'Population', decidedCount: 3 })
    setup(makeDetail({ criteria: [pop] }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete Population criterion' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/3 screening decisions were made against this criterion/)).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete Population' }))
    await waitFor(() => expect(api.deleteCriterion).toHaveBeenCalledWith('r1', pop.id, null))
  })
})

describe('sources and filters', () => {
  it('shows the selected state in text, recommends sources and disables unavailable ones with a reason', async () => {
    setup(makeDetail({ criteria: [makeCriterion()] }))
    const openAlex = screen.getByRole('button', { name: /^OpenAlex/ })
    expect(openAlex.getAttribute('aria-pressed')).toBe('true')
    expect(within(openAlex).getByText('Selected')).toBeTruthy()
    expect(within(openAlex).getByText('Recommended')).toBeTruthy()
    expect(within(screen.getByRole('button', { name: /^ClinicalTrials\.gov/ })).queryByText('Recommended')).toBeNull()
    await waitFor(() => expect((screen.getByRole('button', { name: /^Scopus/ }) as HTMLButtonElement).disabled).toBe(true))
    expect(screen.getByText('Needs an institutional Scopus API key.')).toBeTruthy()
  })

  it('warns when no source is chosen', () => {
    setup(makeDetail({ protocol: { ...makeDetail().protocol, databasesSearched: [] } }))
    expect(screen.getByText(/Choose at least one database/)).toBeTruthy()
  })

  it('validates years, hides Min citations, and explains Abstract required', async () => {
    setup(makeDetail({ criteria: [makeCriterion()], protocol: { ...makeDetail().protocol, abstractRequired: true } }))
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2020' } })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2010' } })
    expect(screen.getByRole('alert').textContent).toBe('The From year must be the same as or before the To year.')
    fireEvent.blur(screen.getByLabelText('To'))
    expect(api.updateProtocol).not.toHaveBeenCalled()

    expect(screen.queryByLabelText('Minimum citations')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Advanced, not recommended' }))
    expect((screen.getByLabelText('Minimum citations') as HTMLInputElement).value).toBe('0')
    expect(screen.getByText(/May exclude recent eligible studies/)).toBeTruthy()
    expect(screen.getByText(/reported in PRISMA as excluded by automation/, { selector: 'span' })).toBeTruthy()

    // Reviewer finding A1: a year limit needs a reason (printed in Methods); nothing is saved until one is given.
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2024' } })
    fireEvent.blur(screen.getByLabelText('To'))
    expect(screen.getByRole('alert').textContent).toMatch(/Say why the search is limited to these years/)
    expect(api.updateProtocol).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText(/Why these years/), { target: { value: 'Mobile money began with M-Pesa in 2007.' } })
    fireEvent.blur(screen.getByLabelText(/Why these years/))
    await waitFor(() => expect(api.updateProtocol).toHaveBeenCalledWith('r1', expect.objectContaining({
      dateRangeStart: '2020-01-01', dateRangeEnd: '2024-12-31', dateRangeRationale: 'Mobile money began with M-Pesa in 2007.',
    })))
  })

  it('saves known studies one per line, with a DOI when given', async () => {
    setup(makeDetail({ criteria: [makeCriterion()] }))
    const box = screen.getByLabelText('Known studies the search should find')
    fireEvent.change(box, { target: { value: 'Payment Technology Adoption and Finance | 10.2139/ssrn.3267254\nA study without a DOI' } })
    fireEvent.blur(box)
    await waitFor(() => expect(api.updateProtocol).toHaveBeenCalledWith('r1', expect.objectContaining({
      knownStudies: [{ title: 'Payment Technology Adoption and Finance', doi: '10.2139/ssrn.3267254' }, { title: 'A study without a DOI', doi: null }],
    })))
  })
})

describe('protocol lock and amendments', () => {
  it('locks on request', async () => {
    setup(makeDetail({ criteria: [makeCriterion()] }))
    fireEvent.click(screen.getByRole('button', { name: 'Lock protocol' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Lock protocol' }))
    await waitFor(() => expect(api.lockProtocol).toHaveBeenCalledWith('r1'))
    expect(await screen.findByText(/Protocol locked on/)).toBeTruthy()
  })

  it('is read-only once locked; an amendment needs a reason, warns about screened records, and sends the reason', async () => {
    const pop = makeCriterion({ type: 'Population' })
    api.getProtocolAmendments.mockResolvedValue([
      { id: 'a1', field: 'Criterion.Population.Include', oldValue: 'A', newValue: 'B', changedAt: '2026-11-20T00:00:00Z', reason: 'Pilot screening' },
    ])
    setup(makeDetail({
      criteria: [pop],
      protocol: { ...makeDetail().protocol, lockedAt: '2026-11-10T00:00:00Z' },
      screeningSummary: { total: 20, pending: 6, included: 5, excluded: 9, needsManualReview: 0, manual: 0 },
    }))
    expect(screen.queryByRole('button', { name: 'Delete Population criterion' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Add criterion/ })).toBeNull()

    fireEvent.click(await screen.findByRole('button', { name: /Amendment log \(1\)/ }))
    expect(screen.getByText('Pilot screening')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Amend protocol' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/14 screened records may need re-checking/)).toBeTruthy()
    expect((within(dialog).getByRole('button', { name: 'Start amending' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(within(dialog).getByLabelText('Reason for the amendment'), { target: { value: 'Clarify population' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Start amending' }))

    fireEvent.click(await screen.findByRole('button', { name: 'Delete Population criterion' }))
    await act(async () => { fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete Population' })) })
    await waitFor(() => expect(api.deleteCriterion).toHaveBeenCalledWith('r1', pop.id, 'Clarify population'))
  })
})
