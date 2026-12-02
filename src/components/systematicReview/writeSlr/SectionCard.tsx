import { useEffect, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Loader2, RefreshCw, RotateCcw, Undo2 } from 'lucide-react'
import { systematicReviewApi } from '../../../api/systematicReview'
import { MANUSCRIPT_CREDITS, kindLabel, wordNote } from '../../../lib/writeSlrAids'
import { useCreditGate } from '../../../hooks/useCreditGate'
import { CREDIT_COSTS } from '../../../config/creditCosts'
import type { ManuscriptSection } from '../../../types/systematicReview'
import ConfirmActionModal from '../../app/ConfirmActionModal'
import { Notice } from '../../literatureReview/ui'
import { btn, inputClass } from '../../literatureReview/styles'

const apiMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: { message?: string } } }; message?: string })?.response?.data?.error?.message ?? fallback

type SaveState = 'saved' | 'saving' | 'unsaved' | 'failed'

/**
 * One section. Built sections (Methods and the two tables) are made from the review's data: they refresh for free and are read as rendered
 * tables or prose. Written sections are the model's: regenerating one costs credits (shown on the button). Either can be edited; an edit is saved
 * on leaving the box, with the state shown, and the system's text and the text before the last regenerate can both be brought back.
 */
export function SectionCard({ reviewId, label, hint, section, onSection }: {
  reviewId: string
  label: string
  hint: string
  section: ManuscriptSection
  /** The section as the server now has it. */
  onSection: (s: ManuscriptSection) => void
}) {
  const hasEnoughCredits = useCreditGate()
  const built = section.kind === 'Built'
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(section.content)
  const [save, setSave] = useState<SaveState>('saved')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmRegenerate, setConfirmRegenerate] = useState(false)

  useEffect(() => { if (!editing) { setText(section.content); setSave('saved') } }, [section.content, editing])

  const persist = async () => {
    if (text === section.content) { setSave('saved'); return }
    setSave('saving')
    try {
      onSection(await systematicReviewApi.updateManuscriptSection(reviewId, section.key, text))
      setSave('saved')
    } catch {
      setSave('failed')
    }
  }

  const act = async (key: string, action: () => Promise<ManuscriptSection>, failure: string) => {
    setBusy(key)
    setError(null)
    try { onSection(await action()) } catch (err) { setError(apiMessage(err, failure)) } finally { setBusy(null); setConfirmRegenerate(false) }
  }

  const regenerate = () => {
    if (!built && !hasEnoughCredits(CREDIT_COSTS.systematicReviewManuscriptGeneration)) { setConfirmRegenerate(false); return }
    void act('regen', () => systematicReviewApi.regenerateManuscriptSection(reviewId, section.key), `Couldn't ${built ? 'refresh' : 'regenerate'} this section. Nothing was changed.`)
  }

  return (
    <section aria-labelledby={`sr-ms-${section.key}`} className="rounded-xl border border-slate-200 bg-white">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-100 px-4 py-3">
        <h3 id={`sr-ms-${section.key}`} className="text-[15px] font-semibold text-slate-900">{label}</h3>
        <span className="text-[13px] text-slate-700">{kindLabel(section)} · {wordNote(section)}</span>
        {section.isEdited && <span className="rounded border border-purple-200 bg-purple-50 px-1.5 text-[12px] font-medium text-purple-deep">Edited by you</span>}
        <span role="status" className="text-[13px] text-slate-700">
          {save === 'saving' ? 'Saving…' : save === 'unsaved' ? 'Not saved yet' : save === 'failed' ? '' : editing ? 'Saved' : ''}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button type="button" className={btn.small} onClick={() => { if (editing) void persist(); setEditing(e => !e) }}>{editing ? 'Preview' : 'Edit'}</button>
          <button type="button" className={btn.small} disabled={busy !== null}
            onClick={() => (!built && section.isEdited ? setConfirmRegenerate(true) : regenerate())}>
            {busy === 'regen' ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <RefreshCw size={13} aria-hidden />}
            {built ? 'Refresh (free)' : `Regenerate (${MANUSCRIPT_CREDITS} credits)`}
          </button>
        </div>
      </header>

      <div className="px-4 py-3">
        <p className="mb-2 text-[13px] text-slate-700">{hint}</p>
        {editing ? (
          <textarea aria-label={`${label} text`} className={inputClass + ' min-h-[160px] font-mono text-[13px] leading-relaxed'} value={text}
            rows={Math.max(6, Math.ceil(text.length / 90))}
            onChange={e => { setText(e.target.value); setSave('unsaved') }} onBlur={() => void persist()} />
        ) : section.content.trim() ? (
          <div className="prose prose-sm max-w-none overflow-x-auto text-[14px] leading-relaxed text-slate-900 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-slate-200 [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-50 [&_th]:px-2 [&_th]:py-1 [&_th]:text-left">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{section.content}</ReactMarkdown>
          </div>
        ) : <p className="text-[14px] text-slate-700">This section is empty.</p>}

        {save === 'failed' && (
          <div className="mt-2"><Notice tone="error" role="alert">
            Couldn't save your edit. It is still in the box.{' '}
            <button type="button" className={btn.link} onClick={() => void persist()}>Try again</button>
          </Notice></div>
        )}
        {error && <div className="mt-2"><Notice tone="error" role="alert">{error}</Notice></div>}

        {(section.canRestoreWritten || section.hasPrevious) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {section.canRestoreWritten && (
              <button type="button" className={btn.small} disabled={busy !== null}
                onClick={() => void act('written', () => systematicReviewApi.restoreManuscriptSection(reviewId, section.key, 'written'), "Couldn't restore that.")}>
                <RotateCcw size={13} aria-hidden /> Go back to the written version
              </button>
            )}
            {section.hasPrevious && (
              <button type="button" className={btn.small} disabled={busy !== null}
                onClick={() => void act('previous', () => systematicReviewApi.restoreManuscriptSection(reviewId, section.key, 'previous'), "Couldn't undo that.")}>
                <Undo2 size={13} aria-hidden /> Swap with the earlier text
              </button>
            )}
          </div>
        )}
      </div>

      <AnimatePresence>
        {confirmRegenerate && (
          <ConfirmActionModal
            title={`Regenerate ${label}?`}
            message={`This replaces your edits with a fresh draft and costs ${MANUSCRIPT_CREDITS} credits. Your text is kept: use "Swap with the earlier text" to get it back.`}
            confirmLabel="Regenerate"
            onClose={() => setConfirmRegenerate(false)}
            onConfirm={async () => { regenerate() }}
          />
        )}
      </AnimatePresence>
    </section>
  )
}
