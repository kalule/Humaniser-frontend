// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SectionGuidance } from './SectionGuidance'

afterEach(cleanup)

const TEXT = 'Write a compelling introduction that contextualises the study and outlines its importance within the field.'

describe('SectionGuidance', () => {
  it('is open by default and shows the whole sentence, not a cut-off', () => {
    render(<SectionGuidance text={TEXT} approved={false} />)
    const toggle = screen.getByRole('button', { name: 'Hide guidance' })
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText(TEXT).className).not.toMatch(/truncate|line-clamp/)
  })

  it('is collapsed by default once the section is approved, and the toggle reopens it', () => {
    render(<SectionGuidance text={TEXT} approved />)
    const toggle = screen.getByRole('button', { name: 'Show guidance' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText(TEXT)).toBeNull()
    fireEvent.click(toggle)
    expect(screen.getByRole('button', { name: 'Hide guidance' }).getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText(TEXT)).toBeTruthy()
  })

  it('keeps the student’s choice when the section becomes approved', () => {
    const { rerender } = render(<SectionGuidance text={TEXT} approved={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Hide guidance' }))
    rerender(<SectionGuidance text={TEXT} approved />)
    expect(screen.getByRole('button', { name: 'Show guidance' }).getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: 'Show guidance' }))
    rerender(<SectionGuidance text={TEXT} approved />)
    expect(screen.getByText(TEXT)).toBeTruthy()
  })

  it('renders nothing without text', () => {
    const { container } = render(<SectionGuidance text="" approved={false} />)
    expect(container.firstChild).toBeNull()
  })
})
