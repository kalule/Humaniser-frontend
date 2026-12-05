import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Download, FileText, Loader2 } from 'lucide-react'
import { sharesApi } from '../api/shares'
import { apiErrorMessage } from '../lib/deepResearch'
import { PublicNoticeFrame } from '../components/email/PublicNoticeFrame'

/**
 * The recipient's page for a document a student shared by email (supervisor, co-author). No account needed:
 * the link is the credential, it expires, and the student can withdraw it. Every open is logged.
 */
export function SharedDocumentPage() {
  const { token = '' } = useParams<{ token: string }>()
  const [downloading, setDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  const info = useQuery({
    queryKey: ['shared-document', token],
    queryFn: () => sharesApi.open(token),
    enabled: token.length > 0,
    retry: false,
    staleTime: Infinity,
  })

  async function download() {
    if (!info.data) return
    setDownloading(true)
    setDownloadError(null)
    try {
      const blob = await sharesApi.download(token)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = info.data.fileName
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch (e) {
      setDownloadError(apiErrorMessage(e, 'The document could not be downloaded. The link may have been withdrawn.'))
    } finally {
      setDownloading(false)
    }
  }

  return (
    <PublicNoticeFrame icon={<FileText size={22} />} title="Shared document">
      {info.isLoading ? (
        <p className="flex items-center gap-2" role="status"><Loader2 size={16} className="animate-spin" /> Opening…</p>
      ) : info.isError || !info.data ? (
        <p role="alert" className="text-text-pri">
          {apiErrorMessage(info.error, 'This link is not valid.')}
        </p>
      ) : (
        <>
          <p className="text-text-pri">
            <span className="font-medium">{info.data.ownerName}</span> shared their {info.data.kindLabel} with you to read:
          </p>
          <p className="text-base font-semibold text-text-pri break-words">{info.data.title}</p>
          <p>
            The link works until {new Date(info.data.expiresAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}{' '}
            and {info.data.ownerName} can withdraw it at any time. To reply, answer the email you received.
          </p>
          {downloadError && <p role="alert" className="text-red-600">{downloadError}</p>}
          <button
            type="button"
            onClick={download}
            disabled={downloading}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2 font-medium text-white hover:bg-[#0c5f59] disabled:opacity-60"
          >
            {downloading ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
            Download {info.data.fileName.split('.').pop()?.toUpperCase()}
          </button>
          <p className="text-xs">This is a read-only copy made when you open it. You do not need a Humaniser account.</p>
        </>
      )}
    </PublicNoticeFrame>
  )
}

export default SharedDocumentPage
