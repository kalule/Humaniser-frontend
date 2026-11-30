import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Check, CheckCircle2, Copy, Loader2, X } from 'lucide-react'
import type { CitationAuthor, CitationDto, CitationSource, FormatStyle } from '../../types/citation'
import { FORMAT_LABELS } from '../../types/citation'
import { citationRecordInText, citationRecordReference } from '../../lib/csl/citationRecord'
import { fieldIssues, type Draft, type DuplicateMatch } from '../../lib/citationChecks'
import { parseAuthorName } from '../../lib/citationImport'
import { cls, SOURCE_LABEL } from './ui'

const ITEM_TYPES = [['journal', 'Journal article'], ['preprint', 'Preprint'], ['book', 'Book'], ['chapter', 'Book chapter'], ['conference', 'Conference paper'],
  ['thesis', 'Thesis'], ['report', 'Report'], ['website', 'Web page']] as const

const authorsToText = (a: CitationAuthor[]) => a.map(x => `${x.lastName}${[x.firstName, x.middleInitial].filter(Boolean).length ? ', ' + [x.firstName, x.middleInitial].filter(Boolean).join(' ') : ''}`).join('; ')
const textToAuthors = (t: string) => t.split(';').map(parseAuthorName).filter((a): a is CitationAuthor => !!a)

export interface ResultCardProps {
  draft: Draft
  onDraft: (d: Draft) => void
  style: FormatStyle
  mode: 'new' | 'saved'
  source?: CitationSource | null
  /** Saved rows: true when edits are not yet saved. */
  dirty?: boolean
  duplicate?: DuplicateMatch | null
  saving?: boolean
  justSaved?: boolean
  onSave: () => void
  onClose: () => void
  onCopy: (text: string, what: string) => void
  onOpenExisting?: (c: CitationDto) => void
  onKeepBoth?: () => void
  onMerge?: (c: CitationDto) => void
  onUndoSave?: () => void
}

function CopyButton({ text, what, onCopy, label = 'Copy' }: { text: string | null; what: string; onCopy: (t: string, w: string) => void; label?: string }) {
  const [done, setDone] = useState(false)
  useEffect(() => { if (!done) return; const t = setTimeout(() => setDone(false), 1800); return () => clearTimeout(t) }, [done])
  return (
    <button type="button" className={cls.secondary} disabled={!text} aria-label={`${label} ${what}`}
      onClick={() => { if (text) { onCopy(text, what); setDone(true) } }}>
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

function Field({ label, children, wide, id }: { label: string; children: React.ReactNode; wide?: boolean; id: string }) {
  return <div className={wide ? 'sm:col-span-2' : ''}><label htmlFor={id} className={`${cls.label} mb-1 block`}>{label}</label>{children}</div>
}

export function ResultCard(p: ResultCardProps) {
  const { draft, style } = p
  const set = (patch: Partial<Draft>) => p.onDraft({ ...draft, ...patch })
  const reference = useMemo(() => citationRecordReference(draft, style), [draft, style])
  const inText = useMemo(() => citationRecordInText(draft, style), [draft, style])
  const issues = useMemo(() => fieldIssues(draft), [draft])

  // Authors are edited as free text; keep the typed text unless the draft changed from outside (a one-click fix).
  const [authorsText, setAuthorsText] = useState(() => authorsToText(draft.authors))
  useEffect(() => {
    if (JSON.stringify(textToAuthors(authorsText)) !== JSON.stringify(draft.authors)) setAuthorsText(authorsToText(draft.authors))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.authors])

  const text = (id: string, value: string | null, onChange: (v: string) => void, extra?: { inputMode?: 'numeric' }) =>
    <input id={id} className={cls.input} value={value ?? ''} inputMode={extra?.inputMode} onChange={e => onChange(e.target.value)} />
  const opt = (v: string) => v.trim() === '' ? null : v

  return (
    <section aria-label="Citation result" className="overflow-hidden rounded-xl border border-border-h bg-white">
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
            {p.duplicate.by === 'doi' ? 'A reference with this DOI is already in your library.' : 'A reference with the same title, first author and year is already in your library.'}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={cls.secondary} onClick={() => p.onOpenExisting?.(p.duplicate!.record)}>Open existing</button>
            <button type="button" className={cls.secondary} onClick={p.onKeepBoth}>Keep both</button>
            <button type="button" className={cls.secondary} onClick={() => p.onMerge?.(p.duplicate!.record)}>Merge</button>
          </div>
          <p className="mt-1.5 text-[12px]">Merge keeps the saved values and fills only its blank fields from this one.</p>
        </div>
      )}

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
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <h3 className={cls.section}>{FORMAT_LABELS[style]} reference</h3>
            <CopyButton text={reference} what="reference" onCopy={p.onCopy} />
          </div>
          <p className="rounded-lg border-l-[3px] border-purple-accent bg-slate-50 px-3 py-2.5 font-serif text-[14px] leading-relaxed text-slate-900" data-testid="reference-output">
            {reference ?? 'Add a title to see the formatted reference.'}
          </p>
        </div>

        <div>
          <h3 className={`${cls.section} mb-1.5`}>In-text citation</h3>
          <ul className="space-y-1.5">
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

        <fieldset>
          <legend className={`${cls.section} mb-2`}>Details {p.mode === 'new' ? '(edit before saving)' : ''}</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="f-authors" label="Authors (Surname, Given; next author)" wide>
              {text('f-authors', authorsText, v => { setAuthorsText(v); set({ authors: textToAuthors(v) }) })}
            </Field>
            <Field id="f-title" label="Title" wide>{text('f-title', draft.title, v => set({ title: v }))}</Field>
            <Field id="f-year" label="Year">{text('f-year', draft.publicationYear?.toString() ?? '', v => { const n = parseInt(v, 10); set({ publicationYear: Number.isFinite(n) ? n : null }) }, { inputMode: 'numeric' })}</Field>
            <Field id="f-type" label="Type">
              <select id="f-type" className={cls.input} value={ITEM_TYPES.some(t => t[0] === draft.itemType) ? draft.itemType : 'journal'} onChange={e => set({ itemType: e.target.value })}>
                {ITEM_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
            <Field id="f-container" label="Journal or container" wide>{text('f-container', draft.journalName, v => set({ journalName: opt(v) }))}</Field>
            <Field id="f-volume" label="Volume">{text('f-volume', draft.volume, v => set({ volume: opt(v) }))}</Field>
            <Field id="f-issue" label="Issue">{text('f-issue', draft.issue, v => set({ issue: opt(v) }))}</Field>
            <Field id="f-pages" label="Pages">{text('f-pages', draft.pages, v => set({ pages: opt(v) }))}</Field>
            <Field id="f-publisher" label="Publisher">{text('f-publisher', draft.publisher, v => set({ publisher: opt(v) }))}</Field>
            <Field id="f-edition" label="Edition">{text('f-edition', draft.edition, v => set({ edition: opt(v) }))}</Field>
            <Field id="f-doi" label="DOI">{text('f-doi', draft.doi, v => set({ doi: opt(v) }))}</Field>
            <Field id="f-url" label="URL">{text('f-url', draft.url, v => set({ url: opt(v) }))}</Field>
          </div>
        </fieldset>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border-h bg-slate-50 px-4 py-3">
        <p className="text-[12px] text-slate-600">
          {p.mode === 'new' ? 'Not saved yet. Save it to keep it in your library and export it.' : 'Edits update the formatted output straight away.'}
        </p>
        <div className="flex items-center gap-2">
          {p.justSaved && p.onUndoSave && <button type="button" className={cls.secondary} onClick={p.onUndoSave}>Undo</button>}
          {!p.justSaved && (p.mode === 'new' || p.dirty) && (
            <button type="button" className={cls.primary} onClick={p.onSave} disabled={p.saving || !draft.title.trim()}>
              {p.saving && <Loader2 size={13} className="animate-spin" aria-hidden />}
              {p.mode === 'new' ? 'Save to library' : 'Save changes'}
            </button>
          )}
        </div>
      </footer>
    </section>
  )
}
