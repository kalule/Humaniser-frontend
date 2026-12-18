import { useEffect, useId, useState } from 'react'
import { AlertTriangle, Check, ChevronDown, Star } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import type { KnownStudy, ReviewProtocol, SourceAvailability } from '../../../types/systematicReview'
import {
  SOURCE_CATALOGUE, endDateOf, recommendSources, startDateOf, validateYearRange, yearOf,
} from '../../../lib/systematicReviewEligibility'
import { inputClass } from '../../literatureReview/styles'
import { Notice } from '../../literatureReview/ui'
import { useSaveTracker } from '../saveTracker'

const parseYear = (s: string): number | null => (s.trim() === '' ? null : Number(s))

const DOI = /\b(10\.\d{4,9}\/\S+)/i

/** One known study per line: its title, with its DOI anywhere on the line if known. */
export function parseKnownStudies(text: string): KnownStudy[] {
  return text.split('\n').map(l => l.trim()).filter(Boolean).map(line => {
    const doi = line.match(DOI)?.[1]?.replace(/[.,;)]+$/, '') ?? null
    // Only a line that carried a DOI loses its trailing "| doi:" or doi.org prefix; a title may itself end in the word "DOI".
    const title = doi
      ? line.replace(line.match(DOI)![0], '').replace(/\s*(\||doi:?|https?:\/\/(dx\.)?doi\.org\/)\s*$/i, '').replace(/[\s|,;-]+$/, '').trim()
      : line
    return { title: title || doi || line, doi }
  })
}

export const formatKnownStudies = (list: readonly KnownStudy[] | null | undefined) =>
  (list ?? []).map(k => (k.doi ? `${k.title} | ${k.doi}` : k.title)).join('\n')

/**
 * The one place sources and selection filters are edited. Sources show their selected state with a tick and the word
 * "Selected", not colour alone; the ones that suit the question are marked Recommended. Filters remove records before
 * screening, so each one says so, and Min citations sits behind an "Advanced, not recommended" disclosure.
 */
export function SourcesFiltersPanel({ reviewId, protocol, question, readOnly, amendmentReason, availability, onAddTimePeriod }: {
  reviewId: string
  protocol: ReviewProtocol
  question: string | null
  readOnly: boolean
  amendmentReason: string | null
  availability: SourceAvailability[] | null
  /** Offered when years are set: turn the filter into a Time period criterion screening can apply too. */
  onAddTimePeriod?: (from: number | null, to: number | null) => void
}) {
  const store = useSystematicReviewStore()
  const tracker = useSaveTracker()
  const id = useId()
  const [from, setFrom] = useState(yearOf(protocol.dateRangeStart)?.toString() ?? '')
  const [to, setTo] = useState(yearOf(protocol.dateRangeEnd)?.toString() ?? '')
  const [minCitations, setMinCitations] = useState(String(protocol.minCitations))
  const [advanced, setAdvanced] = useState(protocol.minCitations > 0)
  const [rationale, setRationale] = useState(protocol.dateRangeRationale ?? '')
  const [known, setKnown] = useState(formatKnownStudies(protocol.knownStudies))

  useEffect(() => {
    setFrom(yearOf(protocol.dateRangeStart)?.toString() ?? '')
    setTo(yearOf(protocol.dateRangeEnd)?.toString() ?? '')
    setMinCitations(String(protocol.minCitations))
    setRationale(protocol.dateRangeRationale ?? '')
  }, [protocol.dateRangeStart, protocol.dateRangeEnd, protocol.minCitations, protocol.dateRangeRationale])

  useEffect(() => { setKnown(formatKnownStudies(protocol.knownStudies)) }, [protocol.knownStudies])

  const recommended = recommendSources(question)
  const yearError = validateYearRange(parseYear(from), parseYear(to))

  const hasYearLimit = parseYear(from) != null || parseYear(to) != null
  // Reviewer finding A1: a publication-year limit must be justified; the reason is printed in Methods and the server refuses one without it.
  const rationaleMissing = hasYearLimit && !rationale.trim()

  const save = (patch: Partial<ReviewProtocol>) =>
    tracker.track(() => store.updateProtocol(reviewId, {
      databasesSearched: protocol.databasesSearched,
      dateRangeStart: protocol.dateRangeStart,
      dateRangeEnd: protocol.dateRangeEnd,
      minCitations: protocol.minCitations,
      abstractRequired: protocol.abstractRequired,
      language: protocol.language ?? null,
      dateRangeRationale: protocol.dateRangeRationale ?? null,
      amendmentReason,
      ...patch,
    })).catch(() => {})

  const toggle = (name: string) => {
    const selected = protocol.databasesSearched.includes(name)
    void save({ databasesSearched: selected ? protocol.databasesSearched.filter(s => s !== name) : [...protocol.databasesSearched, name] })
  }

  const saveYears = () => {
    if (yearError) return
    const start = startDateOf(parseYear(from))
    const end = endDateOf(parseYear(to))
    const changed = start !== protocol.dateRangeStart || end !== protocol.dateRangeEnd
    const reason = rationale.trim()
    if (changed && (start || end) && !reason) return // waits for the reason; the field says so
    if (changed || (reason && reason !== (protocol.dateRangeRationale ?? '')))
      void save({ dateRangeStart: start, dateRangeEnd: end, dateRangeRationale: start || end ? reason : null })
  }

  const saveKnown = () => {
    const list = parseKnownStudies(known)
    if (formatKnownStudies(list) === formatKnownStudies(protocol.knownStudies)) return
    void save({ knownStudies: list })
  }

  const unavailable = (name: string) => availability?.find(a => a.name === name && !a.available)

  return (
    <section id="sources-filters" aria-labelledby={`${id}-title`} className="scroll-mt-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <h3 id={`${id}-title`} className="text-[15px] font-semibold text-slate-900">Sources and selection filters</h3>

      <fieldset className="mt-3" disabled={readOnly}>
        <legend className="text-[12px] font-semibold uppercase tracking-wide text-slate-700">Databases to search</legend>
        {protocol.databasesSearched.length === 0 && (
          <div className="mt-2"><Notice tone="warning">Choose at least one database. Recommended ones suit your question.</Notice></div>
        )}
        <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {SOURCE_CATALOGUE.map(src => {
            const selected = protocol.databasesSearched.includes(src.name)
            const blocked = unavailable(src.name)
            const isRecommended = recommended.includes(src.name)
            return (
              <li key={src.name}>
                <button
                  type="button"
                  aria-pressed={selected}
                  disabled={readOnly || (!!blocked && !selected)}
                  aria-describedby={`${id}-${src.name}-note`}
                  onClick={() => toggle(src.name)}
                  className={cn(
                    'flex h-full w-full flex-col items-start rounded-lg border px-3 py-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-purple-accent/40 disabled:cursor-not-allowed',
                    selected ? 'border-purple-accent bg-purple-tint' : 'border-slate-300 bg-white hover:border-purple-accent/60',
                    blocked && !selected && 'bg-slate-50',
                  )}
                >
                  <span className="flex w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <span aria-hidden className={cn('flex h-4 w-4 shrink-0 items-center justify-center rounded border', selected ? 'border-purple-accent bg-purple-accent text-white' : 'border-slate-400 bg-white')}>
                      {selected && <Check size={11} strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 break-words text-[14px] font-medium text-slate-900">{src.name}</span>
                    {selected && <span className="whitespace-nowrap text-[12px] font-medium text-purple-text">Selected</span>}
                    {isRecommended && !blocked && (
                      <span className="ml-auto flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-green-700/30 bg-green-50 px-1.5 py-0.5 text-[11px] font-medium text-green-800">
                        <Star size={10} aria-hidden /> Recommended
                      </span>
                    )}
                  </span>
                  <span id={`${id}-${src.name}-note`} className="mt-0.5 text-[12px] text-slate-700">
                    {blocked ? <span className="text-amber-text">{blocked.reason ?? 'Not available on this account.'}</span> : src.coverage}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </fieldset>

      <fieldset className="mt-5" disabled={readOnly}>
        <legend className="text-[12px] font-semibold uppercase tracking-wide text-slate-700">Publication years</legend>
        <div className="mt-2 flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor={`${id}-from`} className="mb-1 block text-[13px] text-slate-800">From</label>
            <input id={`${id}-from`} type="number" inputMode="numeric" placeholder="Any" value={from}
              aria-invalid={!!yearError} aria-describedby={yearError ? `${id}-year-err` : undefined}
              onChange={e => { setFrom(e.target.value); tracker.markDirty() }} onBlur={saveYears}
              className={cn(inputClass, 'w-28')} />
          </div>
          <div>
            <label htmlFor={`${id}-to`} className="mb-1 block text-[13px] text-slate-800">To</label>
            <input id={`${id}-to`} type="number" inputMode="numeric" placeholder="Now" value={to}
              aria-invalid={!!yearError} aria-describedby={yearError ? `${id}-year-err` : undefined}
              onChange={e => { setTo(e.target.value); tracker.markDirty() }} onBlur={saveYears}
              className={cn(inputClass, 'w-28')} />
          </div>
          {onAddTimePeriod && !yearError && (from || to) && (
            <button type="button" onClick={() => onAddTimePeriod(parseYear(from), parseYear(to))}
              className="mb-2 rounded text-[13px] font-medium text-purple-deep underline outline-none hover:text-purple-accent focus-visible:ring-2 focus-visible:ring-purple-accent/40">
              Also add as a Time period criterion
            </button>
          )}
        </div>
        {yearError
          ? <p id={`${id}-year-err`} role="alert" className="mt-1 text-[13px] text-red-800">{yearError}</p>
          : <p className="mt-1 text-[12px] text-slate-600">Records outside these years are removed before screening and counted in PRISMA. Leave blank for any year (recommended unless there is a reason).</p>}
        {hasYearLimit && !yearError && (
          <div className="mt-2">
            <label htmlFor={`${id}-why`} className="mb-1 block text-[13px] text-slate-800">Why these years? (required, printed in Methods)</label>
            <textarea id={`${id}-why`} rows={2} value={rationale} placeholder="For example: mobile money began with the launch of M-Pesa in 2007."
              aria-invalid={rationaleMissing} aria-describedby={rationaleMissing ? `${id}-why-err` : undefined}
              onChange={e => { setRationale(e.target.value); tracker.markDirty() }} onBlur={saveYears}
              className={cn(inputClass, 'w-full max-w-xl')} />
            {rationaleMissing && <p id={`${id}-why-err`} role="alert" className="mt-1 text-[13px] text-red-800">Say why the search is limited to these years. The limit is saved once a reason is given.</p>}
          </div>
        )}
      </fieldset>

      <div className="mt-5">
        <label htmlFor={`${id}-known`} className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-slate-700">Known studies the search should find</label>
        <textarea id={`${id}-known`} rows={3} value={known} disabled={readOnly}
          placeholder="One per line: title | DOI"
          aria-describedby={`${id}-known-note`}
          onChange={e => { setKnown(e.target.value); tracker.markDirty() }} onBlur={saveKnown}
          className={cn(inputClass, 'w-full max-w-xl font-mono text-[12px]')} />
        <p id={`${id}-known-note`} className="mt-1 text-[12px] text-slate-600">
          Optional. After each fetch, every known study is looked for among the records (by DOI, else by title) and the result is reported in the search appendix, as a check that the search finds what it should.
        </p>
      </div>

      <div className="mt-5">
        <label htmlFor={`${id}-lang`} className="mb-1 block text-[12px] font-semibold uppercase tracking-wide text-slate-700">Language</label>
        <select
          id={`${id}-lang`}
          value={protocol.language ?? ''}
          disabled={readOnly}
          onChange={e => void save({ language: e.target.value || null })}
          className={cn(inputClass, 'w-56')}
        >
          <option value="">All languages</option>
          <option value="en">English only (keep unknown)</option>
        </select>
        <p className="mt-1 text-[12px] text-slate-600">
          {protocol.language
            ? 'Records in other languages are removed before screening, counted in PRISMA, and the limit is stated in Methods. Records with an unknown language are kept and flagged.'
            : 'No language limit. A limit, if set, is stated in Methods and its removals are counted in PRISMA.'}
        </p>
      </div>

      <div className="mt-5">
        <label className="flex items-start gap-2 text-[14px] text-slate-900">
          <input type="checkbox" checked={protocol.abstractRequired} disabled={readOnly}
            onChange={e => void save({ abstractRequired: e.target.checked })}
            aria-describedby={`${id}-abs-note`} className="mt-1 rounded border-slate-400 text-purple-accent" />
          <span>
            Require an abstract
            <span id={`${id}-abs-note`} className="block text-[12px] text-slate-600">
              {protocol.abstractRequired
                ? 'On: records without an abstract are removed before screening and reported in PRISMA as excluded by automation. Some eligible studies may lack an abstract.'
                : 'Off: records without an abstract are kept and screened on their title.'}
            </span>
          </span>
        </label>
      </div>

      <div className="mt-5 border-t border-slate-100 pt-3">
        <button type="button" aria-expanded={advanced} aria-controls={`${id}-adv`} onClick={() => setAdvanced(v => !v)}
          className="flex items-center gap-1.5 rounded text-[13px] font-medium text-slate-800 outline-none hover:text-slate-950 focus-visible:ring-2 focus-visible:ring-purple-accent/40">
          <ChevronDown size={14} aria-hidden className={cn('transition-transform', advanced && 'rotate-180')} />
          Advanced, not recommended
        </button>
        {advanced && (
          <div id={`${id}-adv`} className="mt-3">
            <label htmlFor={`${id}-cit`} className="mb-1 block text-[13px] text-slate-800">Minimum citations</label>
            <input id={`${id}-cit`} type="number" min={0} value={minCitations} disabled={readOnly}
              aria-describedby={`${id}-cit-warn`}
              onChange={e => { setMinCitations(e.target.value); tracker.markDirty() }}
              onBlur={() => {
                const v = Math.max(0, Math.floor(Number(minCitations) || 0))
                setMinCitations(String(v))
                if (v !== protocol.minCitations) void save({ minCitations: v })
              }}
              className={cn(inputClass, 'w-28')} />
            <p id={`${id}-cit-warn`} className="mt-1 flex items-start gap-1.5 text-[12px] text-amber-text">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden />
              May exclude recent eligible studies, which have had little time to be cited. Records removed by it are reported in PRISMA as excluded by automation.
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
