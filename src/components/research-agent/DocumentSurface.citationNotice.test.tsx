// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DocumentSurface } from './DocumentSurface'

// PS-03: the notice said a missing citation had to be fixed "before approval or export". A proposal can be approved and
// exported with it (owner decision), so the notice says that, and how many are missing. A thesis export does stop on it.
afterEach(cleanup)

const show = (content: string, over: Partial<React.ComponentProps<typeof DocumentSurface>> = {}) => render(<DocumentSurface {...{
  sectionCode: '3.1', sectionTitle: 'Problem Statement', sectionDescription: '', content,
  status: 'Draft', wordCount: 10, isGenerating: false, isSaving: false, hasContent: true, citationStyle: 'harvard',
  literature: [], bibliography: null, onContentChange: vi.fn(), onSave: vi.fn(), onGenerate: vi.fn(),
  sectionWordLimit: 700, onRegenerate: vi.fn(), onApprove: vi.fn(), onOpenReferences: vi.fn(), ...over,
} as React.ComponentProps<typeof DocumentSurface>} />)

describe('the missing-citation notice (PS-03)', () => {
  it('says how many are missing and that approval and export still work', () => {
    show('One claim [CITATION NEEDED]. Two more [citation needed] and \\[CITATION NEEDED\\].')
    const notice = screen.getByRole('status', { name: 'Missing citations' })
    expect(notice.textContent).toContain('3 citations are missing from this section')
    expect(notice.textContent).toContain('You can still approve this section and export the proposal')
    expect(notice.textContent).not.toMatch(/before approval/)
  })

  it('uses the singular for one', () => {
    show('One claim [CITATION NEEDED].')
    expect(screen.getByRole('status', { name: 'Missing citations' }).textContent).toContain('1 citation is missing from this section')
  })

  it('says that a thesis cannot be exported until they are fixed', () => {
    show('One claim [CITATION NEEDED].', { isThesis: true })
    const text = screen.getByRole('status', { name: 'Missing citations' }).textContent
    expect(text).toContain('You can still approve this section, but the thesis cannot be exported until')
  })

  it('shows nothing when no citation is missing', () => {
    show('A supported claim (Smith, 2020).')
    expect(screen.queryByRole('status', { name: 'Missing citations' })).toBeNull()
  })
})
