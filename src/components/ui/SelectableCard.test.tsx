// @vitest-environment jsdom
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'

afterEach(cleanup)
import { SelectableCard, SelectableCardGroup } from './SelectableCard'

const OPTS = ['Qualitative', 'Quantitative', 'Mixed Methods']

function Harness({ initial }: { initial?: string }) {
  const [v, setV] = useState<string | undefined>(initial)
  return (
    <SelectableCardGroup ariaLabel="Approach">
      {OPTS.map(o => (
        <SelectableCard key={o} title={o} description={`${o} description`} selected={v === o} onSelect={() => setV(o)} badge={o === 'Quantitative' ? 'Suggested' : undefined} />
      ))}
    </SelectableCardGroup>
  )
}

describe('SelectableCard', () => {
  it('uses radiogroup semantics, aria-checked and one tab stop', () => {
    render(<Harness initial="Quantitative" />)
    expect(screen.getByRole('radiogroup', { name: 'Approach' })).toBeTruthy()
    const radios = screen.getAllByRole('radio')
    expect(radios.map(r => r.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false'])
    expect(radios.map(r => r.tabIndex)).toEqual([-1, 0, -1])
  })

  it('makes the first card the tab stop when nothing is selected', () => {
    render(<Harness />)
    expect(screen.getAllByRole('radio').map(r => r.tabIndex)).toEqual([0, -1, -1])
  })

  it('shows a check icon only on the selected card, plus the badge', () => {
    render(<Harness initial="Qualitative" />)
    expect(screen.getAllByTestId('selectable-card-check')).toHaveLength(1)
    expect(screen.getByText('Suggested')).toBeTruthy()
  })

  it('arrow keys move focus without selecting; wraps and supports Home/End', () => {
    render(<Harness initial="Qualitative" />)
    const [a, b, c] = screen.getAllByRole('radio')
    a.focus()
    fireEvent.keyDown(a, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(b)
    expect(a.getAttribute('aria-checked')).toBe('true')
    expect(b.getAttribute('aria-checked')).toBe('false')
    fireEvent.keyDown(b, { key: 'ArrowLeft' })
    fireEvent.keyDown(a, { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(c)
    fireEvent.keyDown(c, { key: 'Home' })
    expect(document.activeElement).toBe(a)
    fireEvent.keyDown(a, { key: 'End' })
    expect(document.activeElement).toBe(c)
  })

  it('selects on click (Space/Enter on a button fire click)', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('radio', { name: /Mixed Methods/ }))
    expect(screen.getByRole('radio', { name: /Mixed Methods/ }).getAttribute('aria-checked')).toBe('true')
  })
})
