import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { Loader2, Send, Share2 } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { useConfirm } from '../ui/ConfirmDialog'
import { SHARE_KIND_LABEL, isValidRecipient, sharesApi, type SharedDocumentKind } from '../../api/shares'
import { apiErrorMessage } from '../../lib/deepResearch'

const MESSAGE_MAX = 1000

const fieldCls =
  'input-base'

interface Props {
  kind: SharedDocumentKind
  documentId: string
  open: boolean
  onClose: () => void
}

/**
 * Share a document with a supervisor or co-author by email. They get a read-only link (no attachment) that
 * expires and can be withdrawn here; the email comes from Humaniser on the student's behalf with Reply-To set
 * to the student's own address. Earlier shares of this document are listed below with how often they were opened.
 */
export function ShareDocumentDialog({ kind, documentId, open, onClose }: Props) {
  const qc = useQueryClient()
  const { confirm, dialog } = useConfirm()
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const [touched, setTouched] = useState(false)
  const label = SHARE_KIND_LABEL[kind]
  const listKey = ['document-shares', kind, documentId]

  const shares = useQuery({ queryKey: listKey, queryFn: () => sharesApi.list(kind, documentId), enabled: open })

  const create = useMutation({
    mutationFn: () => sharesApi.create({
      kind, documentId, recipientEmail: email.trim(), recipientName: name.trim() || undefined, message: message.trim() || undefined,
    }),
    onSuccess: (share) => {
      toast.success(`Sent to ${share.recipientEmail}`)
      setEmail('')
      setName('')
      setMessage('')
      setTouched(false)
      qc.invalidateQueries({ queryKey: listKey })
    },
  })

  const revoke = useMutation({
    mutationFn: (id: string) => sharesApi.revoke(id),
    onSuccess: () => {
      toast.success('Link withdrawn')
      qc.invalidateQueries({ queryKey: listKey })
    },
    onError: (e) => toast.error(apiErrorMessage(e, 'The link was not withdrawn. Try again.')),
  })

  const emailError = touched && !isValidRecipient(email) ? 'Enter one email address.' : null

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setTouched(true)
    if (!isValidRecipient(email) || message.length > MESSAGE_MAX) return
    create.mutate()
  }

  async function withdraw(id: string, to: string) {
    if (!(await confirm({
      title: 'Withdraw this link?',
      message: `${to} will no longer be able to open the ${label}. This cannot be undone; you can share it again later.`,
      confirmLabel: 'Withdraw link',
      tone: 'warning',
    }))) return
    revoke.mutate(id)
  }

  return (
    <Modal isOpen={open} onClose={onClose} title={`Share your ${label}`} size="md">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm text-text-mut">
          Your supervisor or co-author gets an email with a read-only link. It does not need an account, expires after a
          set time, and you can withdraw it here. Replies come straight to your own email address.
        </p>
        <div className="space-y-1">
          <label htmlFor="share-email" className="block text-sm font-medium text-text-pri">Recipient's email</label>
          <input id="share-email" type="email" autoComplete="off" className={fieldCls} value={email}
            onChange={(e) => setEmail(e.target.value)} onBlur={() => setTouched(true)} aria-invalid={!!emailError}
            aria-describedby={emailError ? 'share-email-error' : undefined} placeholder="supervisor@university.ac.za" />
          {emailError && <p id="share-email-error" className="text-xs text-red-600">{emailError}</p>}
        </div>
        <div className="space-y-1">
          <label htmlFor="share-name" className="block text-sm font-medium text-text-pri">Their name <span className="text-text-mut font-normal">(optional)</span></label>
          <input id="share-name" className={fieldCls} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} placeholder="Prof. Dlamini" />
        </div>
        <div className="space-y-1">
          <label htmlFor="share-message" className="block text-sm font-medium text-text-pri">Message <span className="text-text-mut font-normal">(optional)</span></label>
          <textarea id="share-message" rows={3} className={`${fieldCls} resize-y`} value={message} onChange={(e) => setMessage(e.target.value)}
            placeholder="Could you look at chapter 2 before our meeting?"
            aria-describedby={message.length > MESSAGE_MAX * 0.8 ? 'share-message-count' : undefined} />
          {message.length > MESSAGE_MAX * 0.8 && (
            <p id="share-message-count" className={`text-xs ${message.length > MESSAGE_MAX ? 'text-red-600' : 'text-text-mut'}`}>
              {message.length.toLocaleString()} / {MESSAGE_MAX.toLocaleString()}
            </p>
          )}
        </div>
        {create.isError && (
          <p role="alert" className="text-sm text-red-600">{apiErrorMessage(create.error, 'The document was not shared. Try again.')}</p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Close</button>
          <button type="submit" className="btn-primary inline-flex items-center gap-1.5" disabled={create.isPending}>
            {create.isPending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            Send link
          </button>
        </div>
      </form>

      <div className="mt-6 border-t border-border-h pt-4">
        <h3 className="text-sm font-semibold text-text-pri mb-2">Shared so far</h3>
        {shares.isLoading ? (
          <p className="text-sm text-text-mut">Loading…</p>
        ) : shares.isError ? (
          <p role="alert" className="text-sm text-red-600">Could not load earlier shares.</p>
        ) : (shares.data ?? []).length === 0 ? (
          <p className="text-sm text-text-mut">You have not shared this {label} yet.</p>
        ) : (
          <ul className="space-y-2">
            {shares.data!.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-h px-3 py-2 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-text-pri truncate">{s.recipientName ? `${s.recipientName} · ` : ''}{s.recipientEmail}</p>
                  <p className="text-xs text-text-mut">
                    {s.status === 'active'
                      ? `Expires ${new Date(s.expiresAt).toLocaleDateString()}`
                      : s.status === 'revoked' ? 'Withdrawn' : 'Expired'}
                    {' · '}
                    {s.accessCount === 0 ? 'Not opened yet' : `Opened ${s.accessCount} time${s.accessCount === 1 ? '' : 's'}`}
                  </p>
                </div>
                {s.status === 'active' && (
                  <button type="button" className="btn-ghost inline-flex items-center gap-1.5"
                    disabled={revoke.isPending && revoke.variables === s.id}
                    onClick={() => withdraw(s.id, s.recipientEmail)}>
                    {revoke.isPending && revoke.variables === s.id && <Loader2 size={14} className="animate-spin" />}
                    Withdraw
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {dialog}
    </Modal>
  )
}

/** The "Share with supervisor" button that sits next to a document's export buttons. */
export function ShareDocumentButton({ kind, documentId, className, size = 'sm', variant = 'secondary' }: {
  kind: SharedDocumentKind
  documentId: string | null | undefined
  className?: string
  size?: 'sm' | 'md'
  variant?: 'primary' | 'secondary' | 'ghost'
}) {
  const [open, setOpen] = useState(false)
  if (!documentId) return null
  return (
    <>
      <Button type="button" size={size} variant={variant} className={className} leftIcon={<Share2 size={14} />} onClick={() => setOpen(true)}>
        Share with supervisor
      </Button>
      {open && <ShareDocumentDialog kind={kind} documentId={documentId} open={open} onClose={() => setOpen(false)} />}
    </>
  )
}
