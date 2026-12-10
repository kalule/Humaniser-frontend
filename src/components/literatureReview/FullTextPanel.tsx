import { useMemo, useRef, useState } from 'react'
import { FileUp, Search } from 'lucide-react'
import { literatureMatrixApi } from '../../api/literatureMatrix'
import { failureMessage, UPLOAD_EXTENSIONS, type MatrixStudy } from '../../lib/literatureMatrix'
import { fullTextSummary, lookupSummary, type LookupTally } from '../../lib/literatureReviewFullText'
import { materialLabel } from '../../lib/literatureMatrix'
import { Notice } from './ui'
import { btn } from './styles'

/** How many free-copy lookups run at once. Each can take up to a minute (it asks the open-access services), so a few at a time keeps a long list moving. */
const CONCURRENCY = 4
const SHOWN = 8

/**
 * The sources that will be read from their abstract only, with what can be done about it: look up a free open-access copy by DOI for all of
 * them (free: no model call, no credits), or upload the PDF for one. States the limitation plainly, because evidence read from an abstract
 * is shallower and the draft has to say so. Shows nothing when every source already has its full text.
 */
export function FullTextPanel({ rows, onRowsChange, hiddenIds, uploadAllowed, uploadBlockedReason, onChanged }: {
  /** The matrix rows, loaded once by the step. Null while loading. */
  rows: MatrixStudy[] | null
  onRowsChange: (update: (rows: MatrixStudy[]) => MatrixStudy[]) => void
  hiddenIds: ReadonlySet<string>
  /** Uploading sends the text to the AI service, so it needs the agreement the Extract step asks for. */
  uploadAllowed: boolean
  uploadBlockedReason: string
  /** Told when a copy was found or uploaded, so the table below and the counts refresh. */
  onChanged: () => void
}) {
  const [error, setError] = useState<string | null>(null)
  const [tally, setTally] = useState<LookupTally | null>(null)
  const [running, setRunning] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [rowBusy, setRowBusy] = useState<string | null>(null)
  // What was just done, kept here (not on the row) because a source leaves the list the moment it has its full text.
  const [note, setNote] = useState('')
  const stop = useRef(false)

  const summary = useMemo(() => fullTextSummary(rows ?? [], hiddenIds), [rows, hiddenIds])
  const replace = (study: MatrixStudy) => onRowsChange(rs => rs.map(r => r.id === study.id ? study : r))

  const lookupAll = async () => {
    const targets = summary.lookupable
    stop.current = false
    setRunning(true)
    setError(null)
    const t: LookupTally = { found: 0, notFound: 0, failed: 0, done: 0, total: targets.length, stopped: false }
    setTally({ ...t })
    let next = 0
    const worker = async () => {
      while (!stop.current) {
        const study = targets[next++]
        if (!study) return
        try {
          const res = await literatureMatrixApi.findFullText(study.id)
          if (res.found) { t.found++; replace(res.study) } else t.notFound++
        } catch (e) {
          // The server's lookup limit: stop asking, and leave this one (and those still in flight) unchecked rather than failed.
          if ((e as { response?: { status?: number } })?.response?.status === 429) {
            t.limited = true
            stop.current = true
            setTally({ ...t })
            return
          }
          t.failed++
        }
        t.done++
        setTally({ ...t })
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, targets.length) }, worker))
    t.stopped = stop.current
    setTally({ ...t })
    setRunning(false)
    if (t.found > 0) onChanged()
  }

  const upload = async (study: MatrixStudy, file: File) => {
    setRowBusy(study.id)
    setError(null)
    try {
      replace(await literatureMatrixApi.attachFullText(study.id, file, true))
      setNote(`Full text added to ${study.title}.`)
      onChanged()
    } catch (e) { setError(failureMessage(e, 'upload')) } finally { setRowBusy(null) }
  }

  if (rows === null) return null
  if (!summary.banner) return null
  const listed = showAll ? summary.needText : summary.needText.slice(0, SHOWN)
  const accept = UPLOAD_EXTENSIONS.join(',')
  return (
    <section aria-label="Full text" className="mt-3 space-y-2 rounded-lg border border-sky-300 bg-sky-50 p-3 text-[13px] text-sky-950">
      <p className="font-medium">{summary.banner}</p>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btn.small} disabled={running || summary.lookupable.length === 0} onClick={() => void lookupAll()}>
          <Search size={13} aria-hidden />Look up free full text for {summary.lookupable.length}
        </button>
        {running ? <button type="button" className={btn.small} onClick={() => { stop.current = true }}>Stop</button> : null}
        <span className="text-[12px]">Free: no credits. A lookup uses each source's DOI{summary.lookupable.length < summary.needText.length ? `, so ${summary.needText.length - summary.lookupable.length} without a DOI need an upload` : ''}.</span>
      </div>
      {tally ? <p role="status" aria-live="polite" className="text-[12px]">{lookupSummary(tally)}</p> : null}
      {note ? <p role="status" aria-live="polite" className="text-[12px] font-medium text-green-900">{note}</p> : null}
      <ul className="divide-y divide-sky-200">
        {listed.map(r => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{r.title}</span>
            <span className="text-[12px] text-sky-900">{materialLabel(r.material).short}</span>
            <label className={`${btn.small} cursor-pointer ${!uploadAllowed || rowBusy === r.id ? 'pointer-events-none opacity-50' : ''}`} title={uploadAllowed ? undefined : uploadBlockedReason}>
              <FileUp size={13} aria-hidden />{rowBusy === r.id ? 'Uploading…' : 'Upload PDF'}
              <input type="file" accept={accept} className="sr-only" disabled={!uploadAllowed || rowBusy === r.id} aria-label={`Upload the full text of ${r.title}`}
                onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(r, f) }} />
            </label>
          </li>
        ))}
      </ul>
      {summary.needText.length > SHOWN ? (
        <button type="button" className={btn.link} onClick={() => setShowAll(v => !v)}>{showAll ? 'Show fewer' : `Show all ${summary.needText.length}`}</button>
      ) : null}
      {!uploadAllowed ? <p className="text-[12px]">{uploadBlockedReason}</p> : null}
    </section>
  )
}
