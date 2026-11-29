// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ExportButton } from './ExportButton'
import { exportSummary } from '../../lib/exportSummary'

afterEach(cleanup)

const draft = exportSummary({ thesis: false, setupConfirmed: 3, setupTotal: 5, chaptersApproved: 4, chaptersTotal: 26 })
const complete = exportSummary({ thesis: false, setupConfirmed: 5, setupTotal: 5, chaptersApproved: 26, chaptersTotal: 26 })

describe('ExportButton', () => {
  it('is labelled as a draft, and the note describes the button, while the document is incomplete', () => {
    render(<ExportButton summary={draft} exporting={false} onExport={() => {}} />)
    const button = screen.getByRole('button', { name: 'Export draft .docx' })
    const note = document.getElementById(button.getAttribute('aria-describedby')!)!
    expect(note.textContent).toContain('4 of 26 chapters are approved')
    expect(note.hidden).toBe(true)
    fireEvent.focus(button)
    expect(note.hidden).toBe(false)
    fireEvent.keyDown(button, { key: 'Escape' })
    expect(note.hidden).toBe(true)
  })

  it('is a plain Export .docx with no note once the document is complete', () => {
    render(<ExportButton summary={complete} exporting={false} onExport={() => {}} />)
    const button = screen.getByRole('button', { name: 'Export .docx' })
    expect(button.getAttribute('aria-describedby')).toBeNull()
    expect(screen.queryByRole('tooltip', { hidden: true })).toBeNull()
  })

  it('exports on click and is disabled while exporting', () => {
    const onExport = vi.fn()
    const { rerender } = render(<ExportButton summary={draft} exporting={false} onExport={onExport} />)
    fireEvent.click(screen.getByRole('button'))
    expect(onExport).toHaveBeenCalledTimes(1)
    rerender(<ExportButton summary={draft} exporting onExport={onExport} />)
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true)
  })
})
