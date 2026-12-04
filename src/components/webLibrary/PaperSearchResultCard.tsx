import { useState, type MouseEvent } from 'react'
import { AlertTriangle, ExternalLink, BookMarked, Bookmark, Check } from 'lucide-react'
import { cn } from '../../lib/utils'
import type { PaperSearchResult } from '../../types/webLibrary'
import { cautionText, contentLabel, sourceLabel, workTypeLabel } from '../../lib/paperSearchLabels'
import { displayTitle } from '../../lib/paper/titleCase'
import { mapPaperType } from '../../lib/paper/canonicalPaper'
import { CitePopover } from './CitePopover'

interface PaperSearchResultCardProps {
  result: PaperSearchResult
  /** Best-effort client-side duplicate match (DOI, else normalised title) against
   *  the currently loaded library — the server's own isSaved only reflects an
   *  exact canonical-id match. */
  alreadyInLibrary?: boolean
  /** Unsaved: opens the collection-picker + confirm ("Add to Library") flow.
   *  Already saved: reopens the same picker, pre-checked, to edit collection membership. */
  onSave: () => void
  onDetails: () => void
  /** Where the title link points (the ?paper= deep link), so it can be copied or opened in a new tab. */
  detailsHref?: string
  /** The paper open in the details panel: highlighted, and marked as the current item. */
  selected?: boolean
  /** True when the paper is known to be open access. Absent when the search does not say. */
  openAccess?: boolean
}

const MAX_AUTHORS = 3
const badge = 'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium leading-4'

/** One search result as a list row: what it is, who wrote it, where it came from, then the actions. */
export function PaperSearchResultCard({ result, alreadyInLibrary = false, onSave, onDetails, detailsHref, selected = false, openAccess }: PaperSearchResultCardProps) {
  const [expanded, setExpanded] = useState(false)
  const shownAuthors = result.authors.slice(0, MAX_AUTHORS).join(', ')
  const moreAuthors = Math.max(0, result.authors.length - MAX_AUTHORS)
  const isSaved = result.isSaved || alreadyInLibrary
  const type = workTypeLabel(result.workType)
  const isPreprint = mapPaperType(result.workType) === 'preprint'
  const content = contentLabel(result.contentLevel)
  const caution = cautionText(result.caution)

  // A plain click opens the panel; a modified click or middle click is left to the browser, as for any link.
  const open = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault(); onDetails()
  }

  return (
    <article aria-current={selected || undefined} className={cn('py-4', selected && 'rounded-lg bg-purple-tint/30 -mx-2 px-2')}>
      <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
        {type && <span className={cn(badge, isPreprint ? 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200' : 'bg-slate-100 text-slate-700')}>{type}</span>}
        <span title={content.title} className={cn(badge, result.contentLevel === 'pdf' ? 'bg-sky-50 text-sky-800' : result.contentLevel === 'abstract' ? 'bg-slate-100 text-slate-700' : 'bg-slate-50 text-slate-600')}>{content.label}</span>
        {openAccess && <span className={cn(badge, 'bg-green-tint text-green-text')}><Check size={11} aria-hidden />Open access</span>}
        {result.citationCount != null && <span className={cn(badge, 'bg-slate-100 text-slate-700')}>Cited by {result.citationCount.toLocaleString()}</span>}
        {result.isRetracted && <span className={cn(badge, 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-200')}>Retracted</span>}
        {sourceLabel(result.sourceEngine) && <span className="ml-auto text-[11px] text-slate-500">via {sourceLabel(result.sourceEngine)}</span>}
      </div>

      <h3 className="text-[15px] font-semibold leading-snug">
        <a
          href={detailsHref ?? `?paper=${encodeURIComponent(result.canonicalId)}`}
          onClick={open}
          data-paper-title={result.canonicalId}
          className="rounded text-slate-900 underline-offset-2 decoration-purple-accent/50 hover:text-purple-deep hover:underline focus-visible:text-purple-deep focus-visible:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40"
        >
          {displayTitle(result.title)}
        </a>
      </h3>
      <p className="text-[12.5px] text-slate-700 mt-1">
        <span title={moreAuthors ? result.authors.join(', ') : undefined}>
          {shownAuthors || 'Author unknown'}{moreAuthors > 0 && <span className="text-slate-600"> +{moreAuthors} more</span>}
        </span>
        {result.year ? ` · ${result.year}` : ''}
        {result.journal && <span className="text-slate-600 italic"> · {result.journal}</span>}
      </p>

      {result.unmatchedSubjects && result.unmatchedSubjects.length > 0 && (
        <p className="mt-1.5 text-[12px] text-slate-600">
          <span className="font-medium text-slate-700">Partly matches</span>
          {' · '}does not mention {result.unmatchedSubjects.join(', ')}
        </p>
      )}

      {caution && (
        <p role="note" className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[12px] leading-snug text-amber-800">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {caution}
        </p>
      )}

      {result.abstract && (
        <div className="mt-2 max-w-[80ch]">
          <p className={cn('text-[12.5px] text-slate-700 leading-relaxed', !expanded && 'line-clamp-2')}>
            {result.abstract}
          </p>
          <button
            onClick={() => setExpanded(v => !v)}
            aria-expanded={expanded}
            className="text-[12px] font-medium text-purple-accent hover:text-purple-deep transition-colors mt-0.5"
          >
            {expanded ? 'Show less' : 'Show more'}
          </button>
        </div>
      )}

      <div className="flex items-center flex-wrap gap-x-3 gap-y-2 mt-2.5">
        {result.doi && <span className="text-[11px] text-slate-600 mr-auto truncate max-w-full">DOI {result.doi}</span>}
        {!result.doi && <span className="mr-auto" />}
        {result.url && (
          <a
            href={result.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 text-[12px] font-medium text-slate-600 hover:text-slate-800 transition-colors"
          >
            <ExternalLink size={12} /> View source
          </a>
        )}
        <CitePopover paper={result} workId={result.canonicalId} warning={caution} />
        {isSaved ? (
          <button
            onClick={onSave}
            title={result.isSaved ? 'In your library. Click to manage collections.' : 'Looks like it is already in your library'}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium bg-green-tint text-green-text hover:opacity-80 transition-opacity"
          >
            <BookMarked size={12} /> Saved
          </button>
        ) : (
          <button
            onClick={onSave}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium bg-purple-accent hover:bg-purple-deep text-white transition-colors"
          >
            <Bookmark size={12} /> Save
          </button>
        )}
      </div>
    </article>
  )
}
