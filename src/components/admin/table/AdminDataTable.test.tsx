// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { AdminPayment, PagedResult } from '../../../types/admin'
import { AdminDataTable, type AdminColumn } from './AdminDataTable'

vi.mock('../../../api/admin', () => ({
  adminApi: {
    getPayments: vi.fn(),
    getUserDetail: vi.fn(),
  },
}))

import { adminApi } from '../../../api/admin'
import { AdminPaymentsPage } from '../../../pages/admin/AdminPaymentsPage'

const getPayments = vi.mocked(adminApi.getPayments)

const payment = (o: Partial<AdminPayment> = {}): AdminPayment => ({
  id: 'p1', userId: '11111111-1111-1111-1111-111111111111', userEmail: 'ana@example.com', provider: 'Mock', providerPaymentId: 'pi_123',
  amount: 1234.5, currency: 'GBP', status: 'Succeeded', createdAt: new Date().toISOString(), ...o,
})

const paged = (items: AdminPayment[], total = items.length): { data: PagedResult<AdminPayment> } => ({
  data: { items, total, page: 1, pageSize: 20, totalPages: Math.max(1, Math.ceil(total / 20)), hasNextPage: false, hasPreviousPage: false },
})

function LocationProbe() {
  const loc = useLocation()
  return <output data-testid="location">{loc.search}</output>
}

function renderPayments(url = '/admin/payments') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <AdminPaymentsPage />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  getPayments.mockReset()
  vi.mocked(adminApi.getUserDetail).mockReset()
})
afterEach(cleanup)

describe('URL-synced filters', () => {
  it('reads page and filters from the URL on load', async () => {
    getPayments.mockResolvedValue(paged([payment()], 45) as never)
    renderPayments('/admin/payments?status=Failed&page=2')
    await waitFor(() => expect(getPayments).toHaveBeenCalled())
    expect(getPayments.mock.calls[0][0]).toMatchObject({ page: 2, status: 'Failed' })
    expect((screen.getByLabelText('Status') as HTMLSelectElement).value).toBe('Failed')
  })

  it('writes a filter change to the URL and goes back to page 1', async () => {
    getPayments.mockResolvedValue(paged([payment()], 45) as never)
    renderPayments('/admin/payments?status=Failed&page=2')
    await screen.findByText('pi_123')
    await userEvent.selectOptions(screen.getByLabelText('Status'), 'Pending')
    expect(screen.getByTestId('location').textContent).toBe('?status=Pending')
    await waitFor(() => expect(getPayments.mock.lastCall?.[0]).toMatchObject({ page: 1, status: 'Pending' }))
  })

  it('sends the date range as whole local days', async () => {
    getPayments.mockResolvedValue(paged([]) as never)
    renderPayments('/admin/payments')
    await screen.findByText('No payments yet.')
    fireEvent.change(screen.getByLabelText('Created from'), { target: { value: '2026-11-01' } })
    fireEvent.change(screen.getByLabelText('to'), { target: { value: '2026-11-30' } })
    expect(screen.getByTestId('location').textContent).toBe('?from=2026-11-01&to=2026-11-30')
    await waitFor(() => {
      const p = getPayments.mock.lastCall?.[0]
      expect(new Date(p!.from!).getHours()).toBe(0)
      expect(new Date(p!.to!).getHours()).toBe(23)
    })
  })

  it('ignores a user id in the URL that is not a Guid, rather than sending a request the API rejects', async () => {
    getPayments.mockResolvedValue(paged([]) as never)
    renderPayments('/admin/payments?userId=not-a-guid')
    await waitFor(() => expect(getPayments).toHaveBeenCalled())
    expect(getPayments.mock.calls[0][0].userId).toBeUndefined()
  })
})

describe('payments rows', () => {
  it('flags a payment pending for more than 24 hours', async () => {
    const created = new Date(Date.now() - 30 * 3_600_000).toISOString()
    getPayments.mockResolvedValue(paged([payment({ status: 'Pending', createdAt: created })]) as never)
    renderPayments()
    expect(await screen.findByText('Pending over 24 h (30 h)')).toBeTruthy()
  })

  it('does not flag a recent pending payment', async () => {
    const created = new Date(Date.now() - 2 * 3_600_000).toISOString()
    getPayments.mockResolvedValue(paged([payment({ status: 'Pending', createdAt: created })]) as never)
    renderPayments()
    expect(await screen.findByText('Pending 2 h')).toBeTruthy()
    expect(screen.queryByText(/over 24 h/)).toBeNull()
  })

  it('shows the amount right-aligned, provider without a prefix, and the count from the server total', async () => {
    getPayments.mockResolvedValue(paged([payment()], 132) as never)
    renderPayments()
    const amount = await screen.findByText('GBP 1,234.50')
    expect(amount.closest('td')!.className).toContain('text-right')
    expect(amount.closest('td')!.className).toContain('tabular-nums')
    expect(screen.queryByText(/Provider:/)).toBeNull()
    expect(screen.getByText('Showing 1–1 of 132 payments').getAttribute('aria-live')).toBe('polite')
  })
})

describe('states', () => {
  const cols: AdminColumn<{ id: string; name: string }>[] = [{ id: 'name', header: 'Name', cell: (r) => r.name }]

  it('shows a skeleton while loading', () => {
    render(<AdminDataTable caption="Things" noun="things" columns={cols} rows={undefined} rowKey={(r) => r.id} isLoading emptyMessage="None" skeletonRows={3} />)
    expect(screen.getAllByTestId('admin-table-skeleton')).toHaveLength(3)
  })

  it('shows the empty message', () => {
    render(<AdminDataTable caption="Things" noun="things" columns={cols} rows={[]} rowKey={(r) => r.id} isLoading={false} emptyMessage="Nothing here." />)
    expect(screen.getByText('Nothing here.')).toBeTruthy()
  })

  it('has real table semantics', () => {
    render(<AdminDataTable caption="Things" noun="things" columns={cols} rows={[{ id: '1', name: 'A' }]} rowKey={(r) => r.id} isLoading={false} emptyMessage="" />)
    expect(screen.getByRole('table', { name: 'Things' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Name' }).getAttribute('scope')).toBe('col')
  })

  it('shows the error with a working retry on the page', async () => {
    getPayments.mockRejectedValueOnce(new Error('Server unavailable'))
    renderPayments()
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Could not load payments.')
    expect(alert.textContent).toContain('Server unavailable')
    getPayments.mockResolvedValue(paged([payment()]) as never)
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('pi_123')).toBeTruthy()
  })
})

describe('detail drawer', () => {
  it('opens from the keyboard, traps focus, closes on Escape and returns focus to the row', async () => {
    getPayments.mockResolvedValue(paged([payment()]) as never)
    renderPayments()
    const row = (await screen.findByText('pi_123')).closest('tr')!
    row.focus()
    fireEvent.keyDown(row, { key: 'Enter' })

    const dialog = screen.getByRole('dialog', { name: 'Payment details' })
    const close = within(dialog).getByRole('button', { name: 'Close details' })
    expect(document.activeElement).toBe(close)

    // Shift+Tab from the first control wraps to the last one inside the drawer.
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(dialog.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).not.toBe(close)
    // Tab from the last control wraps back to the first.
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(close)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(row)
  })

  it('does not open when a link or button inside the row is clicked', async () => {
    getPayments.mockResolvedValue(paged([payment()]) as never)
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } })
    renderPayments()
    await userEvent.click(await screen.findByRole('button', { name: 'Copy reference' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('pi_123')
  })

  it('filters to one user from the drawer, through the URL', async () => {
    getPayments.mockResolvedValue(paged([payment()]) as never)
    vi.mocked(adminApi.getUserDetail).mockResolvedValue({ data: { email: 'ana@example.com' } } as never)
    renderPayments('/admin/payments?page=2')
    await userEvent.click(await screen.findByText('pi_123'))
    await userEvent.click(screen.getByRole('button', { name: 'Show only this user’s payments' }))
    expect(screen.getByTestId('location').textContent).toBe('?userId=11111111-1111-1111-1111-111111111111')
    expect(await screen.findByRole('button', { name: 'Remove user filter' })).toBeTruthy()
  })
})
