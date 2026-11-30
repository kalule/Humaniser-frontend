// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, renderHook } from '@testing-library/react'
import { useConfirmDiscard, useUnsavedGuard } from './useUnsavedGuard'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('useUnsavedGuard', () => {
  it('blocks beforeunload only while active', () => {
    const { rerender } = renderHook(({ on }) => useUnsavedGuard(on), { initialProps: { on: true } })
    const e1 = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e1)
    expect(e1.defaultPrevented).toBe(true)
    rerender({ on: false })
    const e2 = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e2)
    expect(e2.defaultPrevented).toBe(false)
  })
  it('lets the user cancel an in-app navigation click', () => {
    renderHook(() => useUnsavedGuard(true))
    const { getByText } = render(<a href="/app/documents">Docs</a>)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    getByText('Docs').dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
    confirm.mockReturnValue(true)
    const ok = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    getByText('Docs').dispatchEvent(ok)
    expect(ok.defaultPrevented).toBe(false)
  })
  it('useConfirmDiscard skips the prompt when clean and asks when dirty', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    expect(renderHook(() => useConfirmDiscard(false)).result.current('Close?')).toBe(true)
    expect(confirm).not.toHaveBeenCalled()
    expect(renderHook(() => useConfirmDiscard(true)).result.current('Close?')).toBe(false)
  })
})
