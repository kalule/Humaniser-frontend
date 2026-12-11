import { useRef } from 'react'
import { Loader2, Search } from 'lucide-react'
import toast from 'react-hot-toast'
import { systematicReviewApi } from '../../api/systematicReview'
import { useJobRun } from '../../hooks/useJobRun'

/**
 * Looks for free, legal full texts (Unpaywall, OpenAlex, Europe PMC) for papers that still need one. No credits and no
 * model call. A copy is only used if it carries the paper's own title; an uploaded PDF is never replaced.
 */
export default function OpenAccessFinder({ reviewId, onFound }: { reviewId: string; onFound: () => void }) {
  // D1: one shared start-and-follow (useJobRun). The old poll ran with the start request and took the first "not running"
  // (the queued job had not started) as the end: it toasted "no free copies", re-enabled the button, and the next click got 409.
  const lookup = useJobRun({
    fetchStatus: () => systematicReviewApi.getOpenAccessLookupStatus(reviewId),
    isRunning: st => st.isRunning,
    pollMs: 3000,
    onFinished: () => {
      const s = lookupStatus.current
      if (s) toast.success(s.foundAutomatically > 0
        ? `${s.foundAutomatically} open-access cop${s.foundAutomatically === 1 ? 'y' : 'ies'} in use; ${s.stillWithoutFullText} paper${s.stillWithoutFullText === 1 ? '' : 's'} still need a PDF.`
        : 'No free copies were found for the remaining papers.')
      onFound()
    },
  })
  const lookupStatus = useRef(lookup.status)
  lookupStatus.current = lookup.status
  const running = lookup.running
  const progress = lookup.status?.total != null && lookup.status.total > 0
    ? `Checked ${lookup.status.checked ?? 0} of ${lookup.status.total}…` : 'Searching…'

  const start = async () => {
    try {
      await lookup.start(() => systematicReviewApi.findOpenAccess(reviewId))
    } catch {
      toast.error('Could not start the open-access search.')
    }
  }

  return (
    <button onClick={start} disabled={running || lookup.checking}
      title="Searches Unpaywall, OpenAlex and Europe PMC for free, legal copies. No credits."
      className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-accent/40 text-amber-text text-[12px] font-semibold hover:bg-amber-tint/60 transition-colors whitespace-nowrap disabled:opacity-70">
      {running ? <Loader2 size={12} className="animate-spin" /> : <Search size={12} />}
      {running ? progress : 'Find free copies'}
    </button>
  )
}
