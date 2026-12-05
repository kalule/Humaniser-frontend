import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { Loader2, MailWarning } from 'lucide-react'
import { Toggle } from '../ui/Toggle'
import { notificationsApi, type NotificationPreferences, type NotificationPreferencesUpdate } from '../../api/notifications'
import { authApi } from '../../api/auth'
import { useAuthStore } from '../../store/authStore'
import { apiErrorMessage } from '../../lib/deepResearch'

type Key = keyof NotificationPreferencesUpdate

const POINTS_ROWS: { key: Key; label: string; hint: string }[] = [
  { key: 'emailPointsCredited', label: 'Points added to my account', hint: 'Rewards, compensation and promotional points from the Humaniser team.' },
  { key: 'emailPointsDeducted', label: 'Points removed or reversed', hint: 'When the team corrects your balance.' },
  { key: 'emailLowBalance', label: 'Low balance', hint: 'Once each time your available points drop below the low-balance level.' },
  { key: 'emailPointsExpiring', label: 'Points about to expire', hint: 'A reminder before a batch of points expires.' },
  { key: 'emailAllocations', label: 'Monthly points', hint: 'Each time your plan adds its monthly points.' },
  { key: 'emailResearchComplete', label: 'Long research jobs finished', hint: 'Deep Research, Research Agent, Systematic Review searches and Data Analyst jobs that ran for a while. You always see these in the app.' },
]

/**
 * Account settings → Email. Service emails about the account (receipts, password and security notices,
 * verification) are always sent; these switches cover the optional notices and Humaniser news (marketing,
 * which needs consent and records when it was given or withdrawn).
 */
export function EmailPreferencesTab() {
  const qc = useQueryClient()
  const user = useAuthStore((s) => s.user)
  const prefs = useQuery({ queryKey: ['notification-preferences'], queryFn: notificationsApi.getPreferences })

  const save = useMutation({
    mutationFn: (update: NotificationPreferencesUpdate) => notificationsApi.updatePreferences(update),
    onMutate: async (update) => {
      await qc.cancelQueries({ queryKey: ['notification-preferences'] })
      const previous = qc.getQueryData<NotificationPreferences>(['notification-preferences'])
      if (previous) qc.setQueryData(['notification-preferences'], { ...previous, ...update })
      return { previous }
    },
    onError: (e, _u, ctx) => {
      if (ctx?.previous) qc.setQueryData(['notification-preferences'], ctx.previous)
      toast.error(apiErrorMessage(e, 'Your choice was not saved. Try again.'))
    },
    onSuccess: (data) => qc.setQueryData(['notification-preferences'], data),
  })

  const resend = useMutation({
    mutationFn: () => authApi.resendVerification(),
    onSuccess: () => toast.success('A new confirmation link is on its way. Check your inbox.'),
    onError: (e) => toast.error(apiErrorMessage(e, 'The link was not sent. Try again later.')),
  })

  if (prefs.isLoading) return <p className="flex items-center gap-2 text-sm text-text-sec"><Loader2 size={16} className="animate-spin" /> Loading…</p>
  if (prefs.isError || !prefs.data)
    return (
      <p role="alert" className="text-sm text-red-600">
        Your email settings could not be loaded. <button type="button" className="underline" onClick={() => prefs.refetch()}>Try again</button>
      </p>
    )

  const p = prefs.data

  return (
    <div className="space-y-8 max-w-2xl">
      {user && !user.isEmailVerified && (
        <div className="flex flex-wrap items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <MailWarning size={18} className="mt-0.5 shrink-0" aria-hidden />
          <div className="flex-1 min-w-[12rem]">
            <p className="font-medium">Confirm your email address</p>
            <p>We sent a link to {user.email}. You need a confirmed address to share documents and to receive your free monthly points.</p>
          </div>
          <button type="button" onClick={() => resend.mutate()} disabled={resend.isPending}
            className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 font-medium hover:bg-amber-100 disabled:opacity-60">
            {resend.isPending ? 'Sending…' : 'Send a new link'}
          </button>
        </div>
      )}

      <section aria-labelledby="email-service">
        <h2 id="email-service" className="text-base font-semibold text-text-pri">Always sent</h2>
        <p className="text-sm text-text-sec mt-1">
          Receipts and payment problems, password and security notices, and email confirmation. These are about your account, so they cannot be turned off.
        </p>
      </section>

      <section aria-labelledby="email-points" className="space-y-3">
        <h2 id="email-points" className="text-base font-semibold text-text-pri">Research Points and research jobs</h2>
        <ul className="divide-y divide-[#e0e0da] rounded-xl border border-[#e0e0da] bg-surface-card">
          {POINTS_ROWS.map((row) => (
            <li key={row.key} className="flex items-start justify-between gap-4 p-4">
              <div>
                <p className="text-sm font-medium text-text-pri">{row.label}</p>
                <p className="text-xs text-text-sec mt-0.5">{row.hint}</p>
              </div>
              <Toggle checked={!!p[row.key]} label={row.label} disabled={save.isPending}
                onChange={(v: boolean) => save.mutate({ [row.key]: v })} />
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="email-news" className="space-y-3">
        <h2 id="email-news" className="text-base font-semibold text-text-pri">Humaniser news</h2>
        <div className="flex items-start justify-between gap-4 rounded-xl border border-[#e0e0da] bg-surface-card p-4">
          <div>
            <p className="text-sm font-medium text-text-pri">Announcements and product news</p>
            <p className="text-xs text-text-sec mt-0.5">
              Occasional emails about new tools and changes. Every one has a one-click unsubscribe link.
              {p.marketingOptIn && p.marketingConsentAt ? ` You agreed on ${new Date(p.marketingConsentAt).toLocaleDateString()}.` : ''}
            </p>
          </div>
          <Toggle checked={p.marketingOptIn} label="Announcements and product news" disabled={save.isPending}
            onChange={(v: boolean) => save.mutate({ marketingOptIn: v })} />
        </div>
      </section>
    </div>
  )
}
