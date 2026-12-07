import { useEffect, useRef } from 'react'
import { BookOpen, Check, ChevronRight, CircleDashed, Clock, Contrast, FileText, Loader2 } from 'lucide-react'
import { cn } from '../../lib/utils'
import {
  ESSAY_PHASES, SELECTED_SOURCES_NOTE, essayPartStatus, essaySourceSummary,
  type EssayCoverageState, type EssayPart, type EssaySearchSummary, type EssayStatusTone,
} from '../../lib/essayProgress'
import type { EssaySourceBrief } from '../../types/workbench'

export interface EssayProgressPanelProps {
  topic: string
  academicLevel: string
  wordCount: number
  /** The furthest phase reached (0-2); it never moves back. */
  phase: number
  /** What is happening now, from the stage the stream last sent. */
  detail: string | null
  /** The raw stage the stream last sent ("name" or "name:count"), for the per-part states and the activity lines. */
  stage: string | null
  elapsedText: string
  /** An honest range from measured runs ("usually 3 to 4 minutes"), never a percentage. */
  timeEstimate: string
  /** The parts of the question, once the stream has sent them. Empty with an older server. */
  parts: EssayPart[]
  /** The latest coverage state per part id. A part with no entry has not been assessed yet. */
  coverage: Record<string, EssayCoverageState>
  /** Distinct sources the assessment kept per part id, when the server counts them. */
  partSources: Record<string, number | null | undefined>
  /** What the main search returned before checking, when the server sends it. */
  search: EssaySearchSummary | null
  /** Sources that passed evidence checking so far, in the order found. */
  sources: EssaySourceBrief[]
  /** True once the unchecked draft is in the editor and citations are being checked. */
  draftReady: boolean
  onViewDraft?: () => void
}

/** Icon for a part's state. Every state also has its text next to it, so the icon is never the only signal. None looks like a radio button. */
function StatusIcon({ tone }: { tone: EssayStatusTone }) {
  const common = { size: 14, className: 'mt-[2px] shrink-0', 'aria-hidden': true } as const
  switch (tone) {
    case 'supported': return <Check {...common} className={cn(common.className, 'text-emerald-600')} data-state="supported" />
    case 'partial': return <Contrast {...common} className={cn(common.className, 'text-slate-500')} data-state="partial" />
    case 'unsupported': return <CircleDashed {...common} className={cn(common.className, 'text-slate-400')} data-state="unsupported" />
    case 'active': return <Loader2 {...common} className={cn(common.className, 'text-purple-500 motion-safe:animate-spin')} data-state="active" />
    default: return <Clock {...common} className={cn(common.className, 'text-slate-400')} data-state="waiting" />
  }
}

/**
 * The essay progress screen in the Write with AI dialog. Shows only what the pipeline has established: the phase reached, the stage's own
 * counts, each part of the question with what is happening to it, what the search returned and the sources accepted so far. No
 * percentages; the only time shown is the elapsed clock and a range from measured runs.
 */
export function EssayProgressPanel({
  topic, academicLevel, wordCount, phase, detail, stage, elapsedText, timeEstimate,
  parts, coverage, partSources, search, sources, draftReady, onViewDraft,
}: EssayProgressPanelProps) {
  const withEvidence = parts.filter(p => coverage[p.id] === 'supported').length
  const sourceSummary = essaySourceSummary(search, sources.length)
  const currentRef = useRef<HTMLLIElement>(null)
  const draftRef = useRef<HTMLDivElement>(null)

  // Keep the step that is running in view as the list grows; when the draft is ready, bring its notice into view instead.
  useEffect(() => {
    const target = draftReady ? draftRef.current : currentRef.current
    target?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [phase, draftReady])

  return (
    <div className="px-6 py-6 space-y-5">
      {draftReady && (
        <div ref={draftRef} role="status" className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
          <FileText size={18} className="shrink-0 text-emerald-700" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-emerald-900">Draft ready, checking citations</p>
            <p className="text-[12px] text-emerald-800">Your draft is in the editor. It stays read-only until each citation has been checked.</p>
          </div>
          {onViewDraft && (
            <button type="button" onClick={onViewDraft}
              className="shrink-0 rounded-lg bg-emerald-700 px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-emerald-800">
              View draft
            </button>
          )}
        </div>
      )}

      {topic.trim() && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Writing</p>
          <p className="mt-0.5 line-clamp-2 text-[13px] text-slate-700">{topic.trim()}</p>
          <p className="mt-1 text-[11px] text-slate-500">Essay · {academicLevel} · {wordCount.toLocaleString()} words · {timeEstimate}</p>
        </div>
      )}

      <div className="rounded-xl border border-purple-200 bg-purple-50 px-4 py-4">
        {/* The one live region: the phase and what is happening in it. The clock is left out so it is not read out every second. */}
        <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {draftReady ? 'Draft ready, checking citations' : `${ESSAY_PHASES[phase]}${detail ? `. ${detail}` : ''}`}
        </p>
        <ol className="space-y-3">
          {ESSAY_PHASES.map((label, i) => {
            const done = i < phase
            const current = i === phase
            return (
              <li key={label} ref={current ? currentRef : undefined} aria-current={current ? 'step' : undefined}>
                <div className={cn('flex items-center gap-2 text-[14px]', current ? 'font-semibold text-purple-text' : done ? 'text-slate-600' : 'text-slate-400')}>
                  {current ? <Loader2 size={15} className="motion-safe:animate-spin shrink-0" aria-hidden />
                    : done ? <Check size={15} className="shrink-0 text-emerald-600" aria-hidden />
                    : <span className="flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded bg-slate-200 text-[10px] font-semibold text-slate-500" aria-hidden>{i + 1}</span>}
                  <span>{label}</span>
                  <span className="sr-only">{current ? ' (in progress)' : done ? ' (done)' : ' (next)'}</span>
                  {current && <span className="ml-auto shrink-0 tabular-nums text-[12px] font-normal text-slate-500" aria-hidden>{elapsedText}</span>}
                </div>
                {current && (draftReady || detail) && (
                  <p className="mt-1 ml-[23px] text-[12px] text-slate-500">{draftReady ? 'Checking each citation against its source…' : detail}</p>
                )}
                {i === 1 && parts.length > 0 && (
                  <div className="mt-2 ml-[23px]">
                    <p className="text-[11px] font-semibold text-slate-500">
                      Parts of your question{withEvidence > 0 ? ` · evidence found for ${withEvidence} of ${parts.length}` : ''}
                    </p>
                    <ul className="mt-1 space-y-1.5" aria-label="Parts of your question">
                      {parts.map(part => {
                        const status = essayPartStatus(coverage[part.id] ?? 'unknown', partSources[part.id], stage, phase)
                        return (
                          <li key={part.id} className="flex items-start gap-2" data-testid={`part-${part.id}`}>
                            <StatusIcon tone={status.tone} />
                            <span className="min-w-0 text-[12px] font-normal leading-snug text-slate-700">
                              <span className="line-clamp-2 break-words">{part.label}</span>
                              <span className={cn('block text-[11px]',
                                status.tone === 'supported' ? 'text-emerald-700' : status.tone === 'active' ? 'text-purple-text' : 'text-slate-500')}>
                                {status.text}
                              </span>
                            </span>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      </div>

      {/* One plain line of established facts (what the search found, how many were selected); the list itself is collapsed by default
          so the stages stay in view without scrolling. Absent until there is a fact to show. */}
      {sourceSummary && (
        <div className="rounded-xl border border-slate-200 px-4 py-3">
          <p className="flex items-center gap-2 text-[12px] text-slate-600" data-testid="source-summary">
            <BookOpen size={13} className="shrink-0 text-slate-400" aria-hidden />
            <span>{sourceSummary}</span>
          </p>
          {sources.length > 0 && (
            <details className="group mt-1.5" data-testid="source-list">
              <summary className="flex cursor-pointer list-none items-center gap-1 text-[12px] font-medium text-purple-text [&::-webkit-details-marker]:hidden">
                <ChevronRight size={13} className="shrink-0 transition-transform group-open:rotate-90" aria-hidden />
                <span className="group-open:hidden">View sources</span>
                <span className="hidden group-open:inline">Hide sources</span>
              </summary>
              <p className="mt-1.5 text-[11px] text-slate-500">{SELECTED_SOURCES_NOTE}</p>
              <ul className="mt-1.5 max-h-56 space-y-1.5 overflow-y-auto pr-1" aria-label="Selected sources">
                {sources.map(source => (
                  <li key={source.sourceId} className="break-words text-[12px] leading-snug text-slate-600">
                    {source.title}
                    {(source.firstAuthor || source.year) && (
                      <span className="text-slate-400"> · {[source.firstAuthor, source.year].filter(Boolean).join(', ')}</span>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      <p className="text-[12px] text-slate-500 text-center">You can close this window; writing continues in the editor.</p>
    </div>
  )
}
