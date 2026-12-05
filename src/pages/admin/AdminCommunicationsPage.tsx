import { Link, Navigate, useParams } from 'react-router-dom'
import { AdminShell } from '../../components/admin/AdminShell'
import { CommsDashboard } from '../../components/admin/communications/CommsDashboard'
import { SendEmailPanel } from '../../components/admin/communications/SendEmailPanel'
import { EmailLogsPanel } from '../../components/admin/communications/EmailLogsPanel'
import { AnnouncementsPanel } from '../../components/admin/communications/AnnouncementsPanel'
import { SettingsPanel } from '../../components/admin/communications/SettingsPanel'
import { cn } from '../../lib/utils'

const SECTIONS = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'send', label: 'Send email' },
  { key: 'logs', label: 'Email logs' },
  { key: 'announcements', label: 'Announcements' },
  { key: 'settings', label: 'Settings' },
] as const

type SectionKey = (typeof SECTIONS)[number]['key']

function isSection(v: string | undefined): v is SectionKey {
  return SECTIONS.some((s) => s.key === v)
}

export function AdminCommunicationsPage() {
  const { section } = useParams<{ section?: string }>()
  if (section !== undefined && !isSection(section)) return <Navigate to="/admin/communications" replace />
  const active: SectionKey = isSection(section) ? section : 'dashboard'

  return (
    <AdminShell>
      <div className="space-y-6">
        <nav aria-label="Communications sections" className="flex gap-1 overflow-x-auto rounded-lg border border-border bg-card p-1 w-full sm:w-fit">
          {SECTIONS.map((s) => (
            <Link
              key={s.key}
              to={s.key === 'dashboard' ? '/admin/communications' : `/admin/communications/${s.key}`}
              aria-current={active === s.key ? 'page' : undefined}
              className={cn(
                'px-3 py-1.5 text-sm font-medium rounded-md whitespace-nowrap transition-colors',
                active === s.key ? 'bg-primary/15 text-text-main' : 'text-muted hover:text-text-main hover:bg-white/5',
              )}
            >
              {s.label}
            </Link>
          ))}
        </nav>

        {active === 'dashboard' && <CommsDashboard />}
        {active === 'send' && <SendEmailPanel />}
        {active === 'logs' && <EmailLogsPanel />}
        {active === 'announcements' && <AnnouncementsPanel />}
        {active === 'settings' && <SettingsPanel />}
      </div>
    </AdminShell>
  )
}

export default AdminCommunicationsPage
