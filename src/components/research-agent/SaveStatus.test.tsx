// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SaveStatus } from './SaveStatus'

afterEach(cleanup)

describe('SaveStatus', () => {
  it('is a polite live region in every state', () => {
    const { rerender } = render(<SaveStatus status="saved" />)
    const region = screen.getByRole('status')
    expect(region.getAttribute('aria-live')).toBe('polite')
    rerender(<SaveStatus status="saving" />)
    expect(screen.getByRole('status')).toBe(region)
  })

  it('says Saving… and Saved', () => {
    const { rerender } = render(<SaveStatus status="saving" />)
    expect(screen.getByRole('status').textContent).toBe('Saving…')
    rerender(<SaveStatus status="saved" />)
    expect(screen.getByRole('status').textContent).toBe('Saved')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('says Not saved with a Retry action that calls back', () => {
    const onRetry = vi.fn()
    render(<SaveStatus status="failed" onRetry={onRetry} />)
    expect(screen.getByRole('status').textContent).toContain('Not saved')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})
