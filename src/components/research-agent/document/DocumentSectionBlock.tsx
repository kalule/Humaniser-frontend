import { memo, useEffect, useRef, useState, type RefObject } from 'react'
import { AlertTriangle, ExternalLink, GitCompare, History, Info, Loader2, Lock, SearchCheck, Square } from 'lucide-react'
import { Link } from 'react-router-dom'
import { sectionCheckLink } from '../../../lib/citationCheckView'
import type { ProjectSection } from '../../../types/research'
import { hasSectionBody, isSectionHeld, type DocumentSectionStatus, type DraftDecision } from '../../../lib/sectionWorkflow'
import type { SectionCheckState } from '../../../lib/sectionCitationCheck'
import type { FlaggedClaim, SectionFlag } from '../../../lib/documentOutline'
import { SECTION_PROMPTS } from '../../../data/proposalOutline'
import { useNearViewport } from '../../../hooks/useNearViewport'
import { SectionStatusChip } from './SectionStatusMark'
import { SectionEditor } from './SectionEditor'
import { LiveDraftBody, WritingChip } from './LiveDraft'
import { countUncostedRows } from './pendingCells'
import { MINIMAL_INTERACTION } from '../../../config/features'
import { APPROVE_IMPROVING_LABEL, APPROVE_WHILE_IMPROVING, IMPROVING_DETAIL, IMPROVING_LABEL, improvementNote, isImprovementActive } from '../../../lib/sectionImprovement'

export interface DocumentSectionBlockProps {
  projectId:     string
  section:       ProjectSection
  status:        DocumentSectionStatus
  flags:         SectionFlag[]
  draft:         DraftDecision
  /** Why this section is locked, when status is locked. */
  lockedReason:  string | null
  isApproving:   boolean
  scrollRoot:    RefObject<HTMLElement | null>
  registerAnchor: (code: string, el: HTMLElement | null) => void
  onApprove:     (code: string) => void
  onRewrite:     (code: string) => void
  onOpenGuided:  (code: string) => void
  onDemoted:     (code: string) => void
  onDraft:       (code: string) => void
  onStop:        (code: string) => void
  isStopping:    boolean
  /** Up next in the agent's queue: start it now instead of waiting its turn. Absent for the whole-proposal run's sections. */
  onDraftNow?:   (code: string) => void
  registerFlush: (code: string, flush: (() => Promise<boolean>) | null) => void
  /** The chapter heading already shows this section's title ("1.0 Introduction" under "Introduction"). */
  hideHeading?:  boolean
  /** Compact layout: the heading is the section title alone, without its number. */
  unnumbered?:   boolean
  /** What changed since this section was last reviewed (status stale): study decisions, or sections it restates ("4.1 Research Questions"). */
  staleFields?:  string[]
  onMarkReviewed?: (code: string) => void
  onEditedApproved?: (code: string) => void
  /** The student's edit to this section was saved. */
  onEdited?: (code: string) => void
  registerReveal?: (code: string, reveal: ((text: string | null) => boolean) | null) => void
  /** In-place claim-source check of this section's citations. */
  onCheckCitations?: (code: string) => void
  checkState?:   SectionCheckState
  /** A rewrite over the student's edited text is waiting for their per-change review. */
  rewriteReviewPending?: boolean
  onOpenRewriteReview?: (code: string) => void
  /** The server still has this section approved (edited-after-approval needs no new approval). */
  serverApproved?: boolean
  /** Shows a flagged claim in the text. */
  onShowClaim?: (code: string, claim: string) => void
  /** Dismisses one citation flag; settles false when the server refused it. */
  onDismissFlag?: (flagId: string) => Promise<boolean>
}

const FLAG_LABEL: Record<SectionFlag['kind'], string> = {
  alignment:   'Consistency',
  citation:    'Citation',
  interrupted: 'Interrupted',
  stopped:     'Stopped',
}

/** Rough height of an unmounted body, so the scrollbar does not jump before it is measured. */
const estimateHeight = (words: number) => Math.max(72, Math.round(words / 11) * 26)

const actionClass = 'dm-action rounded-lg text-[13px] px-4 py-2 transition-colors disabled:cursor-not-allowed'

function DocumentSectionBlockImpl({
  projectId, section, status, flags, draft, lockedReason, isApproving, scrollRoot, registerAnchor,
  onApprove, onRewrite, onOpenGuided, onDemoted, registerFlush, onDraft, onStop, isStopping, onDraftNow,
  hideHeading = false, unnumbered = false, staleFields, onMarkReviewed, onEditedApproved, onEdited, registerReveal, onCheckCitations, checkState,
  rewriteReviewPending = false, onOpenRewriteReview, serverApproved = false, onShowClaim, onDismissFlag,
}: DocumentSectionBlockProps) {
  const bodyRef = useRef<HTMLDivElement>(null)
  const measured = useRef<number | null>(null)
  const near = useNearViewport(bodyRef, scrollRoot)
  const label = unnumbered ? section.title : `${section.displayCode || section.code} ${section.title}`
  const headingId = `doc-heading-${section.code}`
  const hasBody = hasSectionBody(status)

  // Remember the real height while mounted so the placeholder keeps the same size off-screen.
  useEffect(() => {
    const el = bodyRef.current
    if (!el || !near || !hasBody || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => { measured.current = el.offsetHeight })
    observer.observe(el)
    return () => observer.disconnect()
  }, [near, hasBody])

  const review = status === 'needs_review' || status === 'stale' || status === 'edited_after_approval'
  const uncosted = hasBody ? countUncostedRows(section.content) : 0
  const blockedRewrite = !draft.allowed
  const improving = hasBody && isImprovementActive(section.improvementState)
  // Minimal interaction (production): how the automatic citation fixes ended is not shown.
  const outcome = hasBody && !MINIMAL_INTERACTION ? improvementNote(section) : null

  return (
    <section
      aria-labelledby={headingId}
      ref={el => registerAnchor(section.code, el)}
      data-section-code={section.code}
      className="rounded-[10px] -mx-3 sm:-mx-5 px-3 sm:px-5 pt-3 pb-3 my-2"
      style={status === 'stale'
        ? { background: 'color-mix(in srgb, var(--color-amber-tint) 40%, white)', border: '1px solid var(--color-amber)' }
        : review
          ? { background: 'color-mix(in srgb, var(--color-purple-tint) 35%, white)', border: '1px solid color-mix(in srgb, var(--color-purple) 45%, white)' }
          : { border: '1px solid transparent' }}
    >
      <div className="flex items-center gap-2.5 flex-wrap mb-2">
        <h3 id={headingId} tabIndex={-1} className={hideHeading ? 'sr-only' : 'dm-heading m-0 text-[18px] font-semibold'} style={{ fontFamily: 'Georgia, serif', color: 'var(--text-primary)' }}>
          {label}
        </h3>
        {status === 'writing' ? <WritingChip projectId={projectId} code={section.code} /> : <SectionStatusChip status={status} />}
        {improving && (
          <span className="inline-flex items-center gap-1 shrink-0 text-[11px] rounded-full px-2 py-0.5"
            style={{ background: 'var(--surface-rail)', color: 'var(--text-secondary)', fontFamily: 'Inter, system-ui, sans-serif' }}
            title={IMPROVING_DETAIL} aria-label={`${IMPROVING_LABEL}. ${IMPROVING_DETAIL}`}>
            <Loader2 size={10} className="animate-spin" aria-hidden="true" /> {IMPROVING_LABEL}…
          </span>
        )}
        <div className="flex-1" />
        {status === 'writing' && (
          <button type="button" onClick={() => onStop(section.code)} disabled={isStopping}
            className="dm-action inline-flex items-center gap-1.5 text-[12px] font-semibold rounded-md px-2.5 py-1 disabled:opacity-60"
            style={{ border: '1px solid var(--border-strong)', color: 'var(--text-primary)', background: 'white' }}
            aria-label={`Stop writing ${label}`}>
            <Square size={10} aria-hidden="true" /> {isStopping ? 'Stopping…' : 'Stop'}
          </button>
        )}
        <button
          type="button"
          onClick={() => onOpenGuided(section.code)}
          className="dm-action inline-flex items-center gap-1 text-[12px] rounded-md px-2 py-1 hover:bg-white/60"
          style={{ color: 'var(--text-secondary)' }}
          aria-label={`Open ${label} in Guided`}
        >
          <ExternalLink size={12} aria-hidden="true" /> Open in Guided
        </button>
        {hasBody && section.content.trim() && (onCheckCitations ? (
          <>
            <button type="button" onClick={() => onCheckCitations(section.code)} disabled={checkState === 'running'}
              className="dm-action inline-flex items-center gap-1 text-[12px] rounded-md px-2 py-1 hover:bg-white/60 disabled:opacity-70"
              style={{ color: 'var(--text-secondary)' }}
              aria-label={checkState === 'running' ? `Checking the citations in ${label}` : `Check the citations in ${label}`}>
              {checkState === 'running' ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : <SearchCheck size={12} aria-hidden="true" />}
              {checkState === 'running' ? 'Checking…' : 'Check citations'}
            </button>
            {checkState === 'done' && (
              <Link to={sectionCheckLink(projectId, section.code, label)}
                className="dm-action text-[12px] rounded-md px-1 py-1 hover:underline" style={{ color: 'var(--text-muted)' }}
                aria-label={`Open the full citation check page for ${label}`}>
                Full report
              </Link>
            )}
          </>
        ) : (
          <Link
            to={sectionCheckLink(projectId, section.code, label)}
            className="dm-action inline-flex items-center gap-1 text-[12px] rounded-md px-2 py-1 hover:bg-white/60"
            style={{ color: 'var(--text-secondary)' }}
            aria-label={`Check the citations in ${label}`}
          >
            <SearchCheck size={12} aria-hidden="true" /> Check citations
          </Link>
        ))}
      </div>

      {status === 'stale' && staleFields && staleFields.length > 0 && (
        <p className="m-0 mb-3 flex items-start gap-2 text-[13px] leading-[1.45] rounded-lg px-3 py-2 bg-white"
          style={{ border: '1px solid var(--color-amber)', color: 'var(--color-amber-text)', fontFamily: 'Inter, system-ui, sans-serif' }}>
          <History size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span><b className="font-semibold">May be out of date:</b> changed since this was written: {staleFields.join(', ')}. Check that this section still matches, or rewrite it; nothing was rewritten.</span>
        </p>
      )}

      {rewriteReviewPending && (
        <div className="m-0 mb-3 flex flex-wrap items-center gap-2 text-[13px] leading-[1.45] rounded-lg px-3 py-2 bg-white"
          style={{ border: '1px solid var(--color-purple)', color: 'var(--text-primary)', fontFamily: 'Inter, system-ui, sans-serif' }}>
          <GitCompare size={13} className="shrink-0" aria-hidden="true" style={{ color: 'var(--color-purple-text)' }} />
          <span className="flex-1 min-w-[12rem]">The rewrite is ready. Your edited version is kept until you choose which changes to accept.</span>
          <button type="button" onClick={() => onOpenRewriteReview?.(section.code)}
            className="dm-action rounded-lg px-3 py-1.5 text-[12px] font-semibold text-white" style={{ background: 'var(--color-purple)' }}>
            Review changes
          </button>
        </div>
      )}

      {outcome && (
        <p className="m-0 mb-3 flex items-start gap-2 text-[13px] leading-[1.45] rounded-lg px-3 py-2 bg-white" role="status"
          style={{ border: `1px solid ${outcome.tone === 'warning' ? 'var(--color-amber)' : 'var(--border-strong)'}`,
            color: outcome.tone === 'warning' ? 'var(--color-amber-text)' : 'var(--text-secondary)', fontFamily: 'Inter, system-ui, sans-serif' }}>
          {outcome.tone === 'warning'
            ? <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
            : <Info size={13} className="mt-0.5 shrink-0" aria-hidden="true" />}
          <span>{outcome.text}</span>
        </p>
      )}

      {hasBody && flags.length > 0 && (
        // Above the text, not after it: a flag at the end of a 500-word section is a flag nobody sees.
        <ul className="list-none m-0 p-0 mb-3 flex flex-col gap-1.5" aria-label={`${flags.length} flag${flags.length === 1 ? '' : 's'} on ${label}`}>
          {flags.map(flag => (
            <li key={flag.id} className="flex items-start gap-2 text-[13px] leading-[1.45] rounded-lg px-3 py-2 bg-white"
              style={{ border: '1px solid var(--color-amber)', color: 'var(--color-amber-text)' }}>
              <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <span><b className="font-semibold">{FLAG_LABEL[flag.kind]}:</b> {flag.message}</span>
                {flag.claims && (
                  <FlaggedClaims claims={flag.claims} onShow={onShowClaim && (claim => onShowClaim(section.code, claim))}
                    onFix={() => onOpenGuided(section.code)} onDismiss={onDismissFlag} />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {uncosted > 0 && (
        <p className="m-0 mb-3 text-[13px] leading-[1.45] rounded-lg px-3 py-2" style={{ background: 'var(--surface-rail)', color: 'var(--text-secondary)', fontFamily: 'Inter, system-ui, sans-serif' }}>
          <b className="font-semibold" style={{ color: 'var(--text-primary)' }}>{uncosted} budget line{uncosted === 1 ? '' : 's'} still need{uncosted === 1 ? 's' : ''} a cost.</b>{' '}
          Type your rates into the table below; the subtotal covers costed items only until then.
        </p>
      )}

      <div ref={bodyRef}>
        {status === 'locked' && (
          <p className="flex items-start gap-2 text-[13px] m-0" style={{ color: 'var(--text-secondary)' }}>
            <Lock size={13} className="mt-0.5 shrink-0" aria-hidden="true" /> {lockedReason}
          </p>
        )}

        {(status === 'not_started' || status === 'up_next') && (
          <div className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            {section.isApplicableForMethodology === false
              ? <p className="m-0">{section.notApplicableReason || 'This section is not needed for this study.'}</p>
              : <p className="m-0 italic" style={{ fontFamily: 'Georgia, serif' }}>{SECTION_PROMPTS[section.code]?.prompt ?? 'Not drafted yet.'}</p>}
            {section.isApplicableForMethodology !== false && (status === 'up_next' ? (
              // The agent drafts it in order: a quiet line, and a small way to start it now.
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
                <span>The agent drafts this in order</span>
                {onDraftNow && (
                  <button type="button" onClick={() => onDraftNow(section.code)}
                    className="dm-action font-semibold hover:underline" style={{ color: 'var(--color-purple-text)' }}
                    aria-label={`Draft ${label} now`}>
                    Draft now
                  </button>
                )}
              </div>
            ) : (
              <div className="mt-2 flex flex-wrap items-center gap-2.5" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
                <button type="button" onClick={() => onDraft(section.code)} disabled={!draft.allowed}
                  aria-describedby={!draft.allowed && draft.reason ? `draft-reason-${section.code}` : undefined}
                  className="dm-action rounded-md px-2.5 py-1 text-[12px] font-semibold bg-white hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                  style={{ border: '1px solid var(--border-strong)', color: draft.allowed ? 'var(--color-purple-text)' : 'var(--text-secondary)' }}>
                  Draft this section
                </button>
                {!draft.allowed && draft.reason && <span id={`draft-reason-${section.code}`} className="text-[12px]">{draft.reason}</span>}
              </div>
            ))}
          </div>
        )}

        {status === 'writing' && <LiveDraftBody projectId={projectId} code={section.code} />}

        {hasBody && (near
          ? <SectionEditor projectId={projectId} code={section.code} content={section.content} label={label}
              editable={!isSectionHeld(section) && !rewriteReviewPending} onDemoted={onDemoted} registerFlush={registerFlush}
              onEditedApproved={onEditedApproved} onEdited={onEdited} registerReveal={registerReveal} onCheckClaim={onCheckCitations}
              citationsPending={section.citationsPendingVerification} />
          : <div aria-hidden="true" style={{ height: measured.current ?? estimateHeight(section.wordCount) }} />)}
      </div>

      {review && (
        <div className="mt-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => onApprove(section.code)} disabled={isApproving || improving}
              title={improving ? IMPROVING_DETAIL : undefined}
              className={`${actionClass} font-semibold text-white disabled:opacity-60`} style={{ background: 'var(--color-purple)' }}>
              {improving ? APPROVE_IMPROVING_LABEL : isApproving ? 'Approving…' : status === 'needs_review' || !serverApproved ? 'Approve' : 'Approve again'}
            </button>
            {status === 'stale' && onMarkReviewed && (
              <button type="button" onClick={() => onMarkReviewed(section.code)}
                className={`${actionClass} bg-white hover:bg-slate-50`}
                style={{ border: '1px solid var(--border-strong)', color: 'var(--text-primary)' }}>
                Still matches
              </button>
            )}
            {!MINIMAL_INTERACTION && (
              <button type="button" onClick={() => onRewrite(section.code)} disabled={blockedRewrite}
                title={draft.reason ?? undefined}
                className={`${actionClass} bg-white hover:bg-slate-50 disabled:opacity-60`}
                style={{ border: '1px solid var(--border-strong)', color: 'var(--text-primary)' }}>
                Rewrite
              </button>
            )}
            {flags.length > 0 && (
              <button type="button" onClick={() => onOpenGuided(section.code)}
                className={`${actionClass} bg-white hover:bg-slate-50`}
                style={{ border: '1px solid var(--border-strong)', color: 'var(--text-primary)' }}>
                Resolve flags
              </button>
            )}
          </div>
          {improving && (
            <p className="m-0 mt-2 text-[12px]" style={{ color: 'var(--text-muted)' }}>{APPROVE_WHILE_IMPROVING}</p>
          )}
          {!MINIMAL_INTERACTION && blockedRewrite && draft.reason && draft.blocker !== 'writing' && (
            <p className="m-0 mt-2 text-[12px]" style={{ color: 'var(--color-amber-text)' }}>Rewrite unavailable: {draft.reason}</p>
          )}
        </div>
      )}
    </section>
  )
}

/** Which claims a citation flag means: the sentence, the source it cites, why it was flagged, and what can be done. */
function FlaggedClaims({ claims, onShow, onFix, onDismiss }: {
  claims:     FlaggedClaim[]
  onShow?:    (claim: string) => void
  onFix:      () => void
  onDismiss?: (flagId: string) => Promise<boolean>
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const dismiss = async (flagId: string) => {
    if (busy || !onDismiss) return
    setBusy(flagId)
    try { await onDismiss(flagId) } finally { setBusy(null) }
  }
  const link = 'dm-action font-semibold underline underline-offset-2 disabled:opacity-50 disabled:no-underline'
  return (
    <ul className="list-none m-0 mt-1.5 p-0 flex flex-col gap-2" aria-label="Flagged claims">
      {claims.map(c => (
        <li key={c.flagId} className="pl-2.5 text-[12.5px]" style={{ borderLeft: '2px solid var(--color-amber)', color: 'var(--text-primary)' }}>
          <p className="m-0">“{c.claim}”</p>
          <p className="m-0" style={{ color: 'var(--text-secondary)' }}><b className="font-semibold">Source:</b> {c.source ?? 'none found in your literature'}</p>
          <p className="m-0" style={{ color: 'var(--text-secondary)' }}><b className="font-semibold">Why:</b> {c.reason}</p>
          <div className="mt-1 flex flex-wrap gap-3 text-[12px]" style={{ color: 'var(--color-purple-text)' }}>
            {onShow && <button type="button" className={link} onClick={() => onShow(c.claim)}>Show in text</button>}
            <button type="button" className={link} onClick={onFix}>Fix in Guided</button>
            {onDismiss && (
              <button type="button" className={link} disabled={busy !== null || c.keepReason !== null} title={c.keepReason ?? undefined}
                onClick={() => void dismiss(c.flagId)}>{busy === c.flagId ? 'Dismissing…' : 'Dismiss'}</button>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}

const flagsKey = (flags: SectionFlag[]) => flags.map(f => `${f.id}:${f.message}:${(f.claims ?? []).map(c => `${c.flagId}${c.claim}${c.source}${c.reason}${c.keepReason}`).join(',')}`).join('|')

/**
 * Re-renders only when something this section shows has changed, so a poll that replaces every
 * section object, or activity in another section, does not re-render the whole thesis.
 */
export const DocumentSectionBlock = memo(DocumentSectionBlockImpl, (a, b) =>
  a.status === b.status
  && a.hideHeading === b.hideHeading
  && a.unnumbered === b.unnumbered
  && a.isApproving === b.isApproving
  && a.lockedReason === b.lockedReason
  && a.draft.allowed === b.draft.allowed && a.draft.reason === b.draft.reason
  && a.section.content === b.section.content
  && a.section.title === b.section.title
  && a.section.displayCode === b.section.displayCode
  && a.section.wordCount === b.section.wordCount
  && a.section.status === b.section.status
  && a.section.lockedBy === b.section.lockedBy
  && a.section.citationsPendingVerification === b.section.citationsPendingVerification
  && a.section.improvementState === b.section.improvementState
  && a.section.generatedAt === b.section.generatedAt
  && a.projectId === b.projectId
  && a.onDemoted === b.onDemoted && a.registerFlush === b.registerFlush
  && a.onDraft === b.onDraft && a.onStop === b.onStop && a.isStopping === b.isStopping && a.onDraftNow === b.onDraftNow
  && flagsKey(a.flags) === flagsKey(b.flags)
  && (a.staleFields ?? []).join('|') === (b.staleFields ?? []).join('|')
  && a.checkState === b.checkState && a.rewriteReviewPending === b.rewriteReviewPending && a.serverApproved === b.serverApproved
  && a.onMarkReviewed === b.onMarkReviewed && a.onEditedApproved === b.onEditedApproved && a.onEdited === b.onEdited
  && a.registerReveal === b.registerReveal
  && a.onCheckCitations === b.onCheckCitations && a.onOpenRewriteReview === b.onOpenRewriteReview
  && a.onShowClaim === b.onShowClaim && a.onDismissFlag === b.onDismissFlag
  && a.onApprove === b.onApprove && a.onRewrite === b.onRewrite && a.onOpenGuided === b.onOpenGuided
  && a.registerAnchor === b.registerAnchor && a.scrollRoot === b.scrollRoot)
