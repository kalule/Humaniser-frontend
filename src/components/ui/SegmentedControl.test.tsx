// @vitest-environment jsdom
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'

afterEach(cleanup)
import { SegmentedControl, type SegmentedOption } from './SegmentedControl'

const OPTIONS: SegmentedOption<'a' | 'b' | 'c'>[] = [
  { value: 'a', label: 'Alpha', count: 12 },
  { value: 'b', label: 'Beta', count: 0 },
  { value: 'c', label: 'Gamma' },
]

function Harness() {
  const [v, setV] = useState<'a' | 'b' | 'c'>('a')
  return <SegmentedControl<"a" | "b" | "c"> options={OPTIONS} value={v} onChange={setV} ariaLabel="Pick one" />
}

describe('SegmentedControl', () => {
  it('uses radiogroup semantics with one tab stop', () => {
    render(<Harness />)
    expect(screen.getByRole('radiogroup', { name: 'Pick one' })).toBeTruthy()
    const radios = screen.getAllByRole('radio')
    expect(radios.map(r => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false'])
    expect(radios.map(r => r.tabIndex)).toEqual([0, -1, -1])
  })

  it('shows counts only when above zero', () => {
    render(<Harness />)
    expect(screen.getByRole('radio', { name: 'Alpha (12)' })).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'Beta' })).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'Gamma' })).toBeTruthy()
  })

  it('moves selection and focus with arrow keys, wrapping at the ends', () => {
    render(<Harness />)
    const [a, b, c] = screen.getAllByRole('radio')
    a.focus()
    fireEvent.keyDown(a, { key: 'ArrowRight' })
    expect(b.getAttribute('aria-checked')).toBe('true')
    expect(document.activeElement).toBe(b)
    fireEvent.keyDown(b, { key: 'ArrowLeft' })
    fireEvent.keyDown(a, { key: 'ArrowLeft' })
    expect(c.getAttribute('aria-checked')).toBe('true')
    fireEvent.keyDown(c, { key: 'Home' })
    expect(a.getAttribute('aria-checked')).toBe('true')
    fireEvent.keyDown(a, { key: 'End' })
    expect(c.getAttribute('aria-checked')).toBe('true')
  })

  it('selects on click', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('radio', { name: 'Gamma' }))
    expect(screen.getByRole('radio', { name: 'Gamma' }).getAttribute('aria-checked')).toBe('true')
  })
})
