// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ToolbarButton } from './ToolbarButton'

afterEach(cleanup)

describe('ToolbarButton', () => {
  it('has an accessible name and a tooltip with the shortcut', () => {
    render(<ToolbarButton label="Bold" shortcut="Ctrl+B" onClick={() => {}}><svg /></ToolbarButton>)
    const button = screen.getByRole('button', { name: 'Bold' })
    fireEvent.focus(button)
    expect(screen.getByRole('tooltip').textContent).toBe('Bold (Ctrl+B)')
  })

  it('sets aria-pressed for toggles only', () => {
    const { rerender } = render(<ToolbarButton label="Bold" active={false} onClick={() => {}}><svg /></ToolbarButton>)
    expect(screen.getByRole('button').getAttribute('aria-pressed')).toBe('false')
    rerender(<ToolbarButton label="Bold" active onClick={() => {}}><svg /></ToolbarButton>)
    expect(screen.getByRole('button').getAttribute('aria-pressed')).toBe('true')
    rerender(<ToolbarButton label="Undo" onClick={() => {}}><svg /></ToolbarButton>)
    expect(screen.getByRole('button').hasAttribute('aria-pressed')).toBe(false)
  })

  it('keeps its name, focus and tooltip when disabled, and does nothing on click', () => {
    const onClick = vi.fn()
    render(<ToolbarButton label="Undo" shortcut="Ctrl+Z" disabled onClick={onClick}><svg /></ToolbarButton>)
    const button = screen.getByRole('button', { name: 'Undo' })
    expect((button as HTMLButtonElement).disabled).toBe(false)
    expect(button.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
    fireEvent.focus(button)
    expect(screen.getByRole('tooltip').textContent).toBe('Undo (Ctrl+Z)')
  })

  it('acts on click, so Enter and Space work from the keyboard', () => {
    const onClick = vi.fn()
    render(<ToolbarButton label="Insert citation" ariaLabel="Cite: insert citation" text="Cite" onClick={onClick}><svg /></ToolbarButton>)
    const button = screen.getByRole('button', { name: 'Cite: insert citation' })
    expect(button.textContent).toBe('Cite')
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
