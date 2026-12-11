// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { Review, Theme, ThemeSource, SynthesisPoint, ReviewRun } from '../../lib/literatureReview'

const src = (id: string, over: Partial<ThemeSource> = {}): ThemeSource => ({ literatureId: id, title: `Paper ${id}`, authors: 'Ann Smith', year: 2024, stance: 'Supports', label: `Smith${id} (2024)`, ...over })
const quote = (source: string) => [{ source, field: 'findings', quote: `Word for word text from ${source} that was verified.` }]
const pt = (id: string, verified: boolean, over: Partial<SynthesisPoint> = {}): SynthesisPoint => ({
  id, kind: 'Agreement', text: `Point text ${id}`, sourceIds: ['a'], evidence: verified ? quote('a') : [], verified,
  failureReason: verified ? null : "A quote from John et al. (2024) are not word for word in that source's passages.", ...over,
})
const theme = (id: string, over: Partial<Theme> = {}): Theme => ({
  id, title: `Theme ${id}`, summary: `Summary ${id}`, sortOrder: 0, origin: 'Ai', verificationState: 'Verified', failureReason: null,
  sources: [src('a'), src('b')], points: [pt(`${id}-1`, true)], includeInOutline: true, ...over,
})
const pool = ['a', 'b', 'c', 'd'].map(id => ({ id, title: `Paper ${id}`, authors: 'Ann Smith', year: 2024, journal: null, doi: null, evidenceLevel: 'AbstractOnly', origin: 'Search' }))

let themes: Theme[] = []
let run: ReviewRun | null = null
let outlineValue: unknown = null
const api = {
  themes: vi.fn(async () => themes), gaps: vi.fn(async () => []), sources: vi.fn(async () => pool), outline: vi.fn(async () => outlineValue),
  extraction: vi.fn(async () => ({ extracted: 4 })), sourceCheck: vi.fn(async () => ({ enabled: false })),
  latestRun: vi.fn(async () => run), synthesise: vi.fn(), cancelRun: vi.fn(),
  updateTheme: vi.fn(async () => ({})), deleteTheme: vi.fn(async () => undefined), mergeThemes: vi.fn(async () => ({})),
  reorderThemes: vi.fn(async () => []), recheckPoint: vi.fn(), removePoint: vi.fn(async () => ({})), buildOutline: vi.fn(async () => (outlineValue = { sections: [{ code: 'i', title: 'Introduction', targetWords: 200 }], totalWords: 200 })),
  setThemeSources: vi.fn(async () => ({})), createTheme: vi.fn(async () => ({})), splitTheme: vi.fn(async () => []), updateGap: vi.fn(),
}
vi.mock('../../api/literatureReview', () => ({ literatureReviewApi: api }))
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { custom: vi.fn(), dismiss: vi.fn() }) }))

const { ThemesStep, UNDO_MS } = await import('./ThemesStep')
const review = { id: 'r1', researchProjectId: 'p1', sourceCount: 4 } as unknown as Review

const mount = async (over: { onNext?: () => void; onBack?: () => void } = {}) => {
  const view = render(<ThemesStep review={review} onChanged={() => {}} onNext={over.onNext ?? (() => {})} onBack={over.onBack ?? (() => {})} />)
  await screen.findByTestId('themes-count-line').catch(() => {})
  return view
}
const openCard = (title: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${title}$`) }))
const pick = async (card: string, item: string) => {
  fireEvent.click(screen.getByRole('button', { name: `Actions for "${card}"` }))
  fireEvent.click(await screen.findByRole('menuitem', { name: item }))
}

beforeEach(() => { themes = [theme('A'), theme('B')]; run = null; outlineValue = null })
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.useRealTimers() })

describe('verification clarity', () => {
  it('shows the number of excluded points instead of a bare "Checked"', async () => {
    themes = [theme('A', { points: [pt('1', true), pt('2', false), pt('3', false)] }), theme('B')]
    await mount()
    expect(screen.getByText('Checked · 2 points excluded')).toBeTruthy()
    expect(screen.getAllByText('Checked')).toHaveLength(1)
    expect(screen.getByTestId('themes-count-line').textContent).toBe('2 themes · 2 checked · 2 points excluded')
  })

  it('shows "Needs review" and keeps such a theme out of the outline toggle', async () => {
    themes = [theme('A', { verificationState: 'Failed', includeInOutline: false, points: [pt('1', false)] })]
    await mount()
    expect(screen.getByText('Needs review')).toBeTruthy()
    expect((screen.getByRole('switch', { name: /Include "Theme A" in outline/ }) as HTMLInputElement).disabled).toBe(true)
  })

  it('shows the first quote of a verified point inline, with its source and location', async () => {
    await mount()
    openCard('Theme A')
    expect(screen.getByText('Verified')).toBeTruthy()
    expect(screen.getByText(/Word for word text from a that was verified/)).toBeTruthy()
    expect(screen.getByText('Smitha (2024) · Findings')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'View source passage' })).toBeTruthy()
  })

  it('marks an unverified point in words, with the grammar fixed and three actions', async () => {
    themes = [theme('A', { points: [pt('1', true), pt('2', false)] }), theme('B')]
    await mount()
    openCard('Theme A')
    expect(screen.getByText('Not verified (excluded from draft)')).toBeTruthy()
    expect(screen.getByText(/is not word for word in that source's passages\. It is not used in the draft\./)).toBeTruthy()
    expect(screen.queryByText(/are not word for word/)).toBeNull()
    expect(screen.getAllByRole('button', { name: 'View source passage' }).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Re-check' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Remove point' })).toBeTruthy()
  })

  it('re-checks a point and replaces the theme with the server result', async () => {
    themes = [theme('A', { points: [pt('1', true), pt('2', false)] }), theme('B')]
    api.recheckPoint.mockResolvedValueOnce(theme('A', { points: [pt('1', true), pt('2', true)] }))
    await mount()
    openCard('Theme A')
    fireEvent.click(screen.getByRole('button', { name: 'Re-check' }))
    await waitFor(() => expect(api.recheckPoint).toHaveBeenCalledWith('r1', 'A', '2'))
    await waitFor(() => expect(screen.queryByText('Not verified (excluded from draft)')).toBeNull())
    expect(screen.getByTestId('themes-announce').textContent).toMatch(/now passes/)
  })

  it('asks before removing a point', async () => {
    themes = [theme('A', { points: [pt('1', true), pt('2', false)] }), theme('B')]
    await mount()
    openCard('Theme A')
    fireEvent.click(screen.getByRole('button', { name: 'Remove point' }))
    expect(api.removePoint).not.toHaveBeenCalled()
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove point' }))
    await waitFor(() => expect(api.removePoint).toHaveBeenCalledWith('r1', 'A', '2'))
  })

  it('explains how the themes were checked, collapsed by default', async () => {
    await mount()
    const details = screen.getByText('How these themes were checked').closest('details')!
    expect(details.open).toBe(false)
  })
})

describe('chips', () => {
  it('shows the surname and year from the server, and a stance only when it is not "supports"', async () => {
    themes = [theme('A', { sources: [src('a'), src('b', { stance: 'Contradicts', label: 'Mamokhere (2024)', authors: 'Mamokhere John, N. Mabunda' })] }), theme('B')]
    await mount()
    openCard('Theme A')
    expect(screen.getByRole('button', { name: /Mamokhere \(2024\), contradicts/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Smitha \(2024\)\. Open source record/ })).toBeTruthy()
    expect(screen.queryByText(/· supports/)).toBeNull()
  })

  it('warns when the name order of a record is a guess', async () => {
    themes = [theme('A', { sources: [src('a', { nameUncertain: true, authors: 'Mamokhere John, N. Mabunda', label: 'Mamokhere (2024)' }), src('b')] }), theme('B')]
    await mount()
    openCard('Theme A')
    expect(screen.getByRole('note').textContent).toMatch(/order of the name in the record is unclear/)
  })
})

describe('card controls', () => {
  it('has one "…" menu instead of a row of buttons, and cards are collapsed by default', async () => {
    await mount()
    expect(screen.queryByText('Summary A', { selector: 'p.text-\\[13px\\].text-slate-800' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Rename$/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Actions for "Theme A"' }))
    const items = (await screen.findAllByRole('menuitem')).map(i => i.textContent)
    expect(items).toEqual(['Rename', 'Edit sources', 'Split', 'Merge with…', 'Move up', 'Move down', 'Delete…'])
  })

  it('"Include in outline" toggles without deleting the theme', async () => {
    await mount()
    fireEvent.click(screen.getByRole('switch', { name: /Include "Theme A" in outline/ }))
    await waitFor(() => expect(api.updateTheme).toHaveBeenCalledWith('r1', 'A', { includeInOutline: false }))
    expect(api.deleteTheme).not.toHaveBeenCalled()
  })

  it('Delete asks naming the theme, hides it at once and sends nothing until the undo window closes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await mount()
    await pick('Theme A', 'Delete…')
    expect(await screen.findByText('Delete “Theme A”?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Delete theme' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Theme A' })).toBeNull())
    expect(api.deleteTheme).not.toHaveBeenCalled()
    await act(async () => { vi.advanceTimersByTime(UNDO_MS + 50) })
    await waitFor(() => expect(api.deleteTheme).toHaveBeenCalledWith('r1', 'A'))
  })

  it('Undo brings a deleted theme back and nothing is ever sent', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const toast = (await import('react-hot-toast')).default as unknown as { custom: ReturnType<typeof vi.fn> }
    await mount()
    await pick('Theme A', 'Delete…')
    fireEvent.click(await screen.findByRole('button', { name: 'Delete theme' }))
    await waitFor(() => expect(toast.custom).toHaveBeenCalled())
    const toastView = render((toast.custom.mock.calls.at(-1)![0] as () => React.ReactElement)())
    fireEvent.click(within(toastView.container).getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Theme A' })).toBeTruthy())
    await act(async () => { vi.advanceTimersByTime(UNDO_MS + 50) })
    expect(api.deleteTheme).not.toHaveBeenCalled()
  })

  it('Merge shows the resulting title and sources before anything changes, then offers Undo', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    themes = [theme('A', { sources: [src('a'), src('b')] }), theme('B', { sources: [src('b'), src('c')] })]
    await mount()
    await pick('Theme A', 'Merge with…')
    const dialog = await screen.findByRole('dialog')
    expect((within(dialog).getByRole('button', { name: 'Merge themes' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(within(dialog).getByRole('radio'))
    expect(within(dialog).getByText(/3 sources · 2 points/)).toBeTruthy()
    expect(within(dialog).getByText('Theme A', { selector: 'span.font-medium' })).toBeTruthy()
    expect(api.mergeThemes).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Merge themes' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Theme B' })).toBeNull())
    expect(api.mergeThemes).not.toHaveBeenCalled()
    await act(async () => { vi.advanceTimersByTime(UNDO_MS + 50) })
    await waitFor(() => expect(api.mergeThemes).toHaveBeenCalledWith('r1', ['A', 'B']))
  })

  it('reorders from the menu and persists the whole order', async () => {
    await mount()
    await pick('Theme A', 'Move down')
    await waitFor(() => expect(api.reorderThemes).toHaveBeenCalledWith('r1', ['B', 'A']))
  })

  it('reorders from the drag handle\'s arrow keys, the keyboard alternative to dragging', async () => {
    await mount()
    fireEvent.keyDown(screen.getByRole('button', { name: /Reorder "Theme B"/ }), { key: 'ArrowUp' })
    await waitFor(() => expect(api.reorderThemes).toHaveBeenCalledWith('r1', ['B', 'A']))
  })
})

describe('coverage', () => {
  it('counts the sources with checked evidence and lists the others with actions', async () => {
    themes = [
      theme('A', { sources: [src('a'), src('b')], points: [pt('A-1', true, { sourceIds: ['a', 'b'], evidence: [...quote('a'), ...quote('b')] })] }),
      theme('B', { sources: [src('b'), src('c')], points: [pt('B-1', true, { sourceIds: ['c'], evidence: quote('c') })] }),
    ]
    await mount()
    const cov = screen.getByTestId('themes-coverage')
    expect(within(cov).getByText(/3 of 4 sources in your review have checked evidence in a theme/)).toBeTruthy()
    expect(within(cov).getByText(/1 not used/)).toBeTruthy()
    expect(within(cov).getAllByText(/Paper d/).length).toBeGreaterThan(0)
    fireEvent.change(within(cov).getByLabelText(/Add Paper d to a theme/), { target: { value: 'A' } })
    await waitFor(() => expect(api.setThemeSources).toHaveBeenCalledWith('r1', 'A', [
      { literatureId: 'a', stance: 'Supports' }, { literatureId: 'b', stance: 'Supports' }, { literatureId: 'd', stance: 'Supports' }]))
  })

  it('does not count a source whose every point failed, and names why each source is not used', async () => {
    themes = [theme('A', { sources: [src('a'), src('b')], points: [
      pt('A-1', true, { sourceIds: ['a'], evidence: quote('a') }),
      pt('A-2', false, { sourceIds: ['b'], failureReason: 'The number 19 is not in any of its quotes.' }),
    ] })]
    api.gaps.mockResolvedValueOnce([{ id: 'g1', themeId: null, gapType: 'Unplaced', explanation: 'Not placed in any theme: reports no finding on the question.',
      justification: 'reports no finding on the question', sourceIds: ['c'], evidence: [], confidence: 'Low', classification: 'Rejected',
      rejectionReason: 'Not placed in any theme: reports no finding on the question.', status: 'Proposed' }] as never)
    await mount()
    const cov = screen.getByTestId('themes-coverage')
    expect(within(cov).getByText(/1 of 4 sources in your review has checked evidence in a theme/)).toBeTruthy()
    const reasons = within(cov).getAllByTestId('coverage-reason').map(r => r.textContent)
    expect(reasons).toEqual([
      'No point from it passed the checks: The number 19 is not in any of its quotes.',
      'Not placed in a theme: reports no finding on the question',
      'In no theme. A source that has not been extracted cannot be used until it is.',
    ])
    // The unplaced record is a reason, not a proposed gap.
    expect(within(screen.getByRole('complementary', { name: 'Gaps and outline' })).queryByText(/reports no finding/)).toBeNull()
  })
})

describe('loading', () => {
  const running = (stage: string, done = 0, total = 0): ReviewRun => ({
    id: 'run1', kind: 'Themes', status: 'Running', stage, done, total, errorCode: null, errorMessage: null, creditsCharged: 0, startedAt: new Date().toISOString(), finishedAt: null,
  })

  it('names the stage, shows skeleton cards, says the student can leave, and does not repeat the label', async () => {
    themes = []; run = running('Reading extracted sources', 21, 21)
    await mount()
    const box = await screen.findByTestId('themes-run-progress')
    expect(within(box).getByText('Reading 21 extracted sources')).toBeTruthy()
    expect(within(box).getByText(/You can leave this page/)).toBeTruthy()
    expect(screen.queryByText(/Finding themes: Finding themes/)).toBeNull()
    expect(document.querySelectorAll('li.animate-pulse')).toHaveLength(3)
    expect(screen.getByTestId('themes-announce').textContent).toBe('Reading 21 extracted sources')
  })

  it('resumes a run that was started earlier: it is read from the server on arrival', async () => {
    themes = []; run = running('Verifying quotes', 22, 30)
    await mount()
    expect(await screen.findByText('Verifying quotes: 22 of 30 points passed so far')).toBeTruthy()
    expect(api.latestRun).toHaveBeenCalledWith('r1', 'Themes')
  })

  it('cancels the run', async () => {
    themes = []; run = running('Grouping into themes')
    api.cancelRun.mockResolvedValueOnce({ ...run, status: 'Cancelled', stage: 'Cancelled' })
    await mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(api.cancelRun).toHaveBeenCalledWith('r1', 'run1'))
    await waitFor(() => expect(screen.queryByTestId('themes-run-progress')).toBeNull())
  })

  it('on failure keeps the themes already made and offers to try again', async () => {
    run = { ...running('x'), status: 'Failed', errorMessage: 'The synthesis service did not answer.' }
    await mount()
    expect(await screen.findByText(/did not answer/)).toBeTruthy()
    expect(screen.getByText(/Your 2 themes are kept/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Theme A' })).toBeTruthy()
  })
})

describe('footer', () => {
  it('is the one place with a primary button, and "Build the outline" is gone from the right rail', async () => {
    await mount()
    const footer = screen.getByTestId('step-footer')
    expect(footer.className).toContain('sticky')
    expect(within(footer).getByRole('button', { name: 'Build the outline' })).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Build the outline' })).toHaveLength(1)
    const rail = screen.getByRole('complementary', { name: 'Gaps and outline' })
    expect(within(rail).queryByRole('button', { name: 'Build the outline' })).toBeNull()
    expect(within(rail).getByText('Not built yet')).toBeTruthy()
    expect(within(footer).getByText('2 themes in outline')).toBeTruthy()
  })

  it('is disabled with the reason shown when no included theme passed its checks', async () => {
    themes = [theme('A', { verificationState: 'Failed', includeInOutline: false, points: [pt('1', false)] })]
    await mount()
    const button = within(screen.getByTestId('step-footer')).getByRole('button', { name: 'Build the outline' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    expect(screen.getByText('No theme has passed its checks yet.')).toBeTruthy()
    expect(button.getAttribute('aria-describedby')).toBe('lr-footer-reason')
  })

  it('builds the outline, then continues to drafting', async () => {
    const onNext = vi.fn()
    await mount({ onNext })
    fireEvent.click(within(screen.getByTestId('step-footer')).getByRole('button', { name: 'Build the outline' }))
    await waitFor(() => expect(api.buildOutline).toHaveBeenCalledWith('r1'))
    const next = await within(screen.getByTestId('step-footer')).findByRole('button', { name: 'Continue to drafting' })
    fireEvent.click(next)
    expect(onNext).toHaveBeenCalled()
  })

  it('goes back', async () => {
    const onBack = vi.fn()
    await mount({ onBack })
    fireEvent.click(within(screen.getByTestId('step-footer')).getByRole('button', { name: /Back/ }))
    expect(onBack).toHaveBeenCalled()
  })
})
