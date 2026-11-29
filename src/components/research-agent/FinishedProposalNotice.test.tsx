// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

afterEach(cleanup)
import { FinishedProposalNotice } from './FinishedProposalNotice'

const s = (code: string, status: string) => ({ code, label: `${code} Name`, status })

describe('FinishedProposalNotice', () => {
  it('renders nothing when no dependent section is approved', () => {
    const { container } = render(<FinishedProposalNotice sections={[s('5.5', 'Draft'), s('5.7', 'NotStarted')]} />)
    expect(container.firstChild).toBeNull()
  })

  it('shows the count and names of approved sections', () => {
    render(<FinishedProposalNotice sections={[s('5.5', 'Approved'), s('5.7', 'Approved'), s('5.9', 'Draft')]} />)
    expect(screen.getByRole('note').textContent).toContain('Changing this marks 2 sections as Review needed. Nothing is rewritten automatically.')
    expect(screen.getByRole('note').textContent).toContain('5.5 Name, 5.7 Name')
  })

  it('uses the singular for one section', () => {
    render(<FinishedProposalNotice sections={[s('5.5', 'Approved')]} />)
    expect(screen.getByRole('note').textContent).toContain('marks 1 section as Review needed')
  })
})
