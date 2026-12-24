// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { WorkspaceContextRail } from './WorkspaceContextRail'
import { makeDetail } from './testFixtures'

afterEach(cleanup)

describe('WorkspaceContextRail protocol lock', () => {
  it('offers Lock protocol only when records exist and the protocol is unlocked, and asks before locking', async () => {
    const onLock = vi.fn().mockResolvedValue(undefined)
    const detail = makeDetail({ paperCount: 98 })
    render(<WorkspaceContextRail detail={detail} onEditFilters={() => {}} onLockProtocol={onLock} />)
    expect(screen.queryByText(/Protocol not locked/)).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /lock protocol/i }))
    expect(onLock).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole('button', { name: /lock protocol/i })[0])
    await waitFor(() => expect(onLock).toHaveBeenCalledTimes(1))
  })

  it('has no lock button before any records exist', () => {
    render(<WorkspaceContextRail detail={makeDetail({ paperCount: 0 })} onEditFilters={() => {}} onLockProtocol={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /lock protocol/i })).toBeNull()
  })

  it('shows the lock date, not a button, once locked, and labels sources/filters as View instead of Edit', () => {
    const d = makeDetail({ paperCount: 5 })
    d.protocol = { ...d.protocol, lockedAt: '2026-11-20T00:00:00Z' }
    render(<WorkspaceContextRail detail={d} onEditFilters={() => {}} onLockProtocol={vi.fn()} />)
    expect(screen.queryByText(/Locked on/)).not.toBeNull()
    expect(screen.queryByRole('button', { name: /lock protocol/i })).toBeNull()
    expect(screen.getByRole('button', { name: /view sources and filters/i })).not.toBeNull()
    expect(screen.queryByRole('button', { name: /edit sources and filters/i })).toBeNull()
  })
})
