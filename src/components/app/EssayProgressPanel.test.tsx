// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { EssayProgressPanel, type EssayProgressPanelProps } from './EssayProgressPanel'
import type { EssayCoverageState } from '../../lib/essayProgress'

afterEach(cleanup)

const base: EssayProgressPanelProps = {
  topic: 'Do four-day weeks reduce burnout?',
  academicLevel: 'Undergraduate',
  wordCount: 1500,
  phase: 1,
  detail: 'Checking 18 sources against your question…',
  stage: 'assessing-evidence:18',
  elapsedText: '1:05',
  timeEstimate: 'usually 3 to 4 minutes',
  parts: [],
  coverage: {},
  partSources: {},
  search: null,
  sources: [],
  draftReady: false,
}

const parts = [
  { id: 'C1', label: 'Effect on burnout' },
  { id: 'C2', label: 'Effect on productivity' },
  { id: 'C3', label: 'Limits of the pilot evidence' },
  { id: 'C4', label: 'Sector differences' },
]

function renderPanel(overrides: Partial<EssayProgressPanelProps> = {}) {
  return render(<EssayProgressPanel {...base} {...overrides} />)
}

const sources = (n: number) => Array.from({ length: n }, (_, i) => ({ sourceId: `S${i + 1}`, title: `Study ${i + 1}`, firstAuthor: 'Smith', year: 2020 + (i % 5) }))

describe('EssayProgressPanel', () => {
  it('keeps the three plain phases and shows the status line under the current one', () => {
    renderPanel()
    for (const label of ['Understanding your question', 'Finding and checking sources', 'Writing your essay'])
      expect(screen.getByText(label)).toBeTruthy()
    expect(screen.getByText('Checking 18 sources against your question…')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('Finding and checking sources. Checking 18 sources against your question…')
  })

  const expectRow = (id: string, text: string, icon: string) => {
    const row = screen.getByTestId(`part-${id}`)
    expect(row.tagName).toBe('LI')
    expect(within(row).getByText(text)).toBeTruthy()
    expect(row.querySelector(`svg[data-state="${icon}"]`)).not.toBeNull()
  }

  it('maps each coverage state to its own text, source count and icon', () => {
    const coverage: Record<string, EssayCoverageState> = { C1: 'supported', C2: 'partial', C3: 'unsupported' }
    renderPanel({ parts, coverage, partSources: { C1: 3, C2: 1, C3: 0 }, stage: 'building-outline' })
    expectRow('C1', 'Evidence found (3 sources)', 'supported')
    expectRow('C2', 'Some evidence found (1 source)', 'partial')
    expectRow('C3', 'Little evidence found so far', 'unsupported')
    expectRow('C4', 'Not assessed', 'waiting') // no coverage row, phase past research
  })

  it('shows parts as waiting while planning and as searching while the search runs, with no radio-like circles', () => {
    const { container, rerender } = renderPanel({ parts, phase: 0, stage: 'planning-question' })
    for (const p of parts) expectRow(p.id, 'Waiting', 'waiting')
    rerender(<EssayProgressPanel {...base} parts={parts} phase={1} stage="searching-sources:6" />)
    for (const p of parts) expectRow(p.id, 'Searching', 'active')
    expect(container.innerHTML).not.toMatch(/rounded-full border/)
    expect(container.textContent).not.toContain('Not checked yet')
  })

  it('shows what the search found instead of an empty box, and says running work only once', () => {
    const { container } = renderPanel({ search: { found: 72, providers: ['OpenAlex', 'SemanticScholar'] }, stage: 'assessing-evidence:24',
      detail: 'Checking 24 sources against your question…' })
    expect(screen.getByTestId('source-summary').textContent).toBe('72 sources found in academic databases')
    expect(container.textContent).not.toMatch(/OpenAlex|Semantic Scholar/)
    expect(screen.queryByText(/Sources appear here/)).toBeNull()
    expect(container.textContent!.split('Checking 24 sources').length - 1).toBe(2) // the phase line and the screen-reader status only
  })

  it('leaves the sources box out until there is a fact to show', () => {
    renderPanel({ stage: 'searching-sources:6', detail: 'Running 6 searches across academic databases…' })
    expect(screen.queryByTestId('source-summary')).toBeNull()
  })

  it('says the draft is ready and offers "View draft" once it is in the editor', () => {
    let viewed = 0
    renderPanel({ phase: 2, stage: 'checking-claims', draftReady: true, onViewDraft: () => { viewed++ } })
    expect(screen.getAllByText('Draft ready, checking citations').length).toBeGreaterThan(0)
    screen.getByRole('button', { name: 'View draft' }).click()
    expect(viewed).toBe(1)
    expect(screen.getByText('Checking each citation against its source…')).toBeTruthy()
  })

  it('has no draft notice before the draft exists', () => {
    renderPanel()
    expect(screen.queryByText('Draft ready, checking citations')).toBeNull()
    expect(screen.queryByRole('button', { name: 'View draft' })).toBeNull()
  })

  it('shows "Evidence found" only for parts whose state is supported', () => {
    renderPanel({ parts, coverage: { C1: 'partial', C2: 'unknown', C3: 'unsupported' } })
    expect(screen.queryByText('Evidence found')).toBeNull()
    expect(screen.queryByText(/evidence found for/)).toBeNull()
    expect(document.querySelector('svg[data-state="supported"]')).toBeNull()
  })

  it('counts only supported parts in the summary', () => {
    renderPanel({ parts, coverage: { C1: 'supported', C2: 'supported', C3: 'partial' } })
    expect(screen.getByText('Parts of your question · evidence found for 2 of 4')).toBeTruthy()
  })

  it('leaves the checklist out when the server sent no parts', () => {
    renderPanel({ parts: [] })
    expect(screen.queryByText(/Parts of your question/)).toBeNull()
  })

  it('never uses red for thin evidence', () => {
    const { container } = renderPanel({ parts, coverage: { C1: 'unsupported', C2: 'unsupported', C3: 'unsupported', C4: 'unsupported' } })
    expect(container.innerHTML).not.toMatch(/text-red|bg-red|border-red/)
  })

  it('shows one summary line and keeps the source list collapsed until asked for', () => {
    renderPanel({ search: { found: 46, providers: ['OpenAlex'] }, sources: sources(13) })
    expect(screen.getByTestId('source-summary').textContent).toBe('46 sources found in academic databases · 13 selected')
    const list = screen.getByTestId('source-list') as HTMLDetailsElement
    expect(list.open).toBe(false)
    expect(within(list).getByText('View sources')).toBeTruthy()
    expect(within(list).getByText('Selected after checking each one against your question.')).toBeTruthy()
    // Every selected source is in the list, in full, with author and year: no "+N more" and no truncation.
    const items = within(screen.getByRole('list', { name: 'Selected sources', hidden: true })).getAllByRole('listitem', { hidden: true })
    expect(items).toHaveLength(13)
    expect(items[12].textContent).toBe('Study 13 · Smith, 2022')
    expect(items[0].className).not.toContain('truncate')
    expect(screen.queryByText(/more$/)).toBeNull()
  })

  it('has no list before any source is selected', () => {
    renderPanel({ search: { found: 46, providers: [] } })
    expect(screen.getByTestId('source-summary').textContent).toBe('46 sources found in academic databases')
    expect(screen.queryByTestId('source-list')).toBeNull()
  })

  it('gives a measured time range, never a percentage or countdown', () => {
    const { container } = renderPanel()
    expect(container.textContent).toContain('You can close this window; writing continues in the editor.')
    expect(container.textContent).toMatch(/words · usually 3 to 4 minutes/)
    expect(container.textContent).not.toMatch(/\d+%|remaining|left/)
  })
})
