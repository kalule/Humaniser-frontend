import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CheckCircle2, Loader2, MailCheck, XCircle } from 'lucide-react'
import { authApi } from '../../api/auth'
import { PublicNoticeFrame } from '../../components/email/PublicNoticeFrame'

type State = 'checking' | 'verified' | 'invalid'

/** Landing page for the link in the "Confirm your email address" email. The link works once. */
export function VerifyEmailPage() {
  const { token = '' } = useParams<{ token: string }>()
  const [state, setState] = useState<State>('checking')
  // The link is single-use: React StrictMode runs effects twice in development, and a second call would report
  // the (already used) link as invalid.
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    if (!token) {
      setState('invalid')
      return
    }
    authApi
      .verifyEmail(token)
      .then(() => setState('verified'))
      .catch(() => setState('invalid'))
  }, [token])

  return (
    <PublicNoticeFrame icon={<MailCheck size={22} />} title="Confirm your email address">
      {state === 'checking' && (
        <p className="flex items-center gap-2" role="status">
          <Loader2 size={16} className="animate-spin" /> Checking your link…
        </p>
      )}
      {state === 'verified' && (
        <>
          <p className="flex items-center gap-2 text-text-pri font-medium" role="status">
            <CheckCircle2 size={18} className="text-emerald-600" /> Your email address is confirmed.
          </p>
          <p>You can now share documents with your supervisor and receive your free monthly Research Points.</p>
          <Link to="/app" className="inline-block rounded-lg bg-[#0F766E] px-4 py-2 font-medium text-white hover:bg-[#0c5f59]">
            Open Humaniser
          </Link>
        </>
      )}
      {state === 'invalid' && (
        <>
          <p className="flex items-center gap-2 text-text-pri font-medium" role="alert">
            <XCircle size={18} className="text-red-600" /> This link has expired or has already been used.
          </p>
          <p>
            If your address is already confirmed, there is nothing more to do. Otherwise sign in and choose{' '}
            <span className="font-medium text-text-pri">Send a new link</span> in Account settings.
          </p>
          <Link to="/app/account" className="inline-block rounded-lg border border-border-h px-4 py-2 font-medium text-text-pri hover:bg-surface-page">
            Go to Account settings
          </Link>
        </>
      )}
    </PublicNoticeFrame>
  )
}

export default VerifyEmailPage
