import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Library, Loader2, PencilLine, RotateCcw, Upload } from 'lucide-react'
import type { CitationDto, ResolvedCitation } from '../../types/citation'
import { describeResolveError, detectInput, splitBulk, type DetectedInput } from '../../lib/citationInput'
import { parseReferenceFile, type ImportedReference } from '../../lib/citationImport'
import { authorYearLabel, draftKeys, findDuplicate, type Draft } from '../../lib/citationChecks'
import { EXAMPLE_DOI } from '../../lib/citationExample'
import { cls } from './ui'

type Resolve = (type: string, value: string) => Promise<{ ok: true; result: ResolvedCitation } | { ok: false; status?: number; message: string }>

export interface AddReferenceHandle { focus: () => void; clear: () => void }

interface Props {
  library: readonly CitationDto[]
  resolve: Resolve
  /** One reference resolved in single mode: show it in the result card. */
  onResolved: (r: ResolvedCitation) => void
  /** Bulk or import: save drafts (already de-duplicated). Resolves to the number saved. */
  onSaveMany: (items: { draft: Draft; source?: ResolvedCitation['source'] }[]) => Promise<number>
  onReview: (r: ResolvedCitation) => void
  announce: (msg: string) => void
  /** The From library tab: open the Research Library picker. */
  onOpenLibrary: () => void
  /** Lookup failed: open an empty form (pre-filled with the DOI or URL that was typed). */
  onManual: (detected: DetectedInput | null) => void
}

type Mode = 'one' | 'several' | 'import' | 'library'
const TABS: [Mode, string][] = [['one', 'Single'], ['several', 'Several'], ['import', 'Import file'], ['library', 'From library']]

type Item = { id: number; raw: string; label: string; state: 'queued' | 'working' | 'ok' | 'failed' | 'saved' | 'duplicate'; result?: ResolvedCitation; error?: string }
type Preview = { draft: ImportedReference; dup: boolean }

export const AddReference = forwardRef<AddReferenceHandle, Props>(function AddReference(p, ref) {
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const [mode, setMode] = useState<Mode>('one')
  const [text, setText] = useState('')
  useImperativeHandle(ref, () => ({
    focus: () => { setMode(m => (m === 'one' || m === 'several' ? m : 'one')); setTimeout(() => inputRef.current?.focus(), 0) },
    clear: () => { setText(''); setError(null); setItems([]) },
  }))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [preview, setPreview] = useState<{ name: string; rows: Preview[] } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const detected = useMemo(() => (mode === 'one' ? detectInput(text) : null), [mode, text])
  const bulkCount = useMemo(() => (mode === 'several' ? splitBulk(text).length : 0), [mode, text])
  const empty = mode === 'one' ? !detected : bulkCount === 0

  const getOne = async () => {
    if (!detected || busy) return
    setBusy(true); setError(null)
    const r = await p.resolve(detected.type, detected.value)
    setBusy(false)
    if ('result' in r) { p.onResolved(r.result); p.announce('Reference generated. Review it below.'); return }
    const msg = describeResolveError(detected.type, r.status, r.message)
    setError(msg); p.announce(msg) // the pasted text stays in the box
  }

  const runItem = async (item: Item) => {
    const d = detectInput(item.raw)
    if (!d) return item
    const r = await p.resolve(d.type, d.value)
    return 'result' in r ? { ...item, state: 'ok' as const, result: r.result, error: undefined }
      : { ...item, state: 'failed' as const, error: describeResolveError(d.type, r.status, r.message) }
  }

  const update = (id: number, patch: Partial<Item>) => setItems(cur => cur.map(i => (i.id === id ? { ...i, ...patch } : i)))

  const getMany = async () => {
    const raws = splitBulk(text)
    if (!raws.length || busy) return
    const queue: Item[] = raws.map((raw, id) => ({ id, raw, label: detectInput(raw)?.label ?? '', state: 'queued' }))
    setItems(queue); setBusy(true); setError(null)
    let next = 0
    const worker = async () => {
      while (next < queue.length) {
        const item = queue[next++]
        update(item.id, { state: 'working' })
        const done = await runItem(item)
        update(item.id, done)
      }
    }
    await Promise.all([worker(), worker(), worker()])
    setBusy(false)
    p.announce('Finished looking up your references.')
  }

  const retry = async (item: Item) => {
    update(item.id, { state: 'working', error: undefined })
    update(item.id, await runItem(item))
  }

  const saveResolved = async () => {
    const ready = items.filter(i => i.state === 'ok' && i.result)
    const fresh = ready.filter(i => !findDuplicate(i.result!, p.library))
    const dupIds = new Set(ready.filter(i => !fresh.includes(i)).map(i => i.id))
    setBusy(true)
    const saved = await p.onSaveMany(fresh.map(i => ({ draft: i.result!, source: i.result!.source })))
    setBusy(false)
    setItems(cur => cur.map(i => dupIds.has(i.id) ? { ...i, state: 'duplicate' } : fresh.some(f => f.id === i.id) ? { ...i, state: 'saved' } : i))
    p.announce(`Saved ${saved} reference${saved === 1 ? '' : 's'}${dupIds.size ? `, skipped ${dupIds.size} already in your library` : ''}.`)
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    try {
      const refs = parseReferenceFile(file.name, await file.text())
      if (!refs.length) { setError('No references were found in that file. Use a .bib or .ris export.'); setPreview(null); return }
      const seen = new Set<string>()
      const rows = refs.map(draft => {
        const keys = draftKeys(draft)
        const dup = !!findDuplicate(draft, p.library) || keys.some(k => seen.has(k))
        keys.forEach(k => seen.add(k))
        return { draft, dup }
      })
      setPreview({ name: file.name, rows })
    } catch { setError("That file couldn't be read."); }
    if (fileRef.current) fileRef.current.value = ''
  }

  const addPreview = async () => {
    if (!preview) return
    const fresh = preview.rows.filter(r => !r.dup)
    setBusy(true)
    const saved = await p.onSaveMany(fresh.map(r => ({ draft: r.draft })))
    setBusy(false)
    p.announce(`Imported ${saved} reference${saved === 1 ? '' : 's'}${preview.rows.length - fresh.length ? `, skipped ${preview.rows.length - fresh.length} duplicates` : ''}.`)
    setPreview(null)
  }

  const reason = mode === 'one' ? 'Paste a DOI, URL or reference to continue.' : 'Paste one reference per line to continue.'
  const submit = mode === 'one' ? getOne : getMany
  const typing = mode === 'one' || mode === 'several'
  const tabKey = (e: React.KeyboardEvent) => {
    const at = TABS.findIndex(t => t[0] === mode)
    const to = e.key === 'ArrowRight' ? (at + 1) % TABS.length : e.key === 'ArrowLeft' ? (at + TABS.length - 1) % TABS.length : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : -1
    if (to < 0) return
    e.preventDefault(); selectMode(TABS[to][0])
    setTimeout(() => document.getElementById('addtab-' + TABS[to][0])?.focus(), 0)
  }
  const selectMode = (m: Mode) => { setMode(m); setError(null); setItems([]); setPreview(null) }

  return (
    <section aria-labelledby="add-ref-h" className="space-y-3">
      <h2 id="add-ref-h" className={cls.section}>Add reference</h2>

      <div role="tablist" aria-label="How to add a reference" className="flex flex-wrap gap-1 border-b border-border-h" onKeyDown={tabKey}>
        {TABS.map(([m, label]) => (
          <button key={m} id={'addtab-' + m} type="button" role="tab" aria-selected={mode === m} aria-controls="addpanel" tabIndex={mode === m ? 0 : -1}
            className={`-mb-px h-9 rounded-t-md border-b-2 px-3 text-[13px] font-medium ${mode === m ? 'border-purple-accent text-purple-deep' : 'border-transparent text-slate-700 hover:bg-slate-50'} ${cls.focus}`}
            onClick={() => selectMode(m)}>{label}</button>
        ))}
      </div>

      <div id="addpanel" role="tabpanel" aria-labelledby={'addtab-' + mode} className="rounded-xl border border-border-h bg-white p-4">
        {typing && (<>
          <label htmlFor="ref-input" className={`${cls.label} mb-1.5 block`}>
            {mode === 'one' ? 'Paste a DOI, URL or reference' : 'Paste several references, one per line'}
          </label>
          <textarea id="ref-input" ref={inputRef} className={`${cls.input} resize-y`} rows={mode === 'one' ? 2 : 6}
            value={text} aria-invalid={!!error} aria-describedby="ref-hint ref-error"
            // Password managers and autofill extensions otherwise attach their own icon to the field.
            autoComplete="off" spellCheck={false} data-lpignore="true" data-1p-ignore="true" data-bwignore="true" data-form-type="other"
            placeholder={mode === 'one' ? EXAMPLE_DOI : EXAMPLE_DOI + '\nhttps://www.nature.com/articles/...\nSmith, J. A. (2023). Title. Journal, 12(3), 45–67.'}
            onChange={e => { setText(e.target.value); if (error) setError(null) }}
            onKeyDown={e => { if (mode === 'one' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void submit() } }} />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p id="ref-hint" className="text-[12px] text-slate-600">
              {mode === 'one'
                ? (detected ? <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-tint px-2.5 py-1 text-[13px] font-semibold text-purple-deep"><CheckCircle2 size={14} aria-hidden /> {detected.label}</span> : reason)
                : (bulkCount ? bulkCount + ' reference' + (bulkCount === 1 ? '' : 's') + ' found' : reason)}
            </p>
            {/* aria-disabled (not disabled) keeps the button in the Tab order, so keyboard users still reach it and read why. */}
            <button type="button" className={busy ? cls.primaryLoading : empty ? cls.primaryDisabled : cls.primary}
              aria-disabled={empty || busy} aria-describedby={empty ? 'ref-hint' : undefined}
              onClick={() => { if (!empty && !busy) void submit() }}>
              {busy && <Loader2 size={14} className="animate-spin" aria-hidden />}
              {busy ? (mode === 'one' ? 'Generating reference…' : 'Generating references…') : mode === 'one' ? 'Generate reference' : 'Generate references' + (bulkCount ? ' (' + bulkCount + ')' : '')}
            </button>
          </div>
          <div id="ref-error" role="alert" className={error ? 'mt-2 flex flex-wrap items-start gap-x-3 gap-y-1.5 text-[13px] text-red-text' : 'sr-only'}>
            {error && <>
              <span className="flex items-start gap-1.5"><AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden /> {error}</span>
              {mode === 'one' && <button type="button" className={cls.secondary} onClick={() => p.onManual(detected)}><PencilLine size={12} aria-hidden /> Enter manually</button>}
            </>}
          </div>
        </>)}

        {mode === 'import' && (
          <div className="space-y-2">
            <p className="text-[13px] text-slate-700">Import references from a .bib (BibTeX) or .ris file. You can review them before they are added.</p>
            <button type="button" className={cls.secondary} onClick={() => fileRef.current?.click()}><Upload size={13} aria-hidden /> Choose a file</button>
            <input ref={fileRef} type="file" accept=".bib,.ris,.txt" className="sr-only" tabIndex={-1} aria-label="Import a .bib or .ris file" onChange={e => void onFile(e.target.files?.[0])} />
            {error && <p role="alert" className="flex items-start gap-1.5 text-[13px] text-red-text"><AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden /> {error}</p>}
          </div>
        )}

        {mode === 'library' && (
          <div className="space-y-2">
            <p className="text-[13px] text-slate-700">Add papers you saved in your Research Library.</p>
            <button type="button" className={cls.secondary} onClick={p.onOpenLibrary}><Library size={13} aria-hidden /> Choose from Research Library</button>
          </div>
        )}
      </div>

      {items.length > 0 && (
        <div className="rounded-xl border border-border-h bg-white">
          <ul className="divide-y divide-border-h">
            {items.map(i => (
              <li key={i.id} className="flex items-start gap-2 px-3 py-2 text-[13px]">
                <span className="mt-0.5 shrink-0" aria-hidden>
                  {i.state === 'working' ? <Loader2 size={14} className="animate-spin text-purple-accent" />
                    : i.state === 'failed' ? <AlertCircle size={14} className="text-red-text" />
                    : i.state === 'queued' ? <span className="inline-block h-3 w-3 rounded-full border border-slate-400" />
                    : <CheckCircle2 size={14} className="text-green-text" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-slate-900" title={i.raw}>{i.result ? i.result.title : i.raw}</p>
                  <p className={i.state === 'failed' ? 'text-red-text' : 'text-slate-600'}>
                    {i.state === 'failed' ? i.error : i.state === 'ok' ? authorYearLabel(i.result!) : i.state === 'saved' ? 'Saved to your library' : i.state === 'duplicate' ? 'Already in your library, skipped' : i.state === 'working' ? 'Looking up…' : 'Waiting'}
                  </p>
                </div>
                {i.state === 'failed' && <button type="button" className={cls.secondary} onClick={() => void retry(i)}><RotateCcw size={12} aria-hidden /> Retry</button>}
                {(i.state === 'ok') && <button type="button" className={cls.secondary} onClick={() => p.onReview(i.result!)}>Review</button>}
              </li>
            ))}
          </ul>
          {items.some(i => i.state === 'ok') && (
            <div className="flex justify-end border-t border-border-h px-3 py-2">
              <button type="button" className={cls.secondary} disabled={busy} onClick={() => void saveResolved()}>
                Save {items.filter(i => i.state === 'ok').length} to library
              </button>
            </div>
          )}
        </div>
      )}

      {preview && (
        <div className="rounded-xl border border-border-h bg-white" role="group" aria-label={`Preview of ${preview.name}`}>
          <p className="border-b border-border-h px-3 py-2 text-[13px] font-medium text-slate-900">
            {preview.name}: {preview.rows.length} reference{preview.rows.length === 1 ? '' : 's'} found, {preview.rows.filter(r => r.dup).length} already in your library
          </p>
          <ul className="max-h-60 divide-y divide-border-h overflow-y-auto">
            {preview.rows.map((r, n) => (
              <li key={n} className="flex items-start justify-between gap-2 px-3 py-2 text-[13px]">
                <div className="min-w-0"><p className="truncate text-slate-900">{r.draft.title}</p><p className="text-slate-600">{authorYearLabel(r.draft)}</p></div>
                {r.dup && <span className="shrink-0 rounded-full bg-amber-tint px-2 py-0.5 text-[12px] font-medium text-amber-text">Duplicate, skipped</span>}
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2 border-t border-border-h px-3 py-2">
            <button type="button" className={cls.secondary} onClick={() => setPreview(null)}>Cancel</button>
            <button type="button" className={cls.secondary} disabled={busy || preview.rows.every(r => r.dup)} onClick={() => void addPreview()}>
              Add {preview.rows.filter(r => !r.dup).length} new
            </button>
          </div>
        </div>
      )}
    </section>
  )
})
