// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { RewriteConfirm } from './RewriteConfirm'

afterEach(cleanup)

const props = { sectionLabel: '1.0: Introduction', text: 'Old introduction text.', wordCount: 3, credits: 2 }

describe('RewriteConfirm', () => {
  it('shows what will be replaced before anything changes', () => {
    render(<RewriteConfirm {...props} approved={false} onCancel={() => {}} onConfirm={() => {}} />)
    expect(screen.getByRole('dialog', { name: /Rewrite 1.0: Introduction/ })).toBeTruthy()
    expect(screen.getByTestId('rewrite-before').textContent).toBe('Old introduction text.')
  })

  it('Cancel and Escape leave the text alone', () => {
    const onCancel = vi.fn()
    const onConfirm = vi.fn()
    render(<RewriteConfirm {...props} approved={false} onCancel={onCancel} onConfirm={onConfirm} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(onCancel).toHaveBeenCalledTimes(2)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('Rewrite confirms, with the cost on the button', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined)
    render(<RewriteConfirm {...props} approved={false} onCancel={() => {}} onConfirm={onConfirm} />)
    fireEvent.click(screen.getByRole('button', { name: /Rewrite · 2 credits/ }))
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1))
  })

  it('warns that an approved section loses its approval', () => {
    render(<RewriteConfirm {...props} approved onCancel={() => {}} onConfirm={() => {}} />)
    expect(screen.getByRole('dialog').textContent).toContain('approve it again')
  })

  it('shortens a long text in the preview', () => {
    render(<RewriteConfirm {...props} text={'word '.repeat(1000)} approved={false} onCancel={() => {}} onConfirm={() => {}} />)
    const shown = screen.getByTestId('rewrite-before').textContent ?? ''
    expect(shown.length).toBeLessThan(1600)
    expect(shown.endsWith('…')).toBe(true)
  })
})
