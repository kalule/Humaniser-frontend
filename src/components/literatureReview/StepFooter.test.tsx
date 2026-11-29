// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { StepFooter } from './StepFooter'

afterEach(cleanup)

describe('StepFooter', () => {
  it('is sticky, with Back, a live summary and one primary button', () => {
    const onBack = vi.fn(); const onPrimary = vi.fn()
    render(<StepFooter onBack={onBack} backHint="to sources" summary="5 themes in outline · 2 points excluded" primaryLabel="Build the outline" onPrimary={onPrimary} />)
    const footer = screen.getByTestId('step-footer')
    expect(footer.className).toContain('sticky')
    expect(footer.className).toContain('safe-area-inset-bottom')
    expect(screen.getByRole('status').textContent).toBe('5 themes in outline · 2 points excluded')
    fireEvent.click(screen.getByRole('button', { name: 'Back to sources' }))
    fireEvent.click(screen.getByRole('button', { name: 'Build the outline' }))
    expect(onBack).toHaveBeenCalledOnce(); expect(onPrimary).toHaveBeenCalledOnce()
  })

  it('disables the primary button and prints why, tied to the button for screen readers', () => {
    const onPrimary = vi.fn()
    render(<StepFooter reason="Find themes first." primaryLabel="Build the outline" onPrimary={onPrimary} />)
    const button = screen.getByRole('button', { name: 'Build the outline' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    expect(screen.getByText('Find themes first.').id).toBe(button.getAttribute('aria-describedby'))
    fireEvent.click(button)
    expect(onPrimary).not.toHaveBeenCalled()
  })
})
