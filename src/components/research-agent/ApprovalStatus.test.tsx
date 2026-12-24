// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ApprovalStatus } from './ApprovalStatus'

afterEach(cleanup)

describe('while an approval is being saved (PS-28)', () => {
  it('says so and cannot be pressed again', () => {
    render(<ApprovalStatus state="not_approved" onApprove={() => {}} approving />)
    expect((screen.getByRole('button', { name: /Approving/ }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('ApprovalStatus', () => {
  it('shows Approved as a status badge, not a button', () => {
    render(<ApprovalStatus state="approved" onApprove={() => {}} />)
    expect(screen.getByRole('status').textContent).toContain('Approved')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('shows Edited since approval in words, with a Re-approve button', () => {
    const onApprove = vi.fn()
    render(<ApprovalStatus state="edited_since_approval" onApprove={onApprove} />)
    expect(screen.getByRole('status').textContent).toContain('Edited since approval')
    fireEvent.click(screen.getByRole('button', { name: /Re-approve/ }))
    expect(onApprove).toHaveBeenCalledTimes(1)
  })

  it('offers Approve section for a section that is not approved', () => {
    const onApprove = vi.fn()
    render(<ApprovalStatus state="not_approved" onApprove={onApprove} />)
    fireEvent.click(screen.getByRole('button', { name: /Approve section/ }))
    expect(onApprove).toHaveBeenCalled()
  })

  it('offers Re-approve on an approved section that still has open issues', () => {
    render(<ApprovalStatus state="approved" hasOpenFlags onApprove={() => {}} />)
    expect(screen.getByRole('button', { name: /Re-approve/ })).toBeTruthy()
  })
it('disables approval while the section is still being improved', () => {
    const onApprove = vi.fn()
    render(<ApprovalStatus state="not_approved" improving onApprove={onApprove} />)
    const button = screen.getByRole('button', { name: /Improving/ }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    fireEvent.click(button)
    expect(onApprove).not.toHaveBeenCalled()
  })

  it('still shows a finished approval as Approved while improving', () => {
    render(<ApprovalStatus state="approved" improving onApprove={() => {}} />)
    expect(screen.getByRole('status').textContent).toContain('Approved')
  })
})