// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { useCitationStyle } from './useCitationStyle'

function Probe({ id }: { id: string }) {
  const [style, setStyle] = useCitationStyle()
  return <div><span data-testid={id}>{style}</span><button onClick={() => setStyle('harvard')}>{`set-${id}`}</button></div>
}

beforeEach(() => localStorage.clear())
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('useCitationStyle', () => {
  it('defaults to APA 7 and remembers a change', () => {
    render(<Probe id="a" />)
    expect(screen.getByTestId('a').textContent).toBe('apa7')
    act(() => screen.getByText('set-a').click())
    expect(localStorage.getItem('citation-style:anon')).toBe('harvard')
  })

  it('updates every mounted instance when one changes it', () => {
    render(<><Probe id="a" /><Probe id="b" /></>)
    act(() => screen.getByText('set-a').click())
    expect(screen.getByTestId('a').textContent).toBe('harvard')
    expect(screen.getByTestId('b').textContent).toBe('harvard')
  })

  it('follows a change made in another tab', () => {
    render(<Probe id="a" />)
    localStorage.setItem('citation-style:anon', 'mla')
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'citation-style:anon' })) })
    expect(screen.getByTestId('a').textContent).toBe('mla')
  })

  it('still applies the choice everywhere when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    render(<><Probe id="a" /><Probe id="b" /></>)
    act(() => screen.getByText('set-a').click())
    expect(screen.getByTestId('a').textContent).toBe('harvard')
    expect(screen.getByTestId('b').textContent).toBe('harvard')
  })
})
