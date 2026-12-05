import { useState } from 'react'
import type { FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { Plus, Search, Trash2 } from 'lucide-react'
import { adminEmailApi, emailErrorMessage } from '../../../api/adminEmail'
import type { Suppression } from '../../../api/adminEmail'
import { Badge } from '../../ui/Badge'
import { useConfirm } from '../../ui/ConfirmDialog'
import { Pagination } from '../Pagination'
import { EmptyRow, ErrorLine, SkeletonRows, When, fieldCls, labelCls, primaryBtnCls, smallBtnCls, thCls } from './shared'
import { EMAIL_DASHBOARD_KEY } from './CommsDashboard'

const PAGE_SIZE = 25
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const REASON_LABEL: Record<string, string> = {
  HardBounce: 'Hard bounce',
  Complaint: 'Spam complaint',
  Unsubscribe: 'Unsubscribed',
  Manual: 'Added by an admin',
}

export function SuppressionList() {
  const queryClient = useQueryClient()
  const { confirm, dialog } = useConfirm()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [address, setAddress] = useState('')
  const [note, setNote] = useState('')
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin-email-suppressions', page, search],
    queryFn: () => adminEmailApi.suppressions({ page, pageSize: PAGE_SIZE, search: search || undefined }),
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin-email-suppressions'] })
    void queryClient.invalidateQueries({ queryKey: EMAIL_DASHBOARD_KEY })
  }

  const onSearch = (e: FormEvent) => {
    e.preventDefault()
    setPage(1)
    setSearch(searchInput.trim())
  }

  const addressTrim = address.trim()
  const addressValid = EMAIL_RE.test(addressTrim)

  const onAdd = async (e: FormEvent) => {
    e.preventDefault()
    if (!addressValid) {
      setAddError('Enter a full email address.')
      return
    }
    setAdding(true)
    setAddError(null)
    try {
      await adminEmailApi.addSuppression(addressTrim, note.trim() || undefined)
      toast.success(`${addressTrim} will get no more email.`)
      setAddress('')
      setNote('')
      invalidate()
    } catch (err) {
      setAddError(emailErrorMessage(err, 'The address was not added. Try again.'))
    } finally {
      setAdding(false)
    }
  }

  const remove = async (s: Suppression) => {
    const risky = s.reason === 'HardBounce' || s.reason === 'Complaint'
    const ok = await confirm({
      title: `Remove ${s.address} from the suppression list?`,
      message: risky ? (
        <>
          This address was suppressed because of a <strong>{REASON_LABEL[s.reason].toLowerCase()}</strong>. Sending to it again can hurt
          the sending domain's reputation. Remove it only if the user confirmed the address works and wants email again.
        </>
      ) : (
        <>{s.scope === 'Marketing' ? 'Announcements' : 'Every email'} to this address will be sent again.</>
      ),
      confirmLabel: 'Remove suppression',
      tone: risky ? 'danger' : 'warning',
    })
    if (!ok) return
    const key = `${s.address}|${s.scope}`
    setRemoving(key)
    try {
      await adminEmailApi.removeSuppression(s.address, s.scope)
      toast.success(`${s.address} removed from the suppression list.`)
      invalidate()
    } catch (err) {
      toast.error(emailErrorMessage(err, 'The suppression was not removed. Try again.'))
    } finally {
      setRemoving(null)
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3 sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-text-main">Suppression list</h2>
          <p className="text-xs text-slate-400">Addresses that get no email (scope All) or no announcements (scope Marketing).</p>
        </div>
        <form onSubmit={onSearch} className="relative" role="search">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search address…"
            aria-label="Search suppressed addresses"
            className="pl-8 pr-3 py-2 text-sm rounded-md bg-card border border-border text-text-main placeholder:text-muted focus:outline-none focus:border-primary w-64 max-w-full"
          />
        </form>
      </div>

      <form onSubmit={(e) => void onAdd(e)} className="rounded-lg border border-border bg-card p-4">
        <fieldset disabled={adding} className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-3 items-end">
          <legend className="sr-only">Block an address</legend>
          <div>
            <label htmlFor="sup-address" className={labelCls}>Block an address</label>
            <input
              id="sup-address"
              type="email"
              value={address}
              onChange={(e) => { setAddress(e.target.value); setAddError(null) }}
              placeholder="name@example.com"
              maxLength={320}
              className={fieldCls}
            />
          </div>
          <div>
            <label htmlFor="sup-note" className={labelCls}>Note (optional)</label>
            <input id="sup-note" type="text" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Why, e.g. asked by support ticket" className={fieldCls} />
          </div>
          <button type="submit" disabled={adding || !addressTrim} className={primaryBtnCls}>
            <Plus size={14} /> {adding ? 'Adding…' : 'Block'}
          </button>
        </fieldset>
        <p className="mt-2 text-xs text-slate-400">Blocks every email to the address, including sign-in codes and receipts.</p>
        {addError && <ErrorLine message={addError} className="mt-2" />}
      </form>

      {isError && <ErrorLine message={emailErrorMessage(error, "Couldn't load the suppression list.")} onRetry={() => void refetch()} />}

      <div className="bg-card border border-border rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border bg-white/[0.02]">
                {['Address', 'Scope', 'Reason', 'Source', 'Added', ''].map((h, i) => (
                  <th key={i} className={thCls}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <SkeletonRows rows={4} cols={6} />
              ) : isError && !data ? (
                <EmptyRow cols={6}>Not loaded.</EmptyRow>
              ) : (data?.items ?? []).length === 0 ? (
                <EmptyRow cols={6}>{search ? `No suppressed address matches "${search}".` : 'No suppressed addresses.'}</EmptyRow>
              ) : (
                data!.items.map((s) => {
                  const key = `${s.address}|${s.scope}`
                  return (
                    <tr key={key} className="border-b border-border/50 last:border-b-0 hover:bg-white/[0.02] transition-colors align-top">
                      <td className="px-4 py-3 text-sm text-text-main font-medium break-all">{s.address}</td>
                      <td className="px-4 py-3">
                        <Badge variant={s.scope === 'All' ? 'error' : 'default'}>{s.scope === 'All' ? 'All email' : 'Marketing'}</Badge>
                      </td>
                      <td className="px-4 py-3 text-sm text-muted">
                        {REASON_LABEL[s.reason] ?? s.reason}
                        {s.detail && <span className="block text-xs text-slate-500 max-w-[260px] break-words">{s.detail}</span>}
                      </td>
                      <td className="px-4 py-3 text-sm text-muted">{s.source}</td>
                      <td className="px-4 py-3 text-sm text-muted whitespace-nowrap"><When iso={s.createdAt} /></td>
                      <td className="px-4 py-3 text-right">
                        <button type="button" onClick={() => void remove(s)} disabled={removing !== null} className={smallBtnCls} aria-label={`Remove suppression for ${s.address}`}>
                          <Trash2 size={13} /> {removing === key ? 'Removing…' : 'Remove'}
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      {data && <Pagination page={data.page} totalPages={data.totalPages} onPageChange={setPage} />}
      {dialog}
    </section>
  )
}
