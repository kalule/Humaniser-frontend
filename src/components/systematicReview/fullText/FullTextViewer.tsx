import { useEffect, useId, useMemo, useState } from 'react'
import { Loader2, Search } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { screeningLedgerApi } from '../../../api/screeningLedger'
import type { ScreeningQueueItem, ScreeningRecordText } from '../../../types/screeningLedger'
import { findInText, findSegments } from '../../../lib/fullTextAids'
import { HighlightedText } from '../../app/screening/HighlightedText'
import { btn, inputClass } from '../../literatureReview/styles'

type Load = { state: 'idle' } | { state: 'loading' } | { state: 'error' } | { state: 'ready'; text: ScreeningRecordText }

/**
 * The record's text for the reviewer to read while deciding: the extracted full text (with their own Include and Exclude terms
 * marked, or with "Find in the text" matches), or the abstract. For a record assessed on its abstract only, the abstract is the whole
 * basis and is shown as such. The text is loaded on demand and is readable by every screener on the review.
 */
export function FullTextViewer({ reviewId, item, include, exclude, highlight }: {
  reviewId: string
  item: ScreeningQueueItem
  include: readonly string[]
  exclude: readonly string[]
  highlight: boolean
}) {
  const id = useId()
  const basis = item.fullTextBasis ?? 'None'
  const [view, setView] = useState<'text' | 'abstract'>(basis === 'FullText' ? 'text' : 'abstract')
  const [load, setLoad] = useState<Load>({ state: 'idle' })
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)

  // A new record starts on its best text and an empty search.
  useEffect(() => { setView(basis === 'FullText' ? 'text' : 'abstract'); setQuery(''); setActive(0); setLoad({ state: 'idle' }) }, [item.paperId, basis])

  useEffect(() => {
    if (view !== 'text' || basis !== 'FullText') return
    let cancelled = false
    setLoad({ state: 'loading' })
    screeningLedgerApi.getRecordText(reviewId, item.paperId)
      .then(text => { if (!cancelled) setLoad({ state: 'ready', text }) })
      .catch(() => { if (!cancelled) setLoad({ state: 'error' }) })
    return () => { cancelled = true }
  }, [view, basis, reviewId, item.paperId])

  const text = load.state === 'ready' ? load.text.text : ''
  const found = useMemo(() => findInText(text, query), [text, query])
  const segments = useMemo(() => findSegments(text, found.matches), [text, found.matches])
  useEffect(() => { setActive(0) }, [query])
  useEffect(() => {
    if (found.matches.length > 0) document.getElementById(`${id}-m${active}`)?.scrollIntoView?.({ block: 'center' })
  }, [active, found.matches.length, id])

  const step = (delta: number) => setActive(a => (found.matches.length === 0 ? 0 : (a + delta + found.matches.length) % found.matches.length))

  return (
    <div>
      {basis === 'FullText' && (
        <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Which text to read">
          {(['text', 'abstract'] as const).map(v => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}
              className={cn('rounded-md px-2.5 py-1 text-[13px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40',
                view === v ? 'bg-purple-tint text-purple-text' : 'text-slate-700 hover:bg-slate-100')}>
              {v === 'text' ? 'Full text' : 'Abstract'}
            </button>
          ))}
          {view === 'text' && load.state === 'ready' && (
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <label htmlFor={`${id}-find`} className="sr-only">Find in the text</label>
              <div className="relative">
                <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-600" aria-hidden />
                <input id={`${id}-find`} value={query} onChange={e => setQuery(e.target.value)} placeholder="Find in the text"
                  className={cn(inputClass, 'w-48 py-1 pl-7 text-[13px]')} />
              </div>
              {query.trim().length >= 2 && (
                <>
                  <span aria-live="polite" className="text-[13px] text-slate-800">
                    {found.matches.length === 0 ? 'No matches' : `${active + 1} of ${found.matches.length}${found.capped ? '+' : ''}`}
                  </span>
                  <button type="button" className={btn.small} onClick={() => step(-1)} disabled={found.matches.length === 0}>Previous</button>
                  <button type="button" className={btn.small} onClick={() => step(1)} disabled={found.matches.length === 0}>Next match</button>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {view === 'abstract' || basis !== 'FullText' ? (
        <div className="max-h-[360px] overflow-y-auto text-[14px] leading-relaxed text-slate-900">
          {basis === 'None' && <p className="mb-2 text-[13px] text-slate-700">Abstract, for reference:</p>}
          {item.hasAbstract
            ? <p className="whitespace-pre-line"><HighlightedText text={item.abstract ?? ''} include={include} exclude={exclude} enabled={highlight} /></p>
            : <p className="italic text-slate-700">No abstract is available for this record.</p>}
        </div>
      ) : load.state === 'loading' || load.state === 'idle' ? (
        <p className="flex items-center gap-2 py-6 text-[13px] text-slate-800" role="status"><Loader2 size={14} className="animate-spin" aria-hidden /> Loading the full text…</p>
      ) : load.state === 'error' ? (
        <p role="alert" className="py-4 text-[13px] text-red-800">
          Couldn't load the full text. <button type="button" className={btn.link} onClick={() => setView('abstract')}>Read the abstract</button>, or reload the page.
        </p>
      ) : text.trim() === '' ? (
        <p className="py-4 text-[13px] text-slate-800">
          A PDF was uploaded but no readable text could be extracted from it (a scanned PDF, for example). Open the source to read it, or upload a text-based copy.
        </p>
      ) : (
        <div>
          <div role="region" aria-label="Full text" tabIndex={0}
            className="max-h-[440px] overflow-y-auto whitespace-pre-wrap rounded-md border border-slate-200 bg-white p-3 text-[14px] leading-relaxed text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
            {query.trim().length >= 2
              ? segments.map((seg, i) => seg.match === null
                ? <span key={i}>{seg.text}</span>
                : <mark key={i} id={`${id}-m${seg.match}`} className={cn('rounded-sm px-0.5 text-slate-900', seg.match === active ? 'bg-amber-300 underline' : 'bg-amber-100')}>{seg.text}</mark>)
              : <HighlightedText text={text} include={include} exclude={exclude} enabled={highlight} />}
          </div>
          {load.state === 'ready' && load.text.truncated && (
            <p className="mt-1 text-[13px] text-amber-text">This text is very long, so only the first part is shown here. Open the source to read the rest.</p>
          )}
        </div>
      )}
    </div>
  )
}
