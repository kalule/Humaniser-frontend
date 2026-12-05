import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { CheckCircle2, Loader2, MailX } from 'lucide-react'
import { unsubscribeApi } from '../api/notifications'
import { apiErrorMessage } from '../lib/deepResearch'
import { PublicNoticeFrame } from '../components/email/PublicNoticeFrame'

/**
 * Where the "Unsubscribe" link in a Humaniser news email lands. One click on the button stops marketing email
 * at once; service email about the account (receipts, password resets, points) is not affected.
 */
export function UnsubscribePage() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const [done, setDone] = useState(false)

  const info = useQuery({
    queryKey: ['unsubscribe-info', token],
    queryFn: () => unsubscribeApi.info(token),
    enabled: token.length > 0,
    retry: false,
  })
  const confirm = useMutation({
    mutationFn: () => unsubscribeApi.confirm(token),
    onSuccess: () => setDone(true),
  })

  const already = done || info.data?.unsubscribed

  return (
    <PublicNoticeFrame icon={<MailX size={22} />} title="Unsubscribe from Humaniser news">
      {!token || info.isError ? (
        <p role="alert" className="text-text-pri">
          This unsubscribe link is not valid. You can turn news emails off in{' '}
          <Link to="/app/account" className="font-medium text-[#0F766E] hover:underline">Account settings</Link>.
        </p>
      ) : info.isLoading ? (
        <p className="flex items-center gap-2" role="status"><Loader2 size={16} className="animate-spin" /> Loading…</p>
      ) : already ? (
        <>
          <p className="flex items-center gap-2 text-text-pri font-medium" role="status">
            <CheckCircle2 size={18} className="text-emerald-600" /> {info.data?.address} will not get Humaniser news any more.
          </p>
          <p>You will still get service emails about your account, such as receipts, password resets and points notices.</p>
        </>
      ) : (
        <>
          <p className="text-text-pri">
            Stop sending Humaniser news and announcements to <span className="font-medium">{info.data?.address}</span>?
          </p>
          <p>Service emails about your account (receipts, password resets, points notices) will continue.</p>
          {confirm.isError && (
            <p role="alert" className="text-red-600">{apiErrorMessage(confirm.error, 'That did not work. Try again.')}</p>
          )}
          <button
            type="button"
            onClick={() => confirm.mutate()}
            disabled={confirm.isPending}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2 font-medium text-white hover:bg-[#0c5f59] disabled:opacity-60"
          >
            {confirm.isPending && <Loader2 size={16} className="animate-spin" />}
            Unsubscribe
          </button>
        </>
      )}
    </PublicNoticeFrame>
  )
}

export default UnsubscribePage
