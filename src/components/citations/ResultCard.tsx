import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Check, CheckCircle2, Copy, Loader2, Search, X } from 'lucide-react'
import type { CitationDto, CitationSource, FormatStyle } from '../../types/citation'
import { FORMAT_LABELS } from '../../types/citation'
import { formatInText, formatReference, paperFromRecord } from '../../lib/paper/formatPaper'
import type { HarvardVariant } from '../../lib/csl/variants'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { doiFromUrl, FIELD_LABEL, missingFields, TYPE_NOUN, type FieldKey } from '../../lib/citationMissing'
import { AuthorsInput } from './AuthorsInput'
import { fieldIssues, type Draft, type DuplicateMatch } from '../../lib/citationChecks'
import { cls, SOURCE_LABEL } from './ui'

const ITEM_TYPES = [['journal', 'Journal article'], ['preprint', 'Preprint'], ['book', 'Book'], ['chapter', 'Book chapter'], ['conference', 'Conference paper'],
  ['thesis', 'Thesis'], ['report', 'Report'], ['website', 'Web page']] as const

export interface ResultCardProps {
  draft: Draft
  onDraft: (d: Draft) => void
  style: FormatStyle
  variant?: HarvardVariant
  mode: 'new' | 'saved'
  source?: CitationSource | null
  /** Saved rows: true when edits are not yet saved. */
  dirty?: boolean
  duplicate?: DuplicateMatch | null
  saving?: boolean
  justSaved?: boolean
  onSave: () => void
  /** New references: save, then reset the form and focus the input. */
  onSaveAndAddAnother?: () => void
  /** Re-query for missing fields; merges only empty ones. */
  onLookupMissing?: () => void
  lookingUp?: boolean
  onClose: () => void
  onCopy: (text: string, what: string, html?: string | null) => void
  onOpenExisting?: (c: CitationDto) => void
  onKeepBoth?: () => void
  onMerge?: (c: CitationDto) => void
  onUndoSave?: () => void
}

function CopyButton({ text, html, what, onCopy, label = 'Copy' }: { text: string | null; html?: string | null; what: string; onCopy: (t: string, w: string, h?: string | null) => void; label?: string }) {
  const [done, setDone] = useState(false)
  useEffect(() => { if (!done) return; const t = setTimeout(() => setDone(false), 1800); return () => clearTimeout(t) }, [done])
  return (
    <button type="button" className={cls.secondary} disabled={!text} aria-label={`${label} ${what}`}
      onClick={() => { if (text) { onCopy(text, what, html); setDone(true) } }}>
      {done ? <><Check size={12} aria-hidden /> Copied</> : <><Copy size={12} aria-hidden /> {label}</>}
    </button>
  )
}

function SourceBadge({ source, mode }: { source?: CitationSource | null; mode: 'new' | 'saved' }) {
  if (mode === 'saved' || !source) return null
  if (source === 'crossref') return (
    <span className="inline-flex items-center gap-1 rounded-full bg-green-tint px-2.5 py-0.5 text-[12px] font-medium text-green-text">
      <CheckCircle2 size={13} aria-hidden /> Resolved via {SOURCE_LABEL[source]}
    </span>)
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-tint px-2.5 py-0.5 text-[12px] font-medium text-amber-text">
      <AlertTriangle size={13} aria-hidden /> {source === 'parsed-text' ? 'Parsed from text. Please verify' : 'Read from the page. Please verify'}
    </span>)
}

function Field({ label, children, wide, id, hint }: { label: string; children: React.ReactNode; wide?: boolean; id: string; hint?: string }) {
  return (
    <div className={wide ? 'sm:col-span-2' : ''}>
      <label htmlFor={id} id={`${id}-label`} className={`${cls.label} mb-1 block`}>{label}</label>
      {children}
      {hint && <p id={`hint-${id}`} className="mt-1 text-[12px] text-amber-text">{hint}</p>}
    </div>
  )
}

export function ResultCard(p: ResultCardProps) {
  const { draft, style, variant } = p
  const set = (patch: Partial<Draft>) => p.onDraft({ ...draft, ...patch })
  // The preview is a pure function of the form values, recomputed ~150 ms after typing stops.
  const shown = useDebouncedValue(draft, 150)
  const paper = useMemo(() => paperFromRecord(shown), [shown])
  const formatted = useMemo(() => formatReference(paper, style, variant), [paper, style, variant])
  const reference = formatted?.text ?? null
  const referenceHtml = formatted?.html ?? null
  const inText = useMemo(() => ({ parenthetical: formatInText(paper, style, 'parenthetical', variant), narrative: formatInText(paper, style, 'narrative', variant) }), [paper, style, variant])
  const issues = useMemo(() => fieldIssues(draft), [draft])
  const missing = useMemo(() => missingFields(draft), [draft])
  const missingSet = new Set<FieldKey>(missing)
  const noun = TYPE_NOUN[draft.itemType] ?? 'references'

  const hintFor = (k: FieldKey) => missingSet.has(k) ? `Recommended for ${noun}` : undefined
  const text = (id: string, value: string | null, onChange: (v: string) => void, extra?: { inputMode?: 'numeric'; field?: FieldKey }) => {
    const warn = extra?.field && missingSet.has(extra.field)
    return <input id={id} className={`${cls.input} ${warn ? '!border-amber-text' : ''}`} value={value ?? ''} inputMode={extra?.inputMode}
      aria-describedby={warn ? `hint-${id}` : undefined} onChange={e => onChange(e.target.value)} />
  }
  const opt = (v: string) => v.trim() === '' ? null : v
  const doiUrl = (doi: string) => 'https://doi.org/' + doi
  const setDoi = (v: string) => {
    const doi = opt(v)
    const linked = doiFromUrl(draft.url)
    // A doi.org link mirrors the DOI field: keep the two in step.
    set({ doi, ...(!draft.url?.trim() && doi ? { url: doiUrl(doi) } : linked && linked !== doi ? { url: doi ? doiUrl(doi) : null } : {}) })
  }
  const setUrl = (v: string) => {
    const url = opt(v); const fromUrl = doiFromUrl(url)
    set({ url, ...(fromUrl ? { doi: fromUrl } : {}) })
  }
  const canSave = !p.saving && !!draft.title.trim()

  return (
    <section aria-label="Reference result" className="rounded-xl border border-border-h bg-white">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border-h px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {p.justSaved
            ? <span className="inline-flex items-center gap-1 rounded-full bg-green-tint px-2.5 py-0.5 text-[12px] font-medium text-green-text"><CheckCircle2 size={13} aria-hidden /> Saved to your library</span>
            : <SourceBadge source={p.source} mode={p.mode} />}
          {p.mode === 'saved' && !p.justSaved && <span className="text-[12px] text-slate-600">Saved reference{p.dirty ? ' · unsaved changes' : ''}</span>}
        </div>
        <button type="button" className={`${cls.ghost} text-slate-700`} onClick={p.onClose} aria-label="Close this reference"><X size={14} aria-hidden /> Close</button>
      </header>

      {p.duplicate && p.mode === 'new' && (
        <div className="border-b border-amber-accent/40 bg-amber-tint px-4 py-3 text-[13px] text-amber-text" role="group" aria-label="Possible duplicate">
          <p className="font-medium">
            {p.duplicate.by === 'doi' ? 'Already in your references: one has this DOI.' : 'Already in your references: one has the same title, first author and year.'}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={cls.secondary} onClick={() => p.onOpenExisting?.(p.duplicate!.record)}>Open it</button>
            <button type="button" className={cls.secondary} onClick={p.onKeepBoth}>Keep both</button>
            <button type="button" className={cls.secondary} onClick={() => p.onMerge?.(p.duplicate!.record)}>Merge</button>
          </div>
          <p className="mt-1.5 text-[12px]">Merge keeps the saved values and fills only its blank fields from this one.</p>
        </div>
      )}

      {/* Preview stays in view while editing the fields below (wide screens). */}
      <div className="space-y-3 border-b border-border-h bg-white px-4 py-4 md:sticky md:top-0 md:z-10">
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <h3 className={cls.section}>{FORMAT_LABELS[style]} reference</h3>
            <CopyButton text={reference} html={referenceHtml} what="reference" onCopy={p.onCopy} />
          </div>
          {reference
            ? <p className="rounded-lg border-l-[3px] border-purple-accent bg-slate-50 px-3 py-2.5 font-serif text-[14px] leading-relaxed text-slate-900" data-testid="reference-output"
                dangerouslySetInnerHTML={{ __html: referenceHtml ?? reference }} />
            : <p className="rounded-lg border-l-[3px] border-purple-accent bg-slate-50 px-3 py-2.5 font-serif text-[14px] leading-relaxed text-slate-900" data-testid="reference-output">Add a title to see the formatted reference.</p>}
        </div>
        <div>
          <h3 className={`${cls.section} mb-1.5`}>In-text citation</h3>
          <ul className="grid gap-1.5 lg:grid-cols-2">
            {([['Parenthetical', inText.parenthetical], ['Narrative', inText.narrative]] as const).map(([name, value]) => (
              <li key={name} className="flex items-center justify-between gap-3 rounded-lg border border-border-h px-3 py-2">
                <div className="min-w-0 text-[13px]"><span className="mr-2 text-slate-600">{name}</span>
                  {value ? <span className="font-serif text-slate-900" data-testid={`intext-${name.toLowerCase()}`}>{value}</span>
                    : <span className="text-slate-600">{name === 'Narrative' ? `Not used in ${FORMAT_LABELS[style]}` : 'Needs a title'}</span>}
                </div>
                <CopyButton text={value} what={`${name.toLowerCase()} citation`} onCopy={p.onCopy} />
              </li>
            ))}
          </ul>
        </div>
      </div>

      {issues.length > 0 && (
        <ul className="space-y-1.5 border-b border-border-h bg-amber-tint/60 px-4 py-3" aria-label="Fields to check">
          {issues.map((i, n) => (
            <li key={n} className="flex flex-wrap items-center gap-2 text-[13px] text-amber-text">
              <AlertTriangle size={14} aria-hidden className="shrink-0" /> <span>{i.message}</span>
              {i.fix && <button type="button" className={cls.secondary} onClick={() => p.onDraft(i.fix!.apply(draft))}>{i.fix.label}</button>}
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-4 px-4 py-4">
        {missing.length > 0 && (
          <div role="status" aria-label="Incomplete reference" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-accent/50 bg-amber-tint px-3 py-2.5 text-[13px] text-amber-text">
            <p className="flex items-center gap-2 font-medium"><AlertTriangle size={14} aria-hidden className="shrink-0" /> Incomplete: missing {missing.map(k => FIELD_LABEL[k]).join(', ')}</p>
            {p.onLookupMissing && (
              <button type="button" className={cls.secondary} disabled={p.lookingUp || (!draft.doi && !draft.title.trim())} onClick={p.onLookupMissing}>
                {p.lookingUp ? <Loader2 size={12} className="animate-spin" aria-hidden /> : <Search size={12} aria-hidden />} Look up missing fields
              </button>
            )}
          </div>
        )}

        <fieldset>
          <legend className={`${cls.section} mb-2`}>Details {p.mode === 'new' ? '(edit before saving)' : ''}</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <span id="f-authors-label" className={`${cls.label} mb-1 block`}>Authors</span>
              <AuthorsInput id="f-authors" authors={draft.authors} onChange={authors => set({ authors })} />
            </div>
            <Field id="f-title" label="Title" wide>{text('f-title', draft.title, v => set({ title: v }))}</Field>
            <Field id="f-year" label="Year">{text('f-year', draft.publicationYear?.toString() ?? '', v => { const n = parseInt(v, 10); set({ publicationYear: Number.isFinite(n) ? n : null }) }, { inputMode: 'numeric' })}</Field>
            <Field id="f-type" label="Type">
              <select id="f-type" className={cls.input} value={ITEM_TYPES.some(t => t[0] === draft.itemType) ? draft.itemType : 'journal'} onChange={e => set({ itemType: e.target.value })}>
                {ITEM_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
            <Field id="f-container" label="Journal or container" wide hint={hintFor('journalName')}>{text('f-container', draft.journalName, v => set({ journalName: opt(v) }), { field: 'journalName' })}</Field>
            <Field id="f-volume" label="Volume" hint={hintFor('volume')}>{text('f-volume', draft.volume, v => set({ volume: opt(v) }), { field: 'volume' })}</Field>
            <Field id="f-issue" label="Issue" hint={hintFor('issue')}>{text('f-issue', draft.issue, v => set({ issue: opt(v) }), { field: 'issue' })}</Field>
            <Field id="f-pages" label="Pages" hint={hintFor('pages')}>{text('f-pages', draft.pages, v => set({ pages: opt(v) }), { field: 'pages' })}</Field>
            <Field id="f-publisher" label="Publisher" hint={hintFor('publisher')}>{text('f-publisher', draft.publisher, v => set({ publisher: opt(v) }), { field: 'publisher' })}</Field>
            <Field id="f-edition" label="Edition">{text('f-edition', draft.edition, v => set({ edition: opt(v) }))}</Field>
            <Field id="f-doi" label="DOI" hint={hintFor('doi')}>{text('f-doi', draft.doi, setDoi, { field: 'doi' })}</Field>
            <Field id="f-url" label="URL" hint={hintFor('url')}>{text('f-url', draft.url, setUrl, { field: 'url' })}</Field>
          </div>
        </fieldset>
      </div>

      {/* Sticky: Save stays visible however far the form is scrolled. */}
      <footer className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-b-xl border-t border-border-h bg-slate-50 px-4 py-3 shadow-[0_-4px_8px_-6px_rgba(15,23,42,0.25)]">
        <p className="text-[12px] text-slate-600">
          {p.mode === 'new' ? 'Not saved yet. Save it to keep it in your library and export it.' : 'Edits update the formatted output straight away.'}
        </p>
        <div className="flex items-center gap-2">
          {p.justSaved && p.onUndoSave && <button type="button" className={cls.secondary} onClick={p.onUndoSave}>Undo</button>}
          {!p.justSaved && p.mode === 'new' && p.onSaveAndAddAnother && (
            <button type="button" className={cls.secondary} onClick={p.onSaveAndAddAnother} disabled={!canSave}>Save &amp; add another</button>
          )}
          {!p.justSaved && (p.mode === 'new' || p.dirty) && (
            <button type="button" className={cls.primary} onClick={p.onSave} disabled={!canSave}>
              {p.saving && <Loader2 size={13} className="animate-spin" aria-hidden />}
              {p.mode === 'new' ? 'Save to library' : 'Save changes'}
            </button>
          )}
        </div>
      </footer>
    </section>
  )
}
