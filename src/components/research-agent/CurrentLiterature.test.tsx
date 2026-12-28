// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'

afterEach(cleanup)
import { CurrentLiterature } from './CurrentLiterature'

describe('CurrentLiterature', () => {
  it('shows an explicit empty state when there are no sources', () => {
    render(<CurrentLiterature counts={{ documents: 0, web: 0, saved: 0, total: 0 }} documentTitles={[]} webEntries={[]} savedTitles={[]} />)
    expect(screen.getByText('No sources yet')).toBeTruthy()
    expect(screen.queryByText('View list')).toBeNull()
  })

  it('says the student can continue without sources when the app searches the web', () => {
    render(<CurrentLiterature counts={{ documents: 0, web: 0, saved: 0, total: 0 }} documentTitles={[]} webEntries={[]} savedTitles={[]} searchesWeb />)
    expect(screen.getByText(/You can continue now/)).toBeTruthy()
    expect(screen.queryByText('No sources yet')).toBeNull()
  })

  it('summarises the split, omitting zero types, and expands the list', () => {
    const onRemoveWeb = vi.fn()
    render(
      <CurrentLiterature
        counts={{ documents: 2, web: 1, saved: 0, total: 3 }}
        documentTitles={['Paper A', 'Paper B']} webEntries={['10.1000/x1']} savedTitles={[]}
        onRemoveWeb={onRemoveWeb}
      />,
    )
    expect(screen.getByText('3 sources in this proposal')).toBeTruthy()
    expect(screen.getByText('2 documents · 1 web')).toBeTruthy()
    expect(screen.queryByText('Paper A')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'View list' }))
    expect(screen.getByText('Paper A')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Remove 10.1000/x1' }))
    expect(onRemoveWeb).toHaveBeenCalledWith('10.1000/x1')
  })
})
