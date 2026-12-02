import { useState } from 'react'
import { Link } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { adminApi } from '../../api/admin'
import { Badge } from '../../components/ui/Badge'
import { AdminShell } from '../../components/admin/AdminShell'
import { Pagination } from '../../components/admin/Pagination'
import { AdminDataTable, type AdminColumn } from '../../components/admin/table/AdminDataTable'
import {
  AdminDetailDrawer, AdminFilterBar, AdminListHeader, AdminListToolbar, CopyButton, DetailList, ExportPageCsv, FilterChip, FilterDateRange,
  FilterSelect, ResultCount,
} from '../../components/admin/table/AdminListParts'
import { useTableUrlState } from '../../hooks/useTableUrlState'
import { dayBoundIso, formatDateTime, formatMoney, isGuid, pendingAge } from '../../lib/adminTable'
import type { AdminPayment } from '../../types/admin'

const PAGE_SIZE = 20
const FILTERS = ['status', 'from', 'to', 'userId'] as const

const STATUS_OPTIONS = ['Succeeded', 'Failed', 'Pending', 'Cancelled'].map((s) => ({ value: s, label: s }))

function statusVariant(status: string) {
  return status === 'Succeeded' ? 'success' : status === 'Failed' ? 'error' : status === 'Pending' ? 'warning' : 'default'
}

function PaymentStatus({ payment }: { payment: AdminPayment }) {
  const age = pendingAge(payment)
  return (
    <div className="space-y-1">
      <Badge variant={statusVariant(payment.status)}>{payment.status}</Badge>
      {age && (
        <p className={age.stale ? 'text-[11px] font-medium text-amber-400' : 'text-[11px] text-muted'}>
          {age.stale ? `Pending over 24 h (${age.label})` : `Pending ${age.label}`}
        </p>
      )}
      {payment.failureReason && <p className="text-[11px] text-muted max-w-[260px]">{payment.failureReason}</p>}
    </div>
  )
}

const COLUMNS: AdminColumn<AdminPayment>[] = [
  {
    id: 'reference',
    header: 'Reference',
    cell: (p) => (
      <div className="flex items-center gap-1">
        <span className="font-mono text-xs text-text-main truncate max-w-[160px]" title={p.providerPaymentId}>
          {p.providerPaymentId || '—'}
        </span>
        {p.providerPaymentId && <CopyButton value={p.providerPaymentId} label="Reference" />}
      </div>
    ),
    csv: (p) => p.providerPaymentId,
  },
  {
    id: 'user',
    header: 'User',
    cell: (p) => (
      <Link to={`/admin/users/${p.userId}`} className="text-text-main hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary rounded-sm">
        {p.userEmail ?? p.userId}
      </Link>
    ),
    csv: (p) => p.userEmail ?? p.userId,
  },
  { id: 'amount', header: 'Amount', numeric: true, cell: (p) => <span className="text-text-main">{formatMoney(p.amount, p.currency)}</span>, csv: (p) => p.amount.toFixed(2) },
  { id: 'currency', header: 'Currency', csvOnly: true, cell: () => null, csv: (p) => p.currency },
  { id: 'status', header: 'Status', cell: (p) => <PaymentStatus payment={p} />, csv: (p) => p.status },
  { id: 'failureReason', header: 'Failure reason', csvOnly: true, cell: () => null, csv: (p) => p.failureReason ?? '' },
  { id: 'provider', header: 'Provider', cell: (p) => <Badge variant="tone">{p.provider}</Badge>, csv: (p) => p.provider },
  {
    id: 'created',
    header: 'Created',
    cell: (p) => <span className="text-muted whitespace-nowrap tabular-nums">{formatDateTime(p.createdAt)}</span>,
    csv: (p) => p.createdAt,
  },
]

export function AdminPaymentsPage() {
  const { page, filters, setPage, setFilter, setFilters, clearFilters, activeCount } = useTableUrlState(FILTERS)
  const [selected, setSelected] = useState<AdminPayment | null>(null)
  const userId = isGuid(filters.userId) ? filters.userId : ''

  const params = {
    page,
    pageSize: PAGE_SIZE,
    status: filters.status || undefined,
    userId: userId || undefined,
    from: dayBoundIso(filters.from, 'start'),
    to: dayBoundIso(filters.to, 'end'),
  }
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['admin-payments', params],
    queryFn: () => adminApi.getPayments(params).then((r) => r.data),
    placeholderData: keepPreviousData,
  })

  // The chip names the user; the API only takes an id, so look the email up once.
  const { data: filterUser } = useQuery({
    queryKey: ['admin-user', userId],
    queryFn: () => adminApi.getUserDetail(userId).then((r) => r.data),
    enabled: userId !== '',
    staleTime: 5 * 60_000,
  })

  const rows = data?.items ?? []

  return (
    <AdminShell>
      <div className="space-y-4">
        <AdminListHeader title="Payments" description="Newest first. Dates and times are in your time zone." />

        <AdminFilterBar activeCount={activeCount} onClear={clearFilters}>
          <FilterSelect label="Status" value={filters.status} onChange={(v) => setFilter('status', v)} options={STATUS_OPTIONS} allLabel="All statuses" />
          <FilterDateRange label="Created" from={filters.from} to={filters.to} onChange={(from, to) => setFilters({ from, to })} />
          {userId && <FilterChip label="User" value={filterUser?.email ?? `${userId.slice(0, 8)}…`} onRemove={() => setFilter('userId', null)} />}
        </AdminFilterBar>

        <AdminListToolbar>
          <ResultCount page={page} pageSize={PAGE_SIZE} shown={rows.length} total={data?.total} noun="payments" loading={isLoading} />
          <ExportPageCsv columns={COLUMNS} rows={rows} filename={`payments-page-${page}.csv`} />
        </AdminListToolbar>

        <AdminDataTable
          caption="Payments"
          noun="payments"
          columns={COLUMNS}
          rows={data?.items}
          rowKey={(p) => p.id}
          isLoading={isLoading}
          isFetching={isFetching}
          error={error}
          onRetry={() => refetch()}
          emptyMessage={activeCount > 0 ? 'No payments match these filters.' : 'No payments yet.'}
          onRowOpen={setSelected}
          rowClassName={(p) => (pendingAge(p)?.stale ? 'bg-amber-500/[0.05]' : undefined)}
        />

        {data && <Pagination page={data.page} totalPages={data.totalPages} onPageChange={setPage} />}
      </div>

      <AdminDetailDrawer open={selected !== null} title="Payment details" onClose={() => setSelected(null)}>
        {selected && (
          <div className="space-y-4">
            <DetailList
              items={[
                {
                  label: 'Reference',
                  value: selected.providerPaymentId && (
                    <span className="inline-flex items-center gap-1">
                      <span className="font-mono text-xs break-all">{selected.providerPaymentId}</span>
                      <CopyButton value={selected.providerPaymentId} label="Reference" />
                    </span>
                  ),
                },
                { label: 'User', value: <Link to={`/admin/users/${selected.userId}`} className="hover:text-primary underline-offset-2 hover:underline">{selected.userEmail ?? selected.userId}</Link> },
                { label: 'Amount', value: <span className="tabular-nums">{formatMoney(selected.amount, selected.currency)}</span> },
                { label: 'Status', value: <PaymentStatus payment={selected} /> },
                { label: 'Failure reason', value: selected.failureReason },
                { label: 'Provider', value: selected.provider },
                { label: 'Created', value: formatDateTime(selected.createdAt) },
                { label: 'Payment ID', value: <span className="font-mono text-xs break-all">{selected.id}</span> },
              ]}
            />
            {filters.userId !== selected.userId && (
              <button
                type="button"
                onClick={() => {
                  setFilter('userId', selected.userId)
                  setSelected(null)
                }}
                className="text-xs font-medium text-primary hover:underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary rounded-sm"
              >
                Show only this user’s payments
              </button>
            )}
          </div>
        )}
      </AdminDetailDrawer>
    </AdminShell>
  )
}

export default AdminPaymentsPage
