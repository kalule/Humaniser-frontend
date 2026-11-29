// @vitest-environment jsdom
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Review, ReviewOptions } from '../../lib/literatureReview'
import type { ScopeSaveState } from './ScopeStep'

const api = { update: vi.fn(), suggestScope: vi.fn() }
vi.mock('../../api/literatureReview', () => ({ literatureReviewApi: api }))

const { ScopeStep } = await import('./ScopeStep')

const QUESTION = 'How do different leadership styles relate to employee productivity in the South African public sector?'
const options: ReviewOptions = {
  reviewTypes: ['Thematic', 'Scoping', 'Integrative', 'ThesisChapter'], academicLevels: ['Undergraduate', 'Masters', 'Doctoral'],
  citationStyles: ['apa7', 'harvard'], minTargetWords: 500, maxTargetWords: 12000,
}
const base: Review = {
  id: 'r1', title: QUESTION, question: QUESTION, reviewType: 'Thematic', status: 'Scoping', currentStep: 0, sourceCount: 0, progressPercent: 0,
  createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z', academicLevel: 'Masters', discipline: null, citationStyle: 'apa7',
  targetWords: 3000, yearFrom: null, yearTo: null, criteria: { include: [], exclude: [] }, researchProjectId: 'p', literatureMatrixId: null, revision: 1,
}

const onNext = vi.fn()
const onBack = vi.fn()
const states: ScopeSaveState[] = []

/** Mimics the page: the saved review comes back in as the prop. */
function Host({ initial }: { initial: Review }) {
  const [review, setReview] = useState(initial)
  return (
    <MemoryRouter>
      <ScopeStep review={review} options={options} onSaved={setReview} onNext={onNext} onBack={onBack} onSaveState={s => { if (s) states.push(s) }} />
    </MemoryRouter>
  )
}
const renderScope = (over: Partial<Review> = {}) => render(<Host initial={{ ...base, ...over }} />)

const flush = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const typeQuestion = (text: string) => fireEvent.change(screen.getByLabelText('Research question or topic'), { target: { value: text } })
const openAdvanced = () => fireEvent.click(screen.getByRole('button', { name: /Advanced options/ }))

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  localStorage.clear()
  sessionStorage.clear()
  states.length = 0
  api.update.mockImplementation(async (_id: string, input: Partial<Review>) => ({ ...base, ...input, revision: 2 }))
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks() })

describe('Scope step layout', () => {
  it('shows few fields by default, no Title field, no side column, and only one primary button', () => {
    renderScope()
    expect(screen.queryByLabelText('Title')).toBeNull()
    expect(screen.queryByText('Sharpen the question')).toBeNull()
    expect(screen.queryByLabelText('Subject area (optional)')).toBeNull()
    expect(screen.getByLabelText('Research question or topic')).toBeTruthy()
    expect(screen.getByLabelText('Academic level')).toBeTruthy()
    expect(screen.getByLabelText('Citation style')).toBeTruthy()
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
    const primary = screen.getAllByRole('button').filter(b => b.className.includes('bg-purple-accent'))
    expect(primary).toHaveLength(1)
    expect(primary[0].textContent).toBe('Continue to sources')
  })

  it('keeps the Systematic Review note with a link', () => {
    renderScope()
    expect(screen.getByRole('link', { name: 'Systematic Review' }).getAttribute('href')).toBe('/app/systematic-review')
  })
})

describe('Review type', () => {
  it('shows a one-line summary with Recommended, and Change expands and collapses the cards', () => {
    sessionStorage.setItem('literatureReview.recommendedType.r1', 'Thematic')
    renderScope()
    expect(screen.getByText('Narrative (thematic)')).toBeTruthy()
    expect(screen.getAllByText('Recommended')).toHaveLength(1)
    const change = screen.getByRole('button', { name: /Change/ })
    expect(change.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(change)
    expect(screen.getAllByRole('radio')).toHaveLength(4)
    expect(screen.getByRole('radiogroup', { name: 'Type of review' })).toBeTruthy()
    expect(screen.getByText(/Or write it as a thesis chapter/)).toBeTruthy()
    expect(screen.getAllByText('Recommended')).toHaveLength(2) // summary + the marked card
    expect(document.activeElement?.getAttribute('aria-checked')).toBe('true') // focus lands on the selected card

    fireEvent.click(screen.getByRole('button', { name: /Close/ }))
    expect(screen.queryByRole('radio')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Change/ }))
  })

  it('does not claim a recommendation it does not have', () => {
    renderScope()
    expect(screen.queryByText('Recommended')).toBeNull()
  })

  it('saves the type that was chosen, straight away, and collapses the cards', async () => {
    renderScope()
    fireEvent.click(screen.getByRole('button', { name: /Change/ }))
    fireEvent.click(screen.getByRole('radio', { name: /Scoping/ }))
    await flush(0)
    expect(api.update).toHaveBeenCalledTimes(1)
    expect(api.update.mock.calls[0][1].reviewType).toBe('Scoping')
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.getByText('Scoping')).toBeTruthy()
  })

  it('asks before changing the type when an outline exists, and puts the type back on decline', async () => {
    api.update.mockRejectedValueOnce(Object.assign(new Error('x'), { serverCode: 'TYPE_CHANGE_NEEDS_CONFIRMATION' }))
    renderScope()
    fireEvent.click(screen.getByRole('button', { name: /Change/ }))
    fireEvent.click(screen.getByRole('radio', { name: /Integrative/ }))
    await flush(0)
    expect(await screen.findByText('Change the type of review?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await flush(0)
    expect(screen.getByText('Narrative (thematic)')).toBeTruthy()
    expect(api.update).toHaveBeenCalledTimes(1)
  })
})

describe('Title', () => {
  it('follows the question while it is still the generated title', async () => {
    renderScope()
    typeQuestion('Does sleep affect memory in students?')
    await flush(1300)
    expect(api.update).toHaveBeenCalledTimes(1)
    expect(api.update.mock.calls[0][1].title).toBe('Does sleep affect memory in students?')
  })

  it('never overwrites a title the student edited', async () => {
    renderScope({ title: 'My leadership review' })
    typeQuestion('Does sleep affect memory in students?')
    await flush(1300)
    expect(api.update).toHaveBeenCalledTimes(1)
    expect(api.update.mock.calls[0][1]).not.toHaveProperty('title')
  })
})

describe('Autosave', () => {
  it('saves once after the debounce, however many changes came before it, and shows the states', async () => {
    api.update.mockImplementationOnce((_id: string, input: Partial<Review>) => new Promise(res => setTimeout(() => res({ ...base, ...input, revision: 2 }), 300)))
    renderScope()
    typeQuestion('Does sleep affect memory?')
    await flush(500)
    typeQuestion('Does sleep affect memory in students?')
    await flush(500)
    expect(api.update).not.toHaveBeenCalled()
    expect(states.at(-1)?.status).toBe('dirty')
    await flush(750)
    expect(api.update).toHaveBeenCalledTimes(1)
    expect(api.update.mock.calls[0][1].question).toBe('Does sleep affect memory in students?')
    expect(api.update.mock.calls[0][1].revision).toBe(1)
    expect(states.at(-1)?.status).toBe('saving')
    await flush(400)
    expect(states.at(-1)).toEqual({ status: 'saved', justSaved: true })
    await flush(5000)
    expect(api.update).toHaveBeenCalledTimes(1)
  })

  it('shows an error and retries on request, and warns on leaving while unsaved', async () => {
    api.update.mockRejectedValueOnce(new Error('Network Error'))
    renderScope()
    typeQuestion('Does sleep affect memory in students?')
    const before = new Event('beforeunload', { cancelable: true })
    await flush(1300)
    expect(states.at(-1)?.status).toBe('error')
    expect(screen.getByRole('alert').textContent).toContain('could not be saved')
    window.dispatchEvent(before)
    expect(before.defaultPrevented).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await flush(0)
    expect(api.update).toHaveBeenCalledTimes(2)
    expect(states.at(-1)?.status).toBe('saved')
    const after = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(after)
    expect(after.defaultPrevented).toBe(false)
  })

  it('does not try to save an empty question', async () => {
    renderScope()
    typeQuestion('')
    await flush(2000)
    expect(api.update).not.toHaveBeenCalled()
    expect(states.at(-1)?.status).toBe('invalid')
  })
})

describe('Navigation', () => {
  it('Continue saves with the next step and moves on', async () => {
    renderScope()
    fireEvent.click(screen.getByRole('button', { name: 'Continue to sources' }))
    await flush(0)
    expect(api.update).toHaveBeenCalledTimes(1)
    expect(api.update.mock.calls[0][1].currentStep).toBe(1)
    expect(onNext).toHaveBeenCalledTimes(1)
  })

  it('Continue is disabled with a visible reason when the question is empty', () => {
    renderScope()
    typeQuestion('   ')
    const cont = screen.getByRole('button', { name: 'Continue to sources' }) as HTMLButtonElement
    expect(cont.disabled).toBe(true)
    expect(screen.getByText('Enter your research question to continue.')).toBeTruthy()
    expect(cont.getAttribute('aria-describedby')).toBe(screen.getByText('Enter your research question to continue.').id)
  })

  it('Back saves pending edits before it leaves, so nothing is lost', async () => {
    renderScope()
    typeQuestion('Does sleep affect memory in students?')
    fireEvent.click(screen.getByRole('button', { name: /^Back/ }))
    await flush(0)
    expect(api.update).toHaveBeenCalledTimes(1)
    expect(api.update.mock.calls[0][1].question).toBe('Does sleep affect memory in students?')
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('Back stays put if the save fails', async () => {
    api.update.mockRejectedValueOnce(new Error('Network Error'))
    renderScope()
    typeQuestion('Does sleep affect memory in students?')
    fireEvent.click(screen.getByRole('button', { name: /^Back/ }))
    await flush(0)
    expect(onBack).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toBeTruthy()
  })
})

describe('Advanced options', () => {
  it('is collapsed by default and remembers it was opened', () => {
    const first = renderScope()
    expect(screen.getByRole('button', { name: /Advanced options/ }).getAttribute('aria-expanded')).toBe('false')
    openAdvanced()
    expect(screen.getByLabelText(/Subject area/)).toBeTruthy()
    first.unmount()

    renderScope()
    expect(screen.getByRole('button', { name: /Advanced options/ }).getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByLabelText(/Subject area/)).toBeTruthy()
    openAdvanced()
    cleanup()
    renderScope()
    expect(screen.getByRole('button', { name: /Advanced options/ }).getAttribute('aria-expanded')).toBe('false')
  })

  it('offers length presets plus Custom, and saves the chosen preset', async () => {
    renderScope()
    openAdvanced()
    expect(screen.getAllByRole('radio').map(r => r.textContent)).toEqual(['1,500 words', '3,000 words', '5,000 words', 'Custom'])
    expect(screen.getByRole('radio', { name: '3,000 words' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('radio', { name: '5,000 words' }))
    await flush(1300)
    expect(api.update.mock.calls[0][1].targetWords).toBe(5000)

    fireEvent.click(screen.getByRole('radio', { name: 'Custom' }))
    fireEvent.change(screen.getByLabelText('Custom length (words)'), { target: { value: '100' } })
    expect(screen.getByText(/Enter a length between 500 and 12,000 words/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Continue to sources' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('validates the year range inline and blocks Continue with a reason', async () => {
    renderScope()
    openAdvanced()
    const from = screen.getByLabelText('Published from')
    const to = screen.getByLabelText('Published to')
    expect(from.getAttribute('placeholder')).toBe('e.g. 2015')

    fireEvent.change(from, { target: { value: '1800' } })
    expect(screen.getByText(/Enter a year between 1900 and/)).toBeTruthy()
    fireEvent.change(from, { target: { value: '2020' } })
    fireEvent.change(to, { target: { value: '2015' } })
    expect(screen.getByText('The end year must be the same as or after the start year.')).toBeTruthy()
    expect(to.getAttribute('aria-invalid')).toBe('true')
    expect((screen.getByRole('button', { name: 'Continue to sources' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Fix the publication years in Advanced options to continue.')).toBeTruthy()
    await flush(2000)
    expect(api.update).not.toHaveBeenCalled()

    fireEvent.change(to, { target: { value: '2024' } })
    expect(screen.queryByText(/end year must be/)).toBeNull()
    await flush(1300)
    expect(api.update.mock.calls[0][1]).toMatchObject({ yearFrom: 2020, yearTo: 2024 })
  })

  it('adds criteria with Enter or an example, and removes them, with no bare plus button', async () => {
    renderScope()
    openAdvanced()
    const include = screen.getByLabelText(/Include studies that/)
    fireEvent.change(include, { target: { value: 'participants aged 13 to 18' } })
    fireEvent.keyDown(include, { key: 'Enter' })
    expect(screen.getByText('participants aged 13 to 18')).toBeTruthy()
    expect((include as HTMLInputElement).value).toBe('')

    fireEvent.click(screen.getAllByRole('button', { name: /Empirical studies/ })[0])
    expect(screen.getByText('Empirical studies', { selector: 'span' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Remove "participants aged 13 to 18"' }))
    expect(screen.queryByText('participants aged 13 to 18')).toBeNull()
    expect(document.activeElement).toBe(include)
    expect(screen.queryByRole('button', { name: /^Add to/ })).toBeNull()

    await flush(1300)
    expect(api.update.mock.calls.at(-1)![1].criteria).toEqual({ include: ['Empirical studies'], exclude: [] })
  })
})

describe('Suggestions', () => {
  it('shows suggestions under the question, and Use puts one in the field', async () => {
    api.suggestScope.mockResolvedValue({ assessment: 'TooBroad', issues: ['Too many outcomes.'], suggestedQuestions: ['Q one?', 'Q two?'], keyConcepts: ['leadership'] })
    renderScope()
    fireEvent.click(screen.getByRole('button', { name: /Suggest improvements/ }))
    await flush(0)
    expect(await screen.findByText('Your question may be too broad for one review.')).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Dismiss' })[0])
    expect(screen.queryByText('Q one?')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Use' }))
    expect((screen.getByLabelText('Research question or topic') as HTMLTextAreaElement).value).toBe('Q two?')
    expect(screen.queryByRole('region', { name: 'Question suggestions' })).toBeNull()
  })

  it('saves the setting and key terms with the scope (country, sector, construct, outcome)', async () => {
    api.update.mockClear()
    const withCountries = { ...options, countries: ['Kenya', 'South Africa'] }
    render(<MemoryRouter><ScopeStep review={base} options={withCountries} onSaved={() => {}} onNext={onNext} onBack={onBack} onSaveState={() => {}} /></MemoryRouter>)
    openAdvanced()
    fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'South Africa' } })
    fireEvent.change(screen.getByLabelText('Sector'), { target: { value: 'Public' } })
    const construct = screen.getByLabelText(/What you are studying/)
    fireEvent.change(construct, { target: { value: 'servant leadership' } })
    fireEvent.keyDown(construct, { key: 'Enter' })
    await flush(2000)
    expect(api.update).toHaveBeenCalled()
    const sent = api.update.mock.calls.at(-1)![1]
    expect(sent.scope).toEqual({ countries: ['South Africa'], sector: 'Public', construct: ['servant leadership'], outcome: [] })
  })
})
