// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ApprovalStatus } from './ApprovalStatus'

afterEach(cleanup)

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
})
