import { useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, RefreshCw, X } from 'lucide-react'
import { systematicReviewApi } from '../../../api/systematicReview'
import { basisLabel, cellLabel, cellState, keepEditsSentence, staleSource, textBasis } from '../../../lib/extractionAids'
import type { ExtractedValueItem, ExtractionRecord, ExtractionVariable } from '../../../types/systematicReview'
import { Notice } from '../../literatureReview/ui'
import { btn, inputClass } from '../../literatureReview/styles'

const apiMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ?? fallback

/** The text with the first occurrence of the quote marked, or the text alone when the quote is not in it word for word. */
function Highlighted({ text, quote }: { text: string; quote: string | null }) {
  const at = quote ? text.toLowerCase().indexOf(quote.toLowerCase()) : -1
  if (!quote || at < 0) return <>{text}</>
  return <>{text.slice(0, at)}<mark ref={el => el?.scrollIntoView?.({ block: 'nearest' })} className="rounded bg-yellow-200 px-0.5 text-slate-900">{text.slice(at, at + quote.length)}</mark>{text.slice(at + quote.length)}</>
}

/**
 * One study, opened from the table: the text the model read next to each value, with the quote it gave marked in that text. The student
 * confirms a value as read, corrects it (the model's answer is kept and can be put back), or has the study read again.
 */
export function StudyPanel({ reviewId, record, variables, onClose, onRecord, onChanged }: {
  reviewId: string
  record: ExtractionRecord
  variables: ExtractionVariable[]
  onClose: () => void
  /** The study as the server now has it (after a re-read). */
  onRecord: (r: ExtractionRecord) => void
  /** Something about a value changed: reload the table and the review's counts. */
  onChanged: () => void
}) {
  const basis = textBasis(record)
  const [view, setView] = useState<'abstract' | 'fullText'>(basis === 'full-text' ? 'fullText' : 'abstract')
  const [fullText, setFullText] = useState<string | null | undefined>(undefined)
  const [quote, setQuote] = useState<string | null>(null)
  const [editing, setEditing] = useState<{ id: string; draft: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [askRerun, setAskRerun] = useState(false)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => { closeRef.current?.focus() }, [record.paperId])
  useEffect(() => { setView(basis === 'full-text' ? 'fullText' : 'abstract'); setFullText(undefined); setQuote(null); setEditing(null); setAskRerun(false) }, [record.paperId, basis])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    if (view !== 'fullText' || fullText !== undefined) return
    let live = true
    systematicReviewApi.getPaperFullText(reviewId, record.paperId)
      .then(r => { if (live) setFullText(r.fullTextContent) }).catch(() => { if (live) setFullText(null) })
    return () => { live = false }
  }, [view, fullText, reviewId, record.paperId])

  const valueOf = (variableId: string) => record.values.find(v => v.variableId === variableId)
  const editedCount = record.values.filter(v => v.isManualOverride).length
  const text = view === 'fullText' ? (fullText ?? '') : record.abstract
  const quoteMissing = useMemo(() => !!quote && !!text && !text.toLowerCase().includes(quote.toLowerCase()), [quote, text])

  const act = async (key: string, action: () => Promise<unknown>, failure: string) => {
    setBusy(key)
    setError(null)
    try { await action(); onChanged() } catch (err) { setError(apiMessage(err, failure)) } finally { setBusy(null) }
  }

  const rerun = (keepEdits: boolean) => {
    setAskRerun(false)
    void act('rerun', async () => onRecord(await systematicReviewApi.rerunExtractionForPaper(reviewId, record.paperId, keepEdits)),
      "Couldn't read this study again. Your values were not changed.")
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/30" onClick={onClose}>
      <aside role="dialog" aria-modal="true" aria-label={`Extracted values for ${record.title}`} onClick={e => e.stopPropagation()}
        className="flex h-full w-full max-w-[640px] flex-col overflow-y-auto bg-white shadow-2xl">
        <header className="flex items-start gap-3 border-b border-slate-200 p-4">
          <div className="min-w-0 flex-1">
            <h3 className="text-[16px] font-semibold text-slate-900">{record.title}</h3>
            <p className="text-[13px] text-slate-700">{record.authors} · {record.publicationDate} · {record.journal}</p>
            <p className="mt-1 text-[13px] text-slate-900">Read from: <strong>{basisLabel(basis)}</strong></p>
          </div>
          <button ref={closeRef} type="button" className={btn.small} aria-label="Close" onClick={onClose}><X size={14} aria-hidden /></button>
        </header>

        <div className="space-y-4 p-4">
          {error && <Notice tone="error" role="alert">{error}</Notice>}

          <section aria-label="Text that was read">
            <div className="flex items-center gap-2">
              <button type="button" className={view === 'abstract' ? btn.primary : btn.secondary} onClick={() => setView('abstract')}>Abstract</button>
              <button type="button" className={view === 'fullText' ? btn.primary : btn.secondary} disabled={record.fullTextStatus !== 'PdfUploaded'}
                title={record.fullTextStatus !== 'PdfUploaded' ? 'No full text for this study' : undefined} onClick={() => setView('fullText')}>Full text</button>
            </div>
            <div className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 text-[14px] leading-relaxed text-slate-900">
              {view === 'fullText' && fullText === undefined ? 'Loading the full text…'
                : text.trim() ? <Highlighted text={text} quote={quote} /> : 'No text to show.'}
            </div>
            {quoteMissing && <p className="mt-1 text-[13px] text-amber-900">This quote is not in the text shown word for word. Compare it with the study before you trust the value.</p>}
          </section>

          <ul className="space-y-3">
            {variables.map(variable => {
              const v: ExtractedValueItem | undefined = valueOf(variable.id)
              const state = cellState(v)
              const isEditing = editing?.id === v?.id
              return (
                <li key={variable.id} className="rounded-lg border border-slate-200 p-3">
                  <p className="text-[14px] font-semibold text-slate-900">{variable.name}{variable.isOutcome && <span className="ml-2 rounded bg-purple-100 px-1.5 text-[12px] font-medium text-purple-deep">Outcome</span>}</p>
                  {variable.description && <p className="text-[13px] text-slate-700">{variable.description}</p>}
                  {v && (
                    <>
                      {isEditing && editing ? (
                        <div className="mt-2">
                          <label className="block text-[13px] font-medium text-slate-900">Value for {variable.name}
                            <textarea className={inputClass + ' mt-1'} rows={2} value={editing.draft} onChange={e => setEditing({ id: editing.id, draft: e.target.value })} />
                          </label>
                          <div className="mt-2 flex gap-2">
                            <button type="button" className={btn.primary} disabled={busy !== null}
                              onClick={() => void act(v.id, async () => { await systematicReviewApi.updateExtractedValue(reviewId, v.id, editing.draft); setEditing(null) }, "Couldn't save that value.")}>Save</button>
                            <button type="button" className={btn.secondary} onClick={() => setEditing(null)}>Cancel</button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <p className="mt-1 text-[15px] text-slate-900">{v.value ?? <span className="italic text-slate-700">{state === 'pending' ? 'Not read yet' : 'Not reported'}</span>}</p>
                          {cellLabel(state) && state !== 'not-reported' && state !== 'pending' && <p className="text-[13px] text-slate-800">{cellLabel(state)}</p>}
                          {state === 'edited' && v.aiValue !== undefined && v.aiValue !== null && <p className="text-[13px] text-slate-700">The model read: {v.aiValue}</p>}
                          {staleSource(record, v) && <p className="text-[13px] text-amber-900">Read from the abstract. The full text is available now: read this study again.</p>}
                          {v.sourceExcerpt && state !== 'edited' && (
                            <button type="button" className={btn.link + ' mt-1 text-[13px]'} onClick={() => { setQuote(v.sourceExcerpt); setView(v.sourceType === 'FullText' && record.fullTextStatus === 'PdfUploaded' ? 'fullText' : 'abstract') }}>
                              Show the quote in the text
                            </button>
                          )}
                          <div className="mt-2 flex flex-wrap gap-2">
                            {v.attempted && state !== 'edited' && !v.checkedAt && (
                              <button type="button" className={btn.small} disabled={busy !== null}
                                onClick={() => void act(v.id, () => systematicReviewApi.updateExtractedValue(reviewId, v.id, { confirm: true }), "Couldn't save that.")}>Looks right</button>
                            )}
                            <button type="button" className={btn.small} disabled={busy !== null} onClick={() => setEditing({ id: v.id, draft: v.value ?? '' })}>Edit</button>
                            {state === 'edited' && (
                              <button type="button" className={btn.small} disabled={busy !== null}
                                onClick={() => void act(v.id, () => systematicReviewApi.updateExtractedValue(reviewId, v.id, { restoreAi: true }), "Couldn't put that back.")}>Put back the model's answer</button>
                            )}
                            {v.checkedAt && state !== 'edited' && <span className="self-center text-[13px] text-slate-700">Checked by you</span>}
                          </div>
                        </>
                      )}
                    </>
                  )}
                </li>
              )
            })}
          </ul>

          <section aria-label="Read this study again" className="border-t border-slate-200 pt-3">
            {askRerun ? (
              <div className="space-y-2">
                <Notice tone="warning">{keepEditsSentence(editedCount)}</Notice>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={btn.primary} onClick={() => rerun(true)}>Keep my edits</button>
                  <button type="button" className={btn.secondary} onClick={() => rerun(false)}>Replace everything</button>
                  <button type="button" className={btn.secondary} onClick={() => setAskRerun(false)}>Cancel</button>
                </div>
              </div>
            ) : (
              <button type="button" className={btn.secondary} disabled={busy !== null || basis === 'none'} onClick={() => (editedCount > 0 ? setAskRerun(true) : rerun(true))}>
                {busy === 'rerun' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <RefreshCw size={14} aria-hidden />} Read this study again
              </button>
            )}
          </section>
        </div>
      </aside>
    </div>
  )
}
