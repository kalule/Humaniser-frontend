import { useState } from 'react'
import { Link } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { adminApi } from '../../api/admin'
import { Badge } from '../../components/ui/Badge'
import { AdminShell } from '../../components/admin/AdminShell'
import { Pagination } from '../../components/admin/Pagination'
import { AdminDataTable, type AdminColumn } from '../../components/admin/table/AdminDataTable'
import {
  AdminDetailDrawer, AdminFilterBar, AdminListHeader, AdminListToolbar, CopyButton, DetailList, ExportPageCsv, FilterSelect, ResultCount,
} from '../../components/admin/table/AdminListParts'
import { useTableUrlState } from '../../hooks/useTableUrlState'
import { EXPIRING_SOON_DAYS, formatDateTime, subscriptionPeriodFlag } from '../../lib/adminTable'
import { formatDate } from '../../lib/utils'
import type { AdminSubscription } from '../../types/admin'

const PAGE_SIZE = 20
const FILTERS = ['status', 'plan'] as const

const STATUS_OPTIONS = [
  { value: 'Active', label: 'Active' },
  { value: 'Cancelled', label: 'Cancelled' },
  { value: 'PastDue', label: 'Past due' },
  { value: 'Trialing', label: 'Trialing' },
]
const PLAN_OPTIONS = ['Pro', 'Unlimited'].map((p) => ({ value: p, label: p }))

function PlanBadge({ plan }: { plan: string }) {
  const variant = plan === 'Pro' ? 'plan-pro' : plan === 'Unlimited' ? 'plan-unlimited' : ('plan-free' as const)
  return <Badge variant={variant}>{plan}</Badge>
}

function PeriodEnd({ sub }: { sub: AdminSubscription }) {
  const flag = subscriptionPeriodFlag(sub)
  return (
    <div className="space-y-1">
      <span className={flag?.kind === 'expired' ? 'font-medium text-red-300 whitespace-nowrap' : 'font-medium text-text-main whitespace-nowrap'}>
        {formatDate(sub.currentPeriodEnd)}
      </span>
      {flag && (
        <div>
          <Badge variant={flag.kind === 'expired' ? 'error' : flag.kind === 'ending' ? 'warning' : 'default'}>{flag.label}</Badge>
        </div>
      )}
    </div>
  )
}

const COLUMNS: AdminColumn<AdminSubscription>[] = [
  {
    id: 'user',
    header: 'User',
    cell: (s) => (
      <Link to={`/admin/users/${s.userId}`} className="text-text-main hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary rounded-sm">
        {s.userEmail ?? s.userId}
      </Link>
    ),
    csv: (s) => s.userEmail ?? s.userId,
  },
  { id: 'plan', header: 'Plan', cell: (s) => <PlanBadge plan={s.plan} />, csv: (s) => s.plan },
  {
    id: 'status',
    header: 'Status',
    cell: (s) => <Badge variant={s.status === 'Active' ? 'success' : s.status === 'Cancelled' ? 'error' : 'warning'}>{s.status}</Badge>,
    csv: (s) => s.status,
  },
  { id: 'provider', header: 'Provider', cell: (s) => <Badge variant="tone">{s.provider}</Badge>, csv: (s) => s.provider },
  { id: 'start', header: 'Period start', cell: (s) => <span className="text-muted whitespace-nowrap">{formatDate(s.currentPeriodStart)}</span>, csv: (s) => s.currentPeriodStart },
  { id: 'end', header: 'Period end', cell: (s) => <PeriodEnd sub={s} />, csv: (s) => s.currentPeriodEnd },
  { id: 'flag', header: 'Period flag', csvOnly: true, cell: () => null, csv: (s) => subscriptionPeriodFlag(s)?.label ?? '' },
  { id: 'renew', header: 'Auto-renew', cell: (s) => <span className="text-muted">{s.cancelAtPeriodEnd ? 'Off' : 'On'}</span>, csv: (s) => (s.cancelAtPeriodEnd ? 'Off' : 'On') },
]

export function AdminSubscriptionsPage() {
  const { page, filters, setPage, setFilter, clearFilters, activeCount } = useTableUrlState(FILTERS)
  const [selected, setSelected] = useState<AdminSubscription | null>(null)

  const params = { page, pageSize: PAGE_SIZE, status: filters.status || undefined, plan: filters.plan || undefined }
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['admin-subscriptions', params],
    queryFn: () => adminApi.getSubscriptions(params).then((r) => r.data),
    placeholderData: keepPreviousData,
  })
  const rows = data?.items ?? []

  return (
    <AdminShell>
      <div className="space-y-4">
        <AdminListHeader
          title="Subscriptions"
          description={`Newest first. Period end is flagged when it has passed on a live subscription (expired), or falls within ${EXPIRING_SOON_DAYS} days.`}
        />

        <AdminFilterBar activeCount={activeCount} onClear={clearFilters}>
          <FilterSelect label="Status" value={filters.status} onChange={(v) => setFilter('status', v)} options={STATUS_OPTIONS} allLabel="All statuses" />
          <FilterSelect label="Plan" value={filters.plan} onChange={(v) => setFilter('plan', v)} options={PLAN_OPTIONS} allLabel="All plans" />
        </AdminFilterBar>

        <AdminListToolbar>
          <ResultCount page={page} pageSize={PAGE_SIZE} shown={rows.length} total={data?.total} noun="subscriptions" loading={isLoading} />
          <ExportPageCsv columns={COLUMNS} rows={rows} filename={`subscriptions-page-${page}.csv`} />
        </AdminListToolbar>

        <AdminDataTable
          caption="Subscriptions"
          noun="subscriptions"
          columns={COLUMNS}
          rows={data?.items}
          rowKey={(s) => s.id}
          isLoading={isLoading}
          isFetching={isFetching}
          error={error}
          onRetry={() => refetch()}
          emptyMessage={activeCount > 0 ? 'No subscriptions match these filters.' : 'No subscriptions yet.'}
          onRowOpen={setSelected}
          rowClassName={(s) => (subscriptionPeriodFlag(s)?.kind === 'expired' ? 'bg-red-500/[0.05]' : undefined)}
        />

        {data && <Pagination page={data.page} totalPages={data.totalPages} onPageChange={setPage} />}
      </div>

      <AdminDetailDrawer open={selected !== null} title="Subscription details" onClose={() => setSelected(null)}>
        {selected && (
          <DetailList
            items={[
              { label: 'User', value: <Link to={`/admin/users/${selected.userId}`} className="hover:text-primary hover:underline underline-offset-2">{selected.userEmail ?? selected.userId}</Link> },
              { label: 'Plan', value: selected.plan },
              { label: 'Status', value: selected.status },
              { label: 'Provider', value: selected.provider },
              {
                label: 'Provider reference',
                value: selected.providerSubscriptionId && (
                  <span className="inline-flex items-center gap-1">
                    <span className="font-mono text-xs break-all">{selected.providerSubscriptionId}</span>
                    <CopyButton value={selected.providerSubscriptionId} label="Provider reference" />
                  </span>
                ),
              },
              { label: 'Period start', value: formatDateTime(selected.currentPeriodStart) },
              { label: 'Period end', value: <PeriodEnd sub={selected} /> },
              { label: 'Auto-renew', value: selected.cancelAtPeriodEnd ? 'Off (cancels at period end)' : 'On' },
              { label: 'Created', value: formatDateTime(selected.createdAt) },
            ]}
          />
        )}
      </AdminDetailDrawer>
    </AdminShell>
  )
}

export default AdminSubscriptionsPage
