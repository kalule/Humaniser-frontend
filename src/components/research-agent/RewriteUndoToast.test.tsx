// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { RewriteUndoToast } from './RewriteUndoToast'

afterEach(cleanup)

describe('RewriteUndoToast', () => {
  it('Undo restores the previous text and then closes the toast', async () => {
    const onUndo = vi.fn().mockResolvedValue(undefined)
    const onDismiss = vi.fn()
    render(<RewriteUndoToast sectionLabel="1.0 Introduction" onUndo={onUndo} onDismiss={onDismiss} />)
    expect(screen.getByRole('status').textContent).toContain('saved in History')
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(onUndo).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(onDismiss).toHaveBeenCalled())
  })

  it('Dismiss closes without undoing', () => {
    const onUndo = vi.fn()
    const onDismiss = vi.fn()
    render(<RewriteUndoToast sectionLabel="1.0" onUndo={onUndo} onDismiss={onDismiss} />)
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(onDismiss).toHaveBeenCalled()
    expect(onUndo).not.toHaveBeenCalled()
  })

  it('opens History when asked to', () => {
    const onOpenHistory = vi.fn()
    render(<RewriteUndoToast sectionLabel="1.0" onUndo={() => {}} onOpenHistory={onOpenHistory} onDismiss={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Open History' }))
    expect(onOpenHistory).toHaveBeenCalled()
  })
})
