// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SectionMetaChips } from './SectionMetaChips'

afterEach(cleanup)

describe('SectionMetaChips', () => {
  it('shows the count against the target when the section has one', () => {
    render(<SectionMetaChips wordCount={229} target={250} />)
    expect(screen.getByTestId('word-count').textContent).toBe('229 / 250 words')
  })

  it('shows only the count when there is no target', () => {
    render(<SectionMetaChips wordCount={526} />)
    expect(screen.getByTestId('word-count').textContent).toBe('526 words')
  })

  it('says so, in words, when the section is over its target', () => {
    render(<SectionMetaChips wordCount={300} target={250} />)
    expect(screen.getByTestId('word-count').textContent).toContain('over the target')
  })

  it('opens References and History, and only shows the chips it can act on', () => {
    const onOpenReferences = vi.fn()
    const onOpenHistory = vi.fn()
    render(<SectionMetaChips wordCount={1} onOpenReferences={onOpenReferences} onOpenHistory={onOpenHistory} />)
    fireEvent.click(screen.getByRole('button', { name: /References/ }))
    fireEvent.click(screen.getByRole('button', { name: /History/ }))
    expect(onOpenReferences).toHaveBeenCalled()
    expect(onOpenHistory).toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: /Evidence/ })).toBeNull()
  })
})
