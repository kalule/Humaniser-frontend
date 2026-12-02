import { useState } from 'react'
import { Link } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { adminApi } from '../../api/admin'
import { Badge } from '../../components/ui/Badge'
import { AdminShell } from '../../components/admin/AdminShell'
import { Pagination } from '../../components/admin/Pagination'
import { AdminDataTable, type AdminColumn } from '../../components/admin/table/AdminDataTable'
import {
  AdminDetailDrawer, AdminFilterBar, AdminListHeader, AdminListToolbar, CopyButton, DetailList, ExportPageCsv, FilterSearch, FilterSelect,
  ResultCount,
} from '../../components/admin/table/AdminListParts'
import { useTableUrlState } from '../../hooks/useTableUrlState'
import { formatDateTime } from '../../lib/adminTable'
import { formatDate, formatNumber } from '../../lib/utils'
import type { AdminUserListItem } from '../../types/admin'

const PAGE_SIZE = 20
// The users endpoint filters on search and plan only. Role, status and dates are not server filters yet (backend v2).
const FILTERS = ['search', 'plan'] as const
const PLAN_OPTIONS = ['Free', 'Pro', 'Unlimited'].map((p) => ({ value: p, label: p }))

function PlanBadge({ plan }: { plan: string }) {
  const variant = plan === 'Pro' ? 'plan-pro' : plan === 'Unlimited' ? 'plan-unlimited' : ('plan-free' as const)
  return <Badge variant={variant}>{plan}</Badge>
}

function StatusBadge({ status }: { status: string }) {
  return <Badge variant={status === 'Active' ? 'success' : 'error'}>{status}</Badge>
}

const COLUMNS: AdminColumn<AdminUserListItem>[] = [
  {
    id: 'email',
    header: 'Email',
    cell: (u) => (
      <>
        <Link to={`/admin/users/${u.id}`} className="font-medium text-text-main hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary rounded-sm">
          {u.email}
        </Link>
        {u.name && <p className="text-xs text-muted">{u.name}</p>}
      </>
    ),
    csv: (u) => u.email,
  },
  { id: 'name', header: 'Name', csvOnly: true, cell: () => null, csv: (u) => u.name ?? '' },
  { id: 'role', header: 'Role', cell: (u) => <Badge variant={u.role === 'Admin' ? 'plan-unlimited' : 'default'}>{u.role}</Badge>, csv: (u) => u.role },
  { id: 'status', header: 'Status', cell: (u) => <StatusBadge status={u.accountStatus} />, csv: (u) => u.accountStatus },
  { id: 'plan', header: 'Plan', cell: (u) => <PlanBadge plan={u.plan} />, csv: (u) => u.plan },
  { id: 'subscription', header: 'Subscription', cell: (u) => <span className="text-muted">{u.subscriptionStatus ?? '—'}</span>, csv: (u) => u.subscriptionStatus ?? '' },
  { id: 'words', header: 'Words used', numeric: true, cell: (u) => <span className="text-muted">{formatNumber(u.wordsUsed)}</span>, csv: (u) => u.wordsUsed },
  { id: 'joined', header: 'Joined', cell: (u) => <span className="text-muted whitespace-nowrap">{formatDate(u.createdAt)}</span>, csv: (u) => u.createdAt },
]

export function AdminUsersPage() {
  const { page, filters, setPage, setFilter, clearFilters, activeCount } = useTableUrlState(FILTERS)
  const [selected, setSelected] = useState<AdminUserListItem | null>(null)

  const params = { page, pageSize: PAGE_SIZE, search: filters.search || undefined, plan: filters.plan || undefined }
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['admin-users', params],
    queryFn: () => adminApi.getUsers(params).then((r) => r.data),
    placeholderData: keepPreviousData,
  })
  const rows = data?.items ?? []

  return (
    <AdminShell>
      <div className="space-y-4">
        <AdminListHeader title="Users" description="Newest first." />

        <AdminFilterBar activeCount={activeCount} onClear={clearFilters}>
          <FilterSearch label="Search" value={filters.search} onSearch={(v) => setFilter('search', v)} placeholder="Email or name" />
          <FilterSelect label="Plan" value={filters.plan} onChange={(v) => setFilter('plan', v)} options={PLAN_OPTIONS} allLabel="All plans" />
        </AdminFilterBar>

        <AdminListToolbar>
          <ResultCount page={page} pageSize={PAGE_SIZE} shown={rows.length} total={data?.total} noun="users" loading={isLoading} />
          <ExportPageCsv columns={COLUMNS} rows={rows} filename={`users-page-${page}.csv`} />
        </AdminListToolbar>

        <AdminDataTable
          caption="Users"
          noun="users"
          columns={COLUMNS}
          rows={data?.items}
          rowKey={(u) => u.id}
          isLoading={isLoading}
          isFetching={isFetching}
          error={error}
          onRetry={() => refetch()}
          emptyMessage={activeCount > 0 ? 'No users match these filters.' : 'No users yet.'}
          onRowOpen={setSelected}
        />

        {data && <Pagination page={data.page} totalPages={data.totalPages} onPageChange={setPage} />}
      </div>

      <AdminDetailDrawer open={selected !== null} title={selected?.email ?? 'User'} onClose={() => setSelected(null)}>
        {selected && (
          <div className="space-y-4">
            <DetailList
              items={[
                { label: 'Email', value: selected.email },
                { label: 'Name', value: selected.name },
                { label: 'Role', value: selected.role },
                { label: 'Account status', value: selected.accountStatus },
                { label: 'Email verified', value: selected.isEmailVerified ? 'Yes' : 'No' },
                { label: 'Plan', value: selected.plan },
                { label: 'Subscription', value: selected.subscriptionStatus },
                { label: 'Words used', value: <span className="tabular-nums">{formatNumber(selected.wordsUsed)} of {formatNumber(selected.wordsLimit)}</span> },
                { label: 'Last login', value: selected.lastLoginAt ? formatDateTime(selected.lastLoginAt) : 'Never' },
                { label: 'Joined', value: formatDateTime(selected.createdAt) },
                {
                  label: 'User ID',
                  value: (
                    <span className="inline-flex items-center gap-1">
                      <span className="font-mono text-xs break-all">{selected.id}</span>
                      <CopyButton value={selected.id} label="User ID" />
                    </span>
                  ),
                },
              ]}
            />
            <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs font-medium">
              <Link to={`/admin/users/${selected.id}`} className="text-primary hover:underline underline-offset-2">
                Open full profile
              </Link>
              <Link to={`/admin/payments?userId=${selected.id}`} className="text-primary hover:underline underline-offset-2">
                Their payments
              </Link>
            </div>
          </div>
        )}
      </AdminDetailDrawer>
    </AdminShell>
  )
}

export default AdminUsersPage
