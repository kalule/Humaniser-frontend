// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'

afterEach(cleanup)
import { PastedReferencesInput, addReferencesLabel } from './PastedReferencesInput'

const setup = () => {
  const onAdd = vi.fn()
  const onImportCsv = vi.fn()
  render(<PastedReferencesInput onAdd={onAdd} onImportCsv={onImportCsv} />)
  const box = screen.getByLabelText('Paste references, DOIs, or URLs') as HTMLTextAreaElement
  return { onAdd, onImportCsv, box }
}

describe('PastedReferencesInput', () => {
  it('addReferencesLabel pluralises', () => {
    expect(addReferencesLabel(0)).toBe('Add references')
    expect(addReferencesLabel(1)).toBe('Add 1 reference')
    expect(addReferencesLabel(3)).toBe('Add 3 references')
  })

  it('shows no add button while the box is empty', () => {
    setup()
    expect(screen.queryByRole('button', { name: /^Add/ })).toBeNull()
  })

  it('disables Add with a reason when nothing is recognised', () => {
    const { box } = setup()
    fireEvent.change(box, { target: { value: 'just words' } })
    const btn = screen.getByRole('button', { name: 'Add references' }) as HTMLButtonElement
    expect(btn.disabled).toBe(true)
    expect(screen.getByText('Paste at least one DOI, URL or reference.')).toBeTruthy()
  })

  it('enables "Add N references", reports live feedback, and adds only recognised lines', () => {
    const { box, onAdd } = setup()
    fireEvent.change(box, { target: { value: '10.1000/a1\nhttps://example.org/x\nnonsense' } })
    expect(screen.getByText('2 recognised (1 DOI, 1 URL), 1 line not recognised')).toBeTruthy()
    expect(screen.getByText('Line 3:')).toBeTruthy()
    const btn = screen.getByRole('button', { name: 'Add 2 references' }) as HTMLButtonElement
    expect(btn.disabled).toBe(false)
    fireEvent.click(btn)
    expect(onAdd).toHaveBeenCalledWith(['10.1000/a1', 'https://example.org/x'])
    // The unrecognised line is left in the box to fix or skip.
    expect(box.value).toBe('nonsense')
  })

  it('has a status region that is polite', () => {
    const { box } = setup()
    fireEvent.change(box, { target: { value: '10.1000/a1' } })
    expect(screen.getByText('1 recognised (1 DOI)').getAttribute('aria-live')).toBe('polite')
  })

  it('offers CSV import as its own labelled button', () => {
    setup()
    expect(screen.getByRole('button', { name: 'Import CSV' })).toBeTruthy()
  })
})
