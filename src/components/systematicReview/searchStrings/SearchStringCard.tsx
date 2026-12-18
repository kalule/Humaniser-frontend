import { useEffect, useId, useState } from 'react'
import { AlertTriangle, ChevronDown, Loader2, Trash2 } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import { systematicReviewApi } from '../../../api/systematicReview'
import type { EligibilityCriterion, SearchCount, SearchStringItem } from '../../../types/systematicReview'
import {
  MAX_RECORDS_PER_SEARCH, MAX_TOTAL_RECORDS, MIN_RECORDS_PER_SEARCH, RECORDS_PER_SEARCH,
  buildQuery, clampPerSearchCap, databaseNote, labelGroups, parseQuery, searchStatus, validateQuery, type ConceptGroup,
} from '../../../lib/searchQuery'
import { btn, inputClass } from '../../literatureReview/styles'
import { useSaveTracker } from '../saveTracker'
import { ConceptGroupEditor } from './ConceptGroupEditor'

type Mode = 'concepts' | 'text'

/**
 * One search. Collapsed it is a name, a one-line preview and a status in words. Expanded, it is edited as concepts (the default
 * whenever the text has that shape) or as raw text, with inline checks, how each chosen database reads it, and a free result
 * count where the database can give one.
 */
export function SearchStringCard({ reviewId, item, index, criteria, sources, readOnly, amendmentReason, defaultExpanded, effectiveCap, isBudgetSplit, onDelete }: {
  reviewId: string
  item: SearchStringItem
  index: number
  criteria: EligibilityCriterion[]
  sources: string[]
  readOnly: boolean
  amendmentReason: string | null
  defaultExpanded?: boolean
  effectiveCap?: number
  isBudgetSplit?: boolean
  onDelete: (item: SearchStringItem, index: number) => void
}) {
  const store = useSystematicReviewStore()
  const tracker = useSaveTracker()
  const id = useId()
  const parsed = parseQuery(item.queryText)
  const [expanded, setExpanded] = useState(!!defaultExpanded)
  const [mode, setMode] = useState<Mode>(parsed.ok ? 'concepts' : 'text')
  const [text, setText] = useState(item.queryText)
  const [groups, setGroups] = useState<ConceptGroup[]>(parsed.ok ? parsed.groups : [])
  const [counts, setCounts] = useState<SearchCount[] | null>(null)
  const [counting, setCounting] = useState(false)
  const [countError, setCountError] = useState(false)
  const configuredCap = clampPerSearchCap(item.maxResults)
  const [maxResultsInput, setMaxResultsInput] = useState(String(configuredCap))

  useEffect(() => {
    setMaxResultsInput(String(clampPerSearchCap(item.maxResults)))
  }, [item.maxResults])

  // Server text changed (regenerate, undo, another tab): show it, unless it is what the local groups already build.
  useEffect(() => {
    setText(item.queryText)
    setCounts(null)
    setGroups(prev => {
      if (buildQuery(prev) === item.queryText.trim()) return prev
      const p = parseQuery(item.queryText)
      return p.ok ? p.groups : prev
    })
  }, [item.queryText])

  const save = (queryText: string) => {
    if (queryText.trim() === item.queryText.trim()) return
    void tracker.track(() => store.updateSearchString(reviewId, item.id, queryText, amendmentReason)).catch(() => {})
  }

  const saveMaxResults = (raw: string) => {
    const parsedNum = Number(raw)
    const clamped = clampPerSearchCap(Number.isFinite(parsedNum) ? parsedNum : RECORDS_PER_SEARCH)
    setMaxResultsInput(String(clamped))
    if (clamped === configuredCap) return
    const currentQuery = mode === 'text' ? text : (buildQuery(groups) || item.queryText)
    void tracker.track(() => store.updateSearchString(reviewId, item.id, currentQuery, amendmentReason, clamped)).catch(() => {})
  }

  const shownCap = effectiveCap ?? configuredCap

  const check = validateQuery(mode === 'text' ? text : buildQuery(groups) || item.queryText)
  const textParse = parseQuery(text)
  const status = searchStatus(item)
  const title = `Search ${index + 1}`
  const labels = labelGroups(groups, criteria.filter(c => c.searchStringUse === 'DatabaseFilter'))

  const switchMode = (next: Mode) => {
    if (next === mode) return
    if (next === 'concepts') {
      if (!textParse.ok) return
      setGroups(textParse.groups)
    } else {
      setText(buildQuery(groups) || item.queryText)
    }
    setMode(next)
  }

  const countResults = async () => {
    setCounting(true)
    setCountError(false)
    try { setCounts(await systematicReviewApi.previewSearchCount(reviewId, item.id)) } catch { setCountError(true) } finally { setCounting(false) }
  }

  return (
    <article aria-label={title} className="rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center gap-2 px-3 py-2.5 sm:px-4">
        <button
          type="button" aria-expanded={expanded} aria-controls={`${id}-panel`} onClick={() => setExpanded(v => !v)}
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40"
        >
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="text-[14px] font-semibold text-slate-900">{title}</span>
              <span className={cn('rounded-full border px-2 py-0.5 text-[12px] font-medium',
                status.tone === 'error' ? 'border-red-300 bg-red-50 text-red-800' : status.tone === 'muted' ? 'border-slate-300 bg-slate-50 text-slate-700' : 'border-purple-accent/40 bg-purple-tint text-purple-text')}>
                {status.label}
              </span>
            </span>
            <span className={cn('block truncate font-mono text-[12px]', item.queryText ? 'text-slate-700' : 'italic text-slate-600')}>
              {item.queryText || 'No search yet'}
            </span>
          </span>
          <ChevronDown size={16} aria-hidden className={cn('shrink-0 text-slate-600 transition-transform', expanded && 'rotate-180')} />
          <span className="sr-only">{expanded ? 'Collapse' : 'Expand'}</span>
        </button>
        {!readOnly && (
          <button
            type="button" onClick={() => onDelete(item, index)} aria-label={`Delete ${title}`} title={`Delete ${title}`}
            className="shrink-0 rounded-md p-1.5 text-slate-600 outline-none hover:bg-red-50 hover:text-red-700 focus-visible:ring-2 focus-visible:ring-purple-accent/40"
          >
            <Trash2 size={15} aria-hidden />
          </button>
        )}
      </div>

      {expanded && (
        <div id={`${id}-panel`} className="space-y-4 border-t border-slate-100 px-3 pb-4 pt-3 sm:px-4">
          <fieldset>
            <legend className="sr-only">How to edit {title}</legend>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5" role="radiogroup" aria-label={`How to edit ${title}`}>
              {(['concepts', 'text'] as const).map(m => {
                const unavailable = m === 'concepts' && mode === 'text' && !textParse.ok
                return (
                  <label key={m} className={cn('cursor-pointer rounded-md px-3 py-1 text-[13px] font-medium focus-within:ring-2 focus-within:ring-purple-accent/40',
                    mode === m ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-700', unavailable && 'cursor-not-allowed opacity-60')}>
                    <input type="radio" className="sr-only" name={`${id}-mode`} checked={mode === m} disabled={unavailable} onChange={() => switchMode(m)} />
                    {m === 'concepts' ? 'Concepts' : 'Query text'}
                  </label>
                )
              })}
            </div>
            {mode === 'text' && !textParse.ok && (
              <p className="mt-1 text-[12px] text-slate-600">The concept editor isn't available for this search. {'reason' in textParse ? textParse.reason : ''}</p>
            )}
          </fieldset>

          {mode === 'concepts' ? (
            <ConceptGroupEditor
              groups={groups} labels={labels} disabled={readOnly} onDirty={tracker.markDirty}
              onChange={next => { setGroups(next); save(buildQuery(next)) }}
            />
          ) : (
            <div>
              <label htmlFor={`${id}-text`} className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-slate-700">Query text</label>
              <textarea
                id={`${id}-text`} rows={4} value={text} disabled={readOnly}
                aria-invalid={check.errors.length > 0} aria-describedby={`${id}-check`}
                onChange={e => { setText(e.target.value); tracker.markDirty() }}
                onBlur={() => save(text)}
                className={cn(inputClass, 'resize-y font-mono text-[13px]')}
              />
            </div>
          )}

          <div id={`${id}-check`} aria-live="polite">
            {check.errors.length > 0 && (
              <ul className="space-y-0.5" role="alert">
                {check.errors.map(e => <li key={e} className="flex items-start gap-1.5 text-[13px] text-red-800"><AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden />{e}</li>)}
              </ul>
            )}
            {check.errors.length === 0 && check.warnings.length > 0 && (
              <ul className="space-y-0.5">
                {check.warnings.map(w => <li key={w} className="flex items-start gap-1.5 text-[13px] text-amber-text"><AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden />{w}</li>)}
              </ul>
            )}
          </div>

          {mode === 'concepts' && item.queryText && (
            <p className="break-words rounded-md bg-slate-50 px-2.5 py-1.5 font-mono text-[12px] text-slate-800"><span className="sr-only">Query text: </span>{item.queryText}</p>
          )}

          <div className="flex flex-wrap items-center gap-2 text-[12px] text-slate-700">
            <label htmlFor={`${id}-max`} className="font-medium text-slate-800">Records per search ({MIN_RECORDS_PER_SEARCH}–{MAX_RECORDS_PER_SEARCH})</label>
            <input
              id={`${id}-max`} type="number" min={MIN_RECORDS_PER_SEARCH} max={MAX_RECORDS_PER_SEARCH} step={25}
              value={maxResultsInput} disabled={readOnly}
              onChange={e => setMaxResultsInput(e.target.value)}
              onBlur={() => saveMaxResults(maxResultsInput)}
              className="w-20 rounded-md border border-slate-300 bg-white px-2 py-1 text-[13px] tabular-nums text-slate-900 outline-none focus:border-purple-accent focus:ring-2 focus:ring-purple-accent/25 disabled:bg-slate-50"
            />
            {isBudgetSplit && effectiveCap != null && (
              <span className="text-amber-text">Effective: up to {effectiveCap} (450-record review budget split evenly)</span>
            )}
          </div>

          {item.queryText.trim() && (
            <section aria-labelledby={`${id}-db`} className="rounded-lg border border-slate-200 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <h4 id={`${id}-db`} className="mr-auto text-[13px] font-semibold text-slate-900">How each database reads this search</h4>
                <button type="button" className={btn.small} onClick={() => void countResults()} disabled={counting || check.errors.length > 0}>
                  {counting && <Loader2 size={13} className="animate-spin" aria-hidden />} Count results
                </button>
              </div>
              <p className="mt-0.5 text-[12px] text-slate-600">Counting is free. Fetch takes up to {shownCap} per search · {MAX_TOTAL_RECORDS} max.</p>
              {countError && <p role="alert" className="mt-1 text-[13px] text-red-800">Couldn't count results just now. Try again.</p>}
              <dl className="mt-2 space-y-1.5 text-[13px]" aria-live="polite">
                {sources.map(source => {
                  const c = counts?.find(x => x.source === source)
                  return (
                    <div key={source}>
                      <dt className="font-medium text-slate-900">
                        {source}
                        {c?.count != null && (
                          <span className="ml-2 font-normal text-slate-800">
                            {c.count.toLocaleString()} records{c.capped ? `; Fetch takes the first ${shownCap} by relevance` : ''}
                          </span>
                        )}
                        {c && c.count == null && c.note && <span className="ml-2 font-normal text-slate-600">{c.note}</span>}
                      </dt>
                      <dd className="text-slate-700">{databaseNote(source, item.queryText)}</dd>
                    </div>
                  )
                })}
              </dl>
            </section>
          )}
        </div>
      )}
    </article>
  )
}
