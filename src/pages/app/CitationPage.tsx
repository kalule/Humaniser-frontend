import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { useLocation, useNavigate } from 'react-router-dom'
import { useCitation, toErrorMessage } from '../../hooks/useCitation'
import { useCitationStyle } from '../../hooks/useCitationStyle'
import { useHarvardVariant } from '../../hooks/useHarvardVariant'
import { HARVARD_VARIANTS, isHarvardVariant } from '../../lib/csl/variants'
import { useAuthStore } from '../../store/authStore'
import { citationApi } from '../../api/citation'
import type { CitationDto, CitationSource, FormatStyle, ResolvedCitation } from '../../types/citation'
import { FORMAT_LABELS, FORMAT_STYLES } from '../../types/citation'
import { formatRecord } from '../../lib/paper/formatPaper'
import { findDuplicate, mergeDraft, type Draft } from '../../lib/citationChecks'
import { fillEmptyFields } from '../../lib/citationMissing'
import { copyFormatted } from '../../lib/citationClipboard'
import { useConfirmDiscard, useUnsavedGuard } from '../../hooks/useUnsavedGuard'
import { AddReference, type AddReferenceHandle } from '../../components/citations/AddReference'
import { LibraryPanel } from '../../components/citations/LibraryPanel'
import { ResearchLibraryPicker } from '../../components/citations/ResearchLibraryPicker'
import { ResultCard } from '../../components/citations/ResultCard'
import { cls } from '../../components/citations/ui'
import { EXAMPLE_DRAFT } from '../../lib/citationExample'

const UNDO_MS = 8000
const FLASH_MS = 2500
const EMPTY_DRAFT: Draft = { itemType: 'journal', title: '', authors: [], publicationYear: null, journalName: null, volume: null, issue: null, pages: null, doi: null, url: null, publisher: null }
const toDraft = (r: Draft): Draft => ({ itemType: r.itemType, title: r.title, authors: r.authors, publicationYear: r.publicationYear,
  journalName: r.journalName, volume: r.volume, issue: r.issue, pages: r.pages, doi: r.doi, url: r.url, publisher: r.publisher, edition: r.edition ?? null })
const same = (a: Draft, b: Draft) => JSON.stringify(toDraft(a)) === JSON.stringify(toDraft(b))

function useSources(userId: string | null | undefined) {
  const key = `citation-sources:${userId ?? 'anon'}`
  const [map, setMap] = useState<Record<string, CitationSource>>(() => { try { return JSON.parse(localStorage.getItem(key) ?? '{}') } catch { return {} } })
  const remember = useCallback((id: string, source?: CitationSource | null) => {
    if (!source) return
    setMap(cur => { const n = { ...cur, [id]: source }; try { localStorage.setItem(key, JSON.stringify(n)) } catch { /* optional */ } return n })
  }, [key])
  return [map, remember] as const
}

export default function CitationPage() {
  const userId = useAuthStore(s => s.user?.id)
  const c = useCitation()
  const { citations, isLoading, selectedId, setSelectedId } = c
  const [style, setStyle] = useCitationStyle()
  const [harvardVariant, setHarvardVariant] = useHarvardVariant()
  const variant = style === 'harvard' ? harvardVariant : undefined
  const [sources, rememberSource] = useSources(userId)

  const [fresh, setFresh] = useState<{ draft: Draft; source?: CitationSource | null } | null>(null)
  const [keepBoth, setKeepBoth] = useState(false)
  const [edit, setEdit] = useState<Draft | null>(null)       // editable copy of the selected saved reference
  const [justSaved, setJustSaved] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [undo, setUndo] = useState<{ id: number; rows: CitationDto[] } | null>(null)
  const [live, setLive] = useState('')
  const [flashId, setFlashId] = useState<string | null>(null)
  const [lookingUp, setLookingUp] = useState(false)
  const addRef = useRef<AddReferenceHandle>(null)
  const pending = useRef(new Map<number, { rows: CitationDto[]; timer: ReturnType<typeof setTimeout> }>())

  // "Edit details" on a search result's Cite popover opens the generator with that paper already filled in.
  const location = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    const prefill = (location.state as { prefill?: Draft } | null)?.prefill
    if (!prefill) return
    setFresh({ draft: toDraft(prefill), source: null }); setSelectedId(null)
    navigate(location.pathname, { replace: true, state: null })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state])

  const announce = useCallback((m: string) => { setLive(''); setTimeout(() => setLive(m), 20) }, [])
  const fail = useCallback((m: string) => { toast.error(m); announce(m) }, [announce])

  const selected = useMemo(() => citations.find(x => x.id === selectedId) ?? null, [citations, selectedId])
  useEffect(() => { setEdit(selected ? toDraft(selected) : null) }, [selected])
  useEffect(() => { if (selectedId && !isLoading && !selected) setSelectedId(null) }, [selectedId, selected, isLoading, setSelectedId])

  const duplicate = useMemo(() => (fresh && !keepBoth ? findDuplicate(fresh.draft, citations) : null), [fresh, keepBoth, citations])

  const copy = useCallback(async (text: string, what: string, html?: string | null) => {
    try { await copyFormatted(text, html); announce(`Copied ${what}.`); toast.success('Copied') }
    catch { fail('Copying was blocked by your browser. Select the text and copy it manually.') }
  }, [announce, fail])

  // ── Delete with Undo: the API call waits until the Undo window closes ────────
  const flush = useCallback(async (id: number) => {
    const entry = pending.current.get(id); if (!entry) return
    pending.current.delete(id); clearTimeout(entry.timer)
    const results = await Promise.allSettled(entry.rows.map(r => citationApi.delete(r.id)))
    const failed = entry.rows.filter((_, i) => results[i].status === 'rejected')
    if (failed.length) { c.restoreCitations(failed); fail(`${failed.length} reference${failed.length === 1 ? '' : 's'} could not be deleted and ${failed.length === 1 ? 'was' : 'were'} restored.`) }
  }, [c, fail])
  // Leaving the page commits pending deletes. A ref keeps this cleanup to unmount only, not every render.
  const flushRef = useRef(flush)
  flushRef.current = flush
  useEffect(() => () => { for (const id of Array.from(pending.current.keys())) void flushRef.current(id) }, [])

  const onDelete = (ids: string[]) => {
    const rows = citations.filter(r => ids.includes(r.id)); if (!rows.length) return
    const id = Date.now()
    rows.forEach(r => c.removeCitation(r.id))
    if (selectedId && ids.includes(selectedId)) setSelectedId(null)
    pending.current.set(id, { rows, timer: setTimeout(() => { setUndo(u => (u?.id === id ? null : u)); void flush(id) }, UNDO_MS) })
    setUndo({ id, rows }); announce(`Deleted ${rows.length} reference${rows.length === 1 ? '' : 's'}. Undo is available for a few seconds.`)
  }
  const onUndoDelete = () => {
    if (!undo) return
    const entry = pending.current.get(undo.id)
    if (entry) { clearTimeout(entry.timer); pending.current.delete(undo.id); c.restoreCitations(entry.rows); announce('Restored.') }
    setUndo(null)
  }

  // ── Saving ───────────────────────────────────────────────────────────────────
  const saveOne = useCallback(async (draft: Draft, source?: CitationSource | null) => {
    const saved = await c.saveDraft(toDraft(draft), null)
    rememberSource(saved.id, source)
    return saved
  }, [c, rememberSource])

  const flash = (id: string) => { setFlashId(id); setTimeout(() => setFlashId(cur => (cur === id ? null : cur)), FLASH_MS) }
  const onSaveFresh = async (another = false) => {
    if (!fresh) return
    setSaving(true)
    try {
      const saved = await saveOne(fresh.draft, fresh.source)
      setFresh(null); setKeepBoth(false); flash(saved.id); addRef.current?.clear()
      if (another) { setSelectedId(null); setJustSaved(null); announce('Saved to your library. Ready for the next reference.'); addRef.current?.focus() }
      else { setSelectedId(saved.id); setJustSaved(saved.id); announce('Saved to your library.') }
    } catch (err) { fail(toErrorMessage(err)) } finally { setSaving(false) }
  }
  /** Re-query for missing fields and fill only the empty ones; user edits are never overwritten. */
  const onLookupMissing = async () => {
    const draft = fresh?.draft ?? edit
    if (!draft) return
    setLookingUp(true)
    try {
      const r = draft.doi?.trim() ? await c.resolveQuiet('doi', draft.doi) : await c.resolveQuiet('text', draft.title)
      if (!r.ok) { fail((r as { message: string }).message); return }
      const { draft: merged, filled } = fillEmptyFields(draft, toDraft(r.result))
      if (!filled.length) { announce('No further details were found.'); return }
      if (fresh) setFresh({ ...fresh, draft: merged }); else setEdit(merged)
      announce(`Filled ${filled.length} missing field${filled.length === 1 ? '' : 's'}.`)
    } finally { setLookingUp(false) }
  }
  const onUndoSave = async () => {
    if (!justSaved) return
    const id = justSaved; setJustSaved(null)
    try { await citationApi.delete(id); c.removeCitation(id); setSelectedId(null); announce('Save undone.') } catch (err) { fail(toErrorMessage(err)) }
  }
  const onSaveEdit = async () => {
    if (!selected || !edit) return
    setSaving(true)
    try { await c.updateDraft(selected.id, edit); setJustSaved(null); announce('Changes saved.') }
    catch (err) { fail(toErrorMessage(err)) } finally { setSaving(false) }
  }
  const onSaveMany = async (items: { draft: Draft; source?: CitationSource | null }[]) => {
    let n = 0
    for (const it of items) {
      try { await saveOne(it.draft, it.source); n++ } catch (err) { fail(`Saved ${n} of ${items.length}. ${toErrorMessage(err)}`); break }
    }
    return n
  }
  const onMerge = async (existing: CitationDto) => {
    if (!fresh) return
    setSaving(true)
    try { await c.updateDraft(existing.id, mergeDraft(existing, fresh.draft)); setFresh(null); setSelectedId(existing.id); announce('Merged into the existing reference.') }
    catch (err) { fail(toErrorMessage(err)) } finally { setSaving(false) }
  }

  const showFresh = (r: ResolvedCitation) => { setFresh({ draft: toDraft(r), source: r.source }); setKeepBoth(false); setSelectedId(null); setJustSaved(null) }
  const select = (id: string) => {
    if (fresh && !confirmDiscard('Open another reference?')) return
    setSelectedId(id); setFresh(null); setJustSaved(null)
  }
  const openExisting = (id: string) => { setSelectedId(id); setFresh(null); setJustSaved(null); flash(id) }
  const closeCard = () => {
    if (!confirmDiscard('Close this reference?')) return
    setFresh(null); setSelectedId(null); setJustSaved(null); addRef.current?.focus()
  }
  const onManual = (d: { type: string; value: string } | null) => {
    setFresh({ draft: { ...EMPTY_DRAFT, doi: d?.type === 'doi' ? d.value : null, url: d?.type === 'url' ? d.value : null }, source: null })
    setKeepBoth(false); setSelectedId(null); setJustSaved(null); announce('Empty form opened. Enter the details by hand.')
  }

  const example = useMemo(() => formatRecord(EXAMPLE_DRAFT, style, variant)?.text ?? null, [style, variant])
  const dirty = !!selected && !!edit && !same(selected, edit)
  // Unsaved work: a new result that is not in the library yet, or edits to a saved reference.
  const unsaved = !!fresh || dirty
  useUnsavedGuard(unsaved)
  const confirmDiscard = useConfirmDiscard(unsaved)

  return (
    <div className="flex h-full flex-col overflow-hidden bg-white">
      <div role="status" aria-live="polite" className="sr-only">{live}</div>

      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border-h bg-white px-5 py-2.5">
        <p className="min-w-[12rem] flex-1 text-[13px] text-slate-700">Turn a DOI, URL or text into a formatted reference.</p>
        <label className="flex items-center gap-2 whitespace-nowrap text-[12px] font-medium text-slate-700">
          Citation style
          <select className={`${cls.input} h-8 w-auto py-0`} value={style} onChange={e => { setStyle(e.target.value as FormatStyle); announce(`Style changed to ${FORMAT_LABELS[e.target.value as FormatStyle]}.`) }}>
            {FORMAT_STYLES.map(s => <option key={s} value={s}>{FORMAT_LABELS[s]}</option>)}
          </select>
        </label>
        {style === 'harvard' && (
          <label className="flex items-center gap-2 whitespace-nowrap text-[12px] font-medium text-slate-700">
            Harvard version
            <select className={`${cls.input} h-8 w-auto py-0`} value={harvardVariant} onChange={e => { if (isHarvardVariant(e.target.value)) { setHarvardVariant(e.target.value); announce('Harvard version changed.') } }}>
              {HARVARD_VARIANTS.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}
            </select>
          </label>
        )}
        <p className="basis-full text-[12px] text-slate-600 sm:basis-auto">Changing the style reformats every reference shown here and in exports. Your saved details are not changed.</p>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
        <main className="order-1 min-w-0 flex-1 space-y-5 p-5 md:order-2 md:overflow-y-auto">
          <AddReference ref={addRef} library={citations} resolve={c.resolveQuiet} onResolved={showFresh} onReview={showFresh} onSaveMany={onSaveMany} announce={announce}
            onOpenLibrary={() => setPickerOpen(true)} onManual={onManual} />

          {fresh && (
            <ResultCard draft={fresh.draft} onDraft={d => setFresh({ ...fresh, draft: d })} style={style} variant={variant} mode="new" source={fresh.source}
              duplicate={duplicate} saving={saving} onSave={() => void onSaveFresh()} onSaveAndAddAnother={() => void onSaveFresh(true)}
              onLookupMissing={() => void onLookupMissing()} lookingUp={lookingUp} onClose={closeCard} onCopy={copy}
              onOpenExisting={x => openExisting(x.id)} onKeepBoth={() => setKeepBoth(true)} onMerge={x => void onMerge(x)} />
          )}

          {!fresh && selected && edit && (
            <ResultCard key={selected.id} draft={edit} onDraft={d => { setEdit(d); setJustSaved(null) }} style={style} variant={variant} mode="saved" dirty={dirty} justSaved={justSaved === selected.id}
              saving={saving} onSave={() => void onSaveEdit()} onLookupMissing={() => void onLookupMissing()} lookingUp={lookingUp} onClose={closeCard} onCopy={copy} onUndoSave={() => void onUndoSave()} />
          )}

          {!fresh && !selected && (
            <section aria-label="Example" className="rounded-xl border border-dashed border-slate-300 p-4">
              <p className="text-[13px] text-slate-700">Paste a DOI, URL or reference above, then choose Generate reference. Select a saved reference to see it here.</p>
              <div className="mt-3">
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-700">Example · {FORMAT_LABELS[style]}</span>
                <p className="mt-2 border-l-[3px] border-slate-300 pl-3 font-serif text-[14px] leading-relaxed text-slate-800">{example}</p>
              </div>
            </section>
          )}
        </main>

        <div className="order-2 flex max-h-[34rem] min-h-0 shrink-0 flex-col border-t border-border-h md:order-1 md:max-h-none md:w-80 md:border-r md:border-t-0">
          <LibraryPanel citations={citations} isLoading={isLoading} style={style} variant={variant} selectedId={selectedId} sources={sources} flashId={flashId}
            onSelect={select} onDelete={onDelete} onCopy={copy} onError={fail} announce={announce} />
        </div>
      </div>

      {undo && (
        <div role="status" className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl bg-slate-900 px-4 py-2.5 text-[13px] text-white shadow-lg">
          Deleted {undo.rows.length} reference{undo.rows.length === 1 ? '' : 's'}.
          <button type="button" className="rounded px-1.5 font-semibold text-purple-tint underline outline-none focus-visible:ring-2 focus-visible:ring-white" onClick={onUndoDelete}>Undo</button>
        </div>
      )}

      {pickerOpen && <ResearchLibraryPicker library={citations} onClose={() => setPickerOpen(false)}
        onAdd={async drafts => { const n = await onSaveMany(drafts.map(draft => ({ draft }))); announce(`Added ${n} from Research Library.`); return n }} />}
    </div>
  )
}
