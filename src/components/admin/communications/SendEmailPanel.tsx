import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { CheckCircle2, Eye, Search, Send } from 'lucide-react'
import { adminApi } from '../../../api/admin'
import {
  ADMIN_MESSAGE_BODY_MAX,
  ADMIN_MESSAGE_SUBJECT_MAX,
  adminEmailApi,
  emailErrorMessage,
  newIdempotencyKey,
} from '../../../api/adminEmail'
import type { AdminSendBody, EmailLog, EmailPreview, SendableTemplate } from '../../../api/adminEmail'
import type { AdminUserListItem } from '../../../types/admin'
import { planDisplayName } from '../../../lib/planNames'
import { cn } from '../../../lib/utils'
import { Badge } from '../../ui/Badge'
import { Toggle } from '../../ui/Toggle'
import { useConfirm } from '../../ui/ConfirmDialog'
import { CharCount, EmptyRow, ErrorLine, Panel, SkeletonRows, fieldCls, labelCls, primaryBtnCls, secondaryBtnCls, thCls } from './shared'
import { EMAIL_DASHBOARD_KEY } from './CommsDashboard'

const TEMPLATE_OPTIONS: { value: SendableTemplate; label: string; description: string }[] = [
  { value: 'admin.message', label: 'Plain message', description: 'Your own subject and text, sent from the support address.' },
  { value: 'auth.welcome', label: 'Welcome email', description: 'The standard welcome email, sent again. No fields to fill in.' },
]

function UserPicker({ selected, onSelect, disabled }: { selected: AdminUserListItem | null; onSelect: (u: AdminUserListItem | null) => void; disabled: boolean }) {
  const [input, setInput] = useState('')
  const [search, setSearch] = useState('')
  const { data, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['admin-email-user-search', search],
    queryFn: () => adminApi.getUsers({ search, page: 1, pageSize: 8 }).then((r) => r.data),
    enabled: search.length > 0,
  })

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    setSearch(input.trim())
  }

  if (selected) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-white/[0.03] px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-text-main break-all">{selected.email}</p>
          <p className="text-xs text-slate-400">
            {selected.name || 'No name'} · {planDisplayName(selected.plan)} · {selected.accountStatus}
          </p>
        </div>
        <button type="button" onClick={() => onSelect(null)} disabled={disabled} className="text-xs text-indigo-300 hover:underline disabled:opacity-50">
          Change recipient
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <form onSubmit={onSubmit} role="search" className="flex flex-wrap gap-2">
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Search by email or name…"
            aria-label="Find a user by email or name"
            className="pl-8 pr-3 py-2 text-sm rounded-md bg-card border border-border text-text-main placeholder:text-muted focus:outline-none focus:border-primary w-72 max-w-full"
          />
        </div>
        <button type="submit" disabled={!input.trim() || isFetching} className={secondaryBtnCls}>
          {isFetching ? 'Searching…' : 'Search'}
        </button>
      </form>
      {isError && <ErrorLine message={emailErrorMessage(error, "Couldn't search users.")} onRetry={() => void refetch()} />}
      {search && (
        <div className="bg-card border border-border rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border bg-white/[0.02]">
                  {['Email', 'Name', 'Plan', ''].map((h, i) => (
                    <th key={i} className={thCls}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {isFetching && !data ? (
                  <SkeletonRows rows={3} cols={4} />
                ) : (data?.items ?? []).length === 0 ? (
                  <EmptyRow cols={4}>{isError ? 'Not loaded.' : `No users match "${search}".`}</EmptyRow>
                ) : (
                  data!.items.map((u) => (
                    <tr key={u.id} className="border-b border-border/50 last:border-b-0 hover:bg-white/[0.02] transition-colors">
                      <td className="px-4 py-3 text-sm text-text-main font-medium break-all">{u.email}</td>
                      <td className="px-4 py-3 text-sm text-muted">{u.name || '—'}</td>
                      <td className="px-4 py-3 text-sm text-muted">{planDisplayName(u.plan)}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onSelect(u)}
                          className="inline-flex items-center rounded-md border border-border px-3 py-1.5 text-xs font-medium text-text-main hover:bg-white/5"
                          aria-label={`Send to ${u.email}`}
                        >
                          Choose
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {data && data.total > data.items.length && (
            <p className="px-4 py-2 text-xs text-slate-400 border-t border-border">
              Showing {data.items.length} of {data.total.toLocaleString()}. Narrow the search to find someone else.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function PreviewView({ preview }: { preview: EmailPreview }) {
  const [plain, setPlain] = useState(false)
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
        <div className="min-w-0">
          <dt className="text-xs text-slate-400">To</dt>
          <dd className="text-text-main break-all">{preview.to}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-slate-400">Subject</dt>
          <dd className="text-text-main break-words">{preview.subject}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-400">Category</dt>
          <dd><Badge>{preview.category}</Badge></dd>
        </div>
      </dl>
      <div className="flex items-center gap-2">
        <Toggle checked={plain} onChange={setPlain} label="Show the plain-text version" />
        <span className="text-xs text-slate-300">Plain-text version</span>
      </div>
      {plain ? (
        <pre className="max-h-[520px] overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-dark p-4 text-xs text-slate-200 font-mono">
          {preview.text}
        </pre>
      ) : (
        <iframe sandbox="" srcDoc={preview.html} title="Email preview" className="w-full h-[520px] rounded-md border border-border bg-white" />
      )}
    </div>
  )
}

export function SendEmailPanel() {
  const queryClient = useQueryClient()
  const { confirm, dialog } = useConfirm()
  const [user, setUser] = useState<AdminUserListItem | null>(null)
  const [template, setTemplate] = useState<SendableTemplate>('admin.message')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [preview, setPreview] = useState<{ signature: string; data: EmailPreview } | null>(null)
  const [busy, setBusy] = useState<'preview' | 'send' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<{ log: EmailLog; userId: string; email: string } | null>(null)

  const templates = useQuery({ queryKey: ['admin-email-templates'], queryFn: adminEmailApi.templates, staleTime: 5 * 60_000 })
  const options = templates.data ? TEMPLATE_OPTIONS.filter((o) => templates.data!.sendable.includes(o.value)) : TEMPLATE_OPTIONS

  const plainMessage = template === 'admin.message'
  const subjectTrim = subject.trim()
  const bodyTrim = body.trim()
  const fieldsOk = !plainMessage || (subjectTrim.length > 0 && subjectTrim.length <= ADMIN_MESSAGE_SUBJECT_MAX && bodyTrim.length > 0 && bodyTrim.length <= ADMIN_MESSAGE_BODY_MAX)

  // Everything that makes up the message. A change makes the preview stale and starts a new request key.
  const signature = useMemo(
    () => JSON.stringify([user?.id ?? null, template, plainMessage ? subject : '', plainMessage ? body : '']),
    [user?.id, template, plainMessage, subject, body],
  )
  const [round, setRound] = useState(0)
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey)
  useEffect(() => {
    setIdempotencyKey(newIdempotencyKey())
    setError(null)
  }, [signature, round])

  const previewFresh = preview?.signature === signature
  const request = (): AdminSendBody | null =>
    user ? { userId: user.id, template, subject: plainMessage ? subject : '', body: plainMessage ? body : '', idempotencyKey } : null

  const runPreview = async () => {
    const r = request()
    if (!r || !fieldsOk) return
    setBusy('preview')
    setError(null)
    try {
      const data = await adminEmailApi.preview(r)
      setPreview({ signature, data })
    } catch (e) {
      setError(emailErrorMessage(e, 'The preview could not be built. Try again.'))
    } finally {
      setBusy(null)
    }
  }

  const runSend = async () => {
    const r = request()
    if (!r || !user || !previewFresh) return
    const ok = await confirm({
      title: `Send this email to ${user.email}?`,
      message: (
        <>
          {plainMessage ? <>“{preview!.data.subject}”</> : 'The welcome email'} goes to <strong>{user.email}</strong>
          {user.name ? ` (${user.name})` : ''} straight away. It cannot be recalled.
        </>
      ),
      confirmLabel: 'Send email',
      tone: 'warning',
    })
    if (!ok) return
    setBusy('send')
    setError(null)
    try {
      const log = await adminEmailApi.send(r)
      toast.success(`Email queued for ${log.toAddress}.`)
      setSent({ log, userId: user.id, email: user.email })
      setSubject('')
      setBody('')
      setPreview(null)
      setRound((n) => n + 1)
      void queryClient.invalidateQueries({ queryKey: ['admin-email-logs'] })
      void queryClient.invalidateQueries({ queryKey: EMAIL_DASHBOARD_KEY })
    } catch (e) {
      // The same key is kept, so trying again cannot send the email twice.
      setError(emailErrorMessage(e, 'The email was not sent. Try again.'))
    } finally {
      setBusy(null)
    }
  }

  const working = busy !== null

  return (
    <div className="space-y-6 max-w-4xl">
      {sent && (
        <div role="status" className="flex flex-wrap items-start justify-between gap-3 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-4 py-3">
          <div className="flex items-start gap-3 text-sm">
            <CheckCircle2 size={18} className="text-emerald-300 mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold text-emerald-200">Email queued for {sent.email}</p>
              <p className="text-emerald-100/90 mt-0.5">“{sent.log.subject}”. Its delivery status shows in the log.</p>
            </div>
          </div>
          <Link to={`/admin/communications/logs?userId=${encodeURIComponent(sent.userId)}`} className="text-xs font-semibold text-emerald-200 underline underline-offset-2">
            View this user's emails
          </Link>
        </div>
      )}

      <Panel title="1. Recipient" description="One registered user. To email many people, use Announcements.">
        <UserPicker selected={user} onSelect={(u) => { setUser(u); setSent(null) }} disabled={working} />
      </Panel>

      <Panel title="2. Message">
        <fieldset className="space-y-3" disabled={working}>
          <legend className="sr-only">Template</legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {options.map((o) => (
              <label
                key={o.value}
                className={cn(
                  'flex items-start gap-3 rounded-md border px-4 py-3 cursor-pointer transition-colors',
                  template === o.value ? 'border-primary bg-primary/10' : 'border-border hover:bg-white/[0.03]',
                )}
              >
                <input
                  type="radio"
                  name="email-template"
                  value={o.value}
                  checked={template === o.value}
                  onChange={() => setTemplate(o.value)}
                  className="mt-1 accent-indigo-500"
                />
                <span>
                  <span className="block text-sm font-medium text-text-main">{o.label}</span>
                  <span className="block text-xs text-slate-400">{o.description}</span>
                </span>
              </label>
            ))}
          </div>
          {templates.isError && <ErrorLine message="Couldn't check which templates can be sent." onRetry={() => void templates.refetch()} className="text-xs" />}

          {plainMessage && (
            <div className="space-y-4 pt-2">
              <div>
                <div className="flex items-baseline justify-between">
                  <label htmlFor="send-subject" className={labelCls}>Subject</label>
                  <CharCount value={subject.trim()} max={ADMIN_MESSAGE_SUBJECT_MAX} />
                </div>
                <input
                  id="send-subject"
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  maxLength={ADMIN_MESSAGE_SUBJECT_MAX + 50}
                  className={fieldCls}
                />
              </div>
              <div>
                <div className="flex items-baseline justify-between">
                  <label htmlFor="send-body" className={labelCls}>Message</label>
                  <CharCount value={body.trim()} max={ADMIN_MESSAGE_BODY_MAX} />
                </div>
                <textarea
                  id="send-body"
                  rows={10}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  aria-describedby="send-body-hint"
                  className={fieldCls}
                />
                <p id="send-body-hint" className="mt-1 text-xs text-slate-400">
                  Plain text. Leave a blank line to start a new paragraph. Links are not clickable.
                </p>
              </div>
            </div>
          )}
        </fieldset>
      </Panel>

      <Panel
        title="3. Preview and send"
        description="Preview the exact email first. Sending is only possible once the preview matches what you wrote."
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void runPreview()} disabled={!user || !fieldsOk || working} className={secondaryBtnCls}>
              <Eye size={14} /> {busy === 'preview' ? 'Building preview…' : previewFresh ? 'Preview again' : 'Preview'}
            </button>
            <button type="button" onClick={() => void runSend()} disabled={!user || !previewFresh || working} className={primaryBtnCls}>
              <Send size={14} /> {busy === 'send' ? 'Sending…' : 'Send'}
            </button>
          </div>
        }
      >
        {error && <ErrorLine message={error} className="mb-3" />}
        {!user ? (
          <p className="text-sm text-slate-400">Choose a recipient first.</p>
        ) : !fieldsOk ? (
          <p className="text-sm text-slate-400">
            Write a subject (up to {ADMIN_MESSAGE_SUBJECT_MAX} characters) and a message (up to {ADMIN_MESSAGE_BODY_MAX.toLocaleString()} characters).
          </p>
        ) : preview && !previewFresh ? (
          <p className="text-sm text-amber-200">The message changed since the last preview. Preview it again before sending.</p>
        ) : !preview ? (
          <p className="text-sm text-slate-400">Not previewed yet.</p>
        ) : null}
        {preview && previewFresh && <PreviewView preview={preview.data} />}
      </Panel>
      {dialog}
    </div>
  )
}
