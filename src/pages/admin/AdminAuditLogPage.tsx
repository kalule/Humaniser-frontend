import { useState } from 'react'
import { Link } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { adminApi } from '../../api/admin'
import { Badge } from '../../components/ui/Badge'
import { AdminShell } from '../../components/admin/AdminShell'
import { Pagination } from '../../components/admin/Pagination'
import { AdminDataTable, type AdminColumn } from '../../components/admin/table/AdminDataTable'
import {
  AdminDetailDrawer, AdminFilterBar, AdminListHeader, AdminListToolbar, CopyButton, DetailList, ExportPageCsv, FilterChip, FilterSelect,
  ResultCount,
} from '../../components/admin/table/AdminListParts'
import { useTableUrlState } from '../../hooks/useTableUrlState'
import { formatDateTime, isGuid, prettyDetails, summariseDetails } from '../../lib/adminTable'
import type { AuditLogEntry } from '../../types/admin'

const PAGE_SIZE = 25
const FILTERS = ['adminUserId', 'action'] as const

/** Every action the API writes today (AdminController). The server matches the action exactly. */
const ACTION_OPTIONS = [
  { value: 'RoleChanged', label: 'Role changed' },
  { value: 'StatusChanged', label: 'Account status changed' },
  { value: 'PlanOverridden', label: 'Plan overridden' },
  { value: 'UsageReset', label: 'Usage reset' },
  { value: 'PlanUpdated', label: 'Plan definition edited' },
]

function target(entry: AuditLogEntry) {
  if (!entry.targetId) return entry.targetType
  const short = `${entry.targetType} #${entry.targetId.slice(0, 8)}`
  return entry.targetType === 'User' ? (
    <Link to={`/admin/users/${entry.targetId}`} className="hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary rounded-sm">
      {short}
    </Link>
  ) : (
    short
  )
}

const COLUMNS: AdminColumn<AuditLogEntry>[] = [
  { id: 'when', header: 'When', cell: (e) => <span className="text-muted whitespace-nowrap tabular-nums">{formatDateTime(e.createdAt)}</span>, csv: (e) => e.createdAt },
  { id: 'admin', header: 'Admin', cell: (e) => <span className="text-text-main">{e.adminEmail ?? e.adminUserId}</span>, csv: (e) => e.adminEmail ?? e.adminUserId },
  { id: 'action', header: 'Action', cell: (e) => <Badge variant="tone">{e.action}</Badge>, csv: (e) => e.action },
  { id: 'target', header: 'Target', cell: (e) => <span className="text-muted whitespace-nowrap">{target(e)}</span>, csv: (e) => (e.targetId ? `${e.targetType} ${e.targetId}` : e.targetType) },
  {
    id: 'details',
    header: 'Details',
    cell: (e) => <span className="block text-xs text-muted font-mono max-w-[320px] truncate" title={summariseDetails(e.details)}>{summariseDetails(e.details) || '—'}</span>,
    csv: (e) => e.details ?? '',
  },
]

export function AdminAuditLogPage() {
  const { page, filters, setPage, setFilter, clearFilters, activeCount } = useTableUrlState(FILTERS)
  const [selected, setSelected] = useState<AuditLogEntry | null>(null)
  const adminUserId = isGuid(filters.adminUserId) ? filters.adminUserId : ''

  const params = { page, pageSize: PAGE_SIZE, adminUserId: adminUserId || undefined, action: filters.action || undefined }
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['admin-audit-log', params],
    queryFn: () => adminApi.getAuditLog(params).then((r) => r.data),
    placeholderData: keepPreviousData,
  })
  const rows = data?.items ?? []
  // Every row matches the admin filter, so any row names that admin; no extra request needed.
  const adminLabel = rows.find((r) => r.adminUserId === adminUserId)?.adminEmail ?? `${adminUserId.slice(0, 8)}…`

  return (
    <AdminShell>
      <div className="space-y-4">
        <AdminListHeader
          title="Audit Log"
          description="Read-only record of sensitive admin actions, newest first: role and account status changes, plan overrides, usage resets and plan edits. Open a row to see its full details."
        />

        <AdminFilterBar activeCount={activeCount} onClear={clearFilters}>
          <FilterSelect label="Action" value={filters.action} onChange={(v) => setFilter('action', v)} options={ACTION_OPTIONS} allLabel="All actions" />
          {adminUserId ? (
            <FilterChip label="Admin" value={adminLabel} onRemove={() => setFilter('adminUserId', null)} />
          ) : (
            <p className="text-xs text-muted pb-2.5">To see one admin’s actions, open one of their entries.</p>
          )}
        </AdminFilterBar>

        <AdminListToolbar>
          <ResultCount page={page} pageSize={PAGE_SIZE} shown={rows.length} total={data?.total} noun="entries" loading={isLoading} />
          <ExportPageCsv columns={COLUMNS} rows={rows} filename={`audit-log-page-${page}.csv`} />
        </AdminListToolbar>

        <AdminDataTable
          caption="Admin audit log, newest first"
          noun="the audit log"
          columns={COLUMNS}
          rows={data?.items}
          rowKey={(e) => e.id}
          isLoading={isLoading}
          isFetching={isFetching}
          error={error}
          onRetry={() => refetch()}
          emptyMessage={activeCount > 0 ? 'No entries match these filters.' : 'No admin actions recorded yet.'}
          onRowOpen={setSelected}
        />

        {data && <Pagination page={data.page} totalPages={data.totalPages} onPageChange={setPage} />}
      </div>

      <AdminDetailDrawer open={selected !== null} title="Audit entry" onClose={() => setSelected(null)}>
        {selected && (
          <div className="space-y-4">
            <DetailList
              items={[
                { label: 'When', value: formatDateTime(selected.createdAt) },
                { label: 'Admin', value: selected.adminEmail ?? selected.adminUserId },
                { label: 'Action', value: selected.action },
                { label: 'Target type', value: selected.targetType },
                {
                  label: 'Target ID',
                  value: selected.targetId && (
                    <span className="inline-flex items-center gap-1">
                      <span className="font-mono text-xs break-all">{selected.targetId}</span>
                      <CopyButton value={selected.targetId} label="Target ID" />
                    </span>
                  ),
                },
              ]}
            />
            <div>
              <h3 className="text-xs text-muted mb-1.5">Details</h3>
              {selected.details ? (
                <pre className="text-xs font-mono text-text-main bg-black/30 border border-border rounded-md p-3 overflow-x-auto whitespace-pre-wrap break-words">
                  {prettyDetails(selected.details)}
                </pre>
              ) : (
                <p className="text-sm text-muted">No details recorded.</p>
              )}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs font-medium">
              {adminUserId !== selected.adminUserId && (
                <button
                  type="button"
                  onClick={() => {
                    setFilter('adminUserId', selected.adminUserId)
                    setSelected(null)
                  }}
                  className="text-primary hover:underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary rounded-sm"
                >
                  Show only this admin’s actions
                </button>
              )}
              {selected.targetType === 'User' && selected.targetId && (
                <Link to={`/admin/users/${selected.targetId}`} className="text-primary hover:underline underline-offset-2">
                  Open target user
                </Link>
              )}
            </div>
          </div>
        )}
      </AdminDetailDrawer>
    </AdminShell>
  )
}

export default AdminAuditLogPage
