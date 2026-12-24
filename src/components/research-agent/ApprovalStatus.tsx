import { CheckCircle2, FilePen, Loader2, ThumbsUp } from 'lucide-react'
import { APPROVE_IMPROVING_LABEL, IMPROVING_DETAIL } from '../../lib/sectionImprovement'
import type { ApprovalState } from '../../lib/approvalState'

interface Props {
  state: ApprovalState
  /** Citation or fact issues are still open on an approved section: it can be approved again. */
  hasOpenFlags?: boolean
  onApprove: () => void
  /** The background improvement is still running: approval waits for it (the server refuses it with 409 SECTION_IMPROVING). */
  improving?: boolean
  /** The approval request is running; it can take several seconds. */
  approving?: boolean
}

const BUTTON = 'flex items-center gap-1.5 px-3 py-2 rounded-lg bg-purple-accent hover:bg-purple-deep text-white text-[12px] font-medium transition-colors'

/**
 * Approval control for a chapter. "Approved" is a status, not a control: the app has no way to un-approve a section
 * (that needs a server endpoint), so it is drawn as a flat badge, not a button. The only actions are Approve and, once
 * the text has changed since approval, Re-approve.
 */
export function ApprovalStatus({ state, hasOpenFlags = false, onApprove, improving = false, approving = false }: Props) {
  if (approving) {
    return (
      <button type="button" disabled aria-live="polite" className={`${BUTTON} disabled:opacity-60 disabled:cursor-wait`}>
        <Loader2 size={12} className="animate-spin" aria-hidden="true" /> Approving…
      </button>
    )
  }
  if (improving && !(state === 'approved' && !hasOpenFlags)) {
    return (
      <button type="button" disabled title={IMPROVING_DETAIL} className={`${BUTTON} disabled:opacity-60 disabled:cursor-not-allowed`}>
        <Loader2 size={12} className="animate-spin" aria-hidden="true" /> {APPROVE_IMPROVING_LABEL}
      </button>
    )
  }
  if (state === 'edited_since_approval') {
    return (
      <>
        <span
          role="status"
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
          style={{ background: 'var(--color-amber-tint)', color: 'var(--color-amber-text)' }}
        >
          <FilePen size={11} aria-hidden="true" /> Edited since approval
        </span>
        <button type="button" onClick={onApprove} className={BUTTON}>
          <ThumbsUp size={12} aria-hidden="true" /> Re-approve
        </button>
      </>
    )
  }
  if (state === 'approved' && !hasOpenFlags) {
    return (
      <span
        role="status"
        className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold cursor-default"
        style={{ background: 'var(--color-green-tint)', color: 'var(--color-green-text)' }}
      >
        <CheckCircle2 size={11} aria-hidden="true" /> Approved
      </span>
    )
  }
  return (
    <button type="button" onClick={onApprove} className={BUTTON}>
      <ThumbsUp size={12} aria-hidden="true" />
      {state === 'approved' ? 'Re-approve' : 'Approve section'}
    </button>
  )
}
