import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Download, FileText, ShieldCheck } from 'lucide-react'
import { literatureReviewApi } from '../../api/literatureReview'
import { useLibraryStore } from '../../store/libraryStore'
import { formatStyleToEssayCitationStyle } from '../../lib/draftHandoffMapping'
import type { FormatStyle } from '../../types/citation'
import {
  errorMessage, isRunActive, readinessText, saveStudioHandOff,
  type Issue, type IssueList, type Review,
} from '../../lib/literatureReview'
import { Chip, Loading, Notice, Panel, RunBanner } from './ui'
import { btn, inputClass } from './styles'
import { useRunPoll } from '../../hooks/useRunPoll'
import { useConfirm } from '../ui/ConfirmDialog'
import { ShareDocumentButton } from '../sharing/ShareDocumentDialog'
import { ConstructCheck } from './ConstructCheck'

/** How many issues of one kind are listed per section before "Show all" (the SR ChecksPanel J1 pattern). */
export const ISSUES_SHOWN_PER_CODE = 5

/** The confirmation asked before exporting with blocking issues open (the server records the answer). */
export function acknowledgePrompt(count: number, unchecked = 0): string {
  const parts: string[] = []
  if (count > 0) parts.push(`${count} blocking issue${count === 1 ? ' is' : 's are'} open`)
  if (unchecked > 0) parts.push(`${unchecked} section${unchecked === 1 ? ' has' : 's have'} changed since the last check`)
  return `${parts.join(' and ') || 'Checks are open'}. Export anyway? This is recorded.`
}

/** The server's 409 when blocking issues are open and the request did not acknowledge them ("3 blocking issues are open. ..."). */
function acknowledgeableRefusal(e: unknown): number | null {
  const err = (e ?? {}) as { serverCode?: string; message?: string }
  if (err.serverCode !== 'EXPORT_BLOCKED' || !err.message || !/export anyway/i.test(err.message)) return null
  const n = /^(\d+) blocking/.exec(err.message)
  return n ? Number(n[1]) : 1
}

/**
 * Step 6: the check, the issues and the export. Every issue is listed, with its section, the text it is about and the rule, whatever the
 * server's export gate says. While blocking issues are open the server refuses export and the editor hand-off unless the student confirms
 * (decision D-2): the confirmation is recorded and the file is marked as a draft.
 */
export function ReviewStep({ review, onChanged }: { review: Review; onChanged: () => void }) {
  const navigate = useNavigate()
  const createDocument = useLibraryStore(s => s.createDocument)
  const { confirm, dialog } = useConfirm()
  const [data, setData] = useState<IssueList | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    literatureReviewApi.issues(review.id).then(setData).catch(e => setError(errorMessage(e, 'The check results could not be loaded.')))
  }, [review.id])
  useEffect(load, [load])
  const fetchVerify = useCallback(() => literatureReviewApi.latestRun(review.id, 'Verify'), [review.id])
  const verify = useRunPoll(fetchVerify, () => { load(); onChanged() })
  const fetchDraft = useCallback(() => literatureReviewApi.latestRun(review.id, 'Draft'), [review.id])
  const repair = useRunPoll(fetchDraft, () => { load(); onChanged() })
  const running = isRunActive(verify.run) || isRunActive(repair.run)

  const check = async () => {
    setBusy(true); setError(null)
    try { verify.setRun(await literatureReviewApi.verify(review.id)) } catch (e) { setError(errorMessage(e, 'The check could not be started.')) } finally { setBusy(false) }
  }
  const fix = async (issue: Issue) => {
    setBusy(true); setError(null)
    try { repair.setRun(await literatureReviewApi.repair(review.id, issue.id)) } catch (e) { setError(errorMessage(e, 'The fix could not be started.')) } finally { setBusy(false) }
  }
  const dismiss = async (issue: Issue, reason: string) => {
    setError(null)
    try { await literatureReviewApi.dismiss(review.id, issue.id, reason); load(); onChanged() } catch (e) { setError(errorMessage(e, 'The issue could not be dismissed.')) }
  }
  const askToAcknowledge = (count: number, unchecked = 0) => confirm({
    title: 'Export with open issues?', message: acknowledgePrompt(count, unchecked), confirmLabel: 'Export anyway', cancelLabel: 'Cancel', tone: 'warning',
  })
  /**
   * Runs an export with the gate: asks first when the check says blocking issues are open, and asks once more if the server finds
   * something the check had not (a leftover marker in the assembled text). Null when the student cancelled.
   */
  const gated = async <T,>(call: (acknowledge: boolean) => Promise<T>): Promise<T | null> => {
    const readiness = data?.readiness
    let acknowledge = false
    if (readiness && !readiness.ready && readiness.acknowledgeRequired) {
      if (!await askToAcknowledge(readiness.blockingOpen, readiness.notVerified.length)) return null
      acknowledge = true
    }
    try { return await call(acknowledge) } catch (e) {
      const count = acknowledge ? null : acknowledgeableRefusal(e)
      if (count === null) throw e
      if (!await askToAcknowledge(count)) return null
      return call(true)
    }
  }
  const download = async (format: 'docx' | 'pdf') => {
    setBusy(true); setError(null)
    try {
      const blob = await gated(ack => literatureReviewApi.exportFile(review.id, format, ack))
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${review.title.replace(/[^\w\- ]+/g, ' ').trim().slice(0, 80) || 'Literature review'}.${format}`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) { setError(errorMessage(e, 'The file could not be created.')) } finally { setBusy(false) }
  }
  const openInEditor = async () => {
    setBusy(true); setError(null)
    try {
      const handed = await gated(ack => literatureReviewApi.handOff(review.id, ack))
      if (!handed) { setBusy(false); return }
      const result = { ...(handed as Record<string, unknown>), title: review.title }
      const doc = await createDocument({ title: review.title, documentType: 'LiteratureReview', citationStyle: review.citationStyle as FormatStyle })
      saveStudioHandOff(doc.id, { result, citationStyle: formatStyleToEssayCitationStyle(review.citationStyle as FormatStyle) })
      navigate(`/app/editor/${doc.id}`)
    } catch (e) { setError(errorMessage(e, 'The review could not be opened in the editor.')); setBusy(false) }
  }
  const goToSection = (code: string) => navigate({ search: '?step=draft', hash: `#lr-sec-${code}` })

  if (!data && !error) return <Panel><Loading /></Panel>
  const open = data?.issues.filter(i => i.status === 'Open' || i.status === 'Stale') ?? []
  const blocking = open.filter(i => i.severity === 'Blocking')
  const warnings = open.filter(i => i.severity === 'Warning')
  // Export goes ahead when ready, or after a confirmation when blocking issues are all that stand in the way.
  const exportable = !!data && (data.readiness.ready || !!data.readiness.acknowledgeRequired) && !running
  const draftOnly = !!data && !data.readiness.ready && !!data.readiness.acknowledgeRequired

  return (
    <div className="space-y-4">
      {dialog}
      <Panel title="Check and export" id="lr-review" actions={<button type="button" onClick={() => void check()} disabled={busy || running} className={btn.secondary}><ShieldCheck size={16} aria-hidden /> Check the review</button>}>
        {data ? <Notice tone={data.readiness.ready && data.readiness.blockingOpen === 0 ? 'success' : 'warning'} role="status">{readinessText(data.readiness)}</Notice> : null}
        <div className="mt-2 space-y-2">
          <RunBanner run={verify.run} label="Checking" />
          {isRunActive(repair.run) ? <RunBanner run={repair.run} label="Fixing" /> : null}
          {error ? <Notice tone="error">{error}</Notice> : null}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => void openInEditor()} disabled={!exportable || busy} className={btn.primary}><FileText size={16} aria-hidden /> Open in editor</button>
          <button type="button" onClick={() => void download('docx')} disabled={!exportable || busy} className={btn.secondary}><Download size={16} aria-hidden /> Word</button>
          <button type="button" onClick={() => void download('pdf')} disabled={!exportable || busy} className={btn.secondary}><Download size={16} aria-hidden /> PDF</button>
          {data?.readiness.ready ? <ShareDocumentButton kind="LiteratureReview" documentId={review.id} /> : null}
        </div>
        {!exportable && data ? <p className="mt-2 text-[12px] text-slate-600">Export opens once every section is written and has been checked as it now reads.</p> : null}
        {draftOnly ? <p className="mt-2 text-[12px] text-slate-600">Exporting now asks you to confirm the open blocking issues; the file is then marked as a draft.</p> : null}
        <p className="mt-2 text-[12px] text-slate-600">In the editor the text is yours to change; the studio's checks apply to what you export from here.</p>
      </Panel>

      <ConstructCheck reviewId={review.id} onFinished={() => { load(); onChanged() }} />
      <IssueGroup title={`Blocking (${blocking.length})`} empty="Nothing blocking." issues={blocking} busy={busy || running} onFix={fix} onDismiss={dismiss} onGoTo={goToSection} />
      <IssueGroup title={`Warnings (${warnings.length})`} empty="No warnings." issues={warnings} busy={busy || running} onFix={fix} onDismiss={dismiss} onGoTo={goToSection} />
      {data && data.issues.some(i => i.status === 'Dismissed') ? (
        <Panel title="Dismissed" id="lr-dismissed">
          <ul className="space-y-1.5 text-[13px] text-slate-700">{data.issues.filter(i => i.status === 'Dismissed').map(i => <li key={i.id}>{i.message} <span className="text-slate-500">— your reason: {i.dismissReason}</span></li>)}</ul>
        </Panel>
      ) : null}
    </div>
  )
}

/** The section heading an issue is listed under: its outline title, else its code made readable, else the whole review. */
function sectionHeading(issue: Issue): string {
  if (issue.sectionTitle) return issue.sectionTitle
  return (issue.sectionCode ?? '').replace(/^[a-z]+-/, '').replace(/-/g, ' ') || 'Whole review'
}

/**
 * Issues by section; within a section, repeats of one rule are grouped, the first five listed and the rest behind "Show all". A review
 * once showed 21 identical "unfinished text" findings in one generated table, burying the few that mattered.
 */
function IssueGroup({ title, empty, issues, busy, onFix, onDismiss, onGoTo }: {
  title: string; empty: string; issues: Issue[]; busy: boolean; onFix: (i: Issue) => void; onDismiss: (i: Issue, reason: string) => Promise<void>
  onGoTo: (code: string) => void
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const sections = [...new Set(issues.map(i => i.sectionCode ?? ''))]
  return (
    <Panel title={title}>
      {issues.length === 0 ? <p className="text-[13px] text-slate-700">{empty}</p> : sections.map(code => {
        const inSection = issues.filter(i => (i.sectionCode ?? '') === code)
        const codes = [...new Set(inSection.map(i => i.code))]
        return (
          <section key={code} className="mb-3 last:mb-0" aria-label={sectionHeading(inSection[0])}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-[12px] font-medium uppercase tracking-wide text-slate-600">{sectionHeading(inSection[0])}</h3>
              {code ? (
                <a href={`?step=draft#lr-sec-${code}`} onClick={e => { e.preventDefault(); onGoTo(code) }} className="text-[12px] font-medium text-purple-text underline">
                  Go to section
                </a>
              ) : null}
            </div>
            {codes.map(rule => {
              const items = inSection.filter(i => i.code === rule)
              const key = `${code}|${rule}`
              const all = expanded[key] ?? false
              const shown = all ? items : items.slice(0, ISSUES_SHOWN_PER_CODE)
              return (
                <div key={rule} className="mt-1">
                  {items.length > 1 ? <p className="text-[12px] text-slate-600">{rule} ({items.length})</p> : null}
                  <ul className="mt-1 space-y-2">{shown.map(i => <IssueRow key={i.id} issue={i} busy={busy} onFix={onFix} onDismiss={onDismiss} />)}</ul>
                  {items.length > ISSUES_SHOWN_PER_CODE ? (
                    <button type="button" className="mt-1 text-[12px] underline" aria-expanded={all} onClick={() => setExpanded(x => ({ ...x, [key]: !all }))}>
                      {all ? 'Show fewer' : `Show all ${items.length}`}
                    </button>
                  ) : null}
                </div>
              )
            })}
          </section>
        )
      })}
    </Panel>
  )
}

function IssueRow({ issue, busy, onFix, onDismiss }: { issue: Issue; busy: boolean; onFix: (i: Issue) => void; onDismiss: (i: Issue, reason: string) => Promise<void> }) {
  const [dismissing, setDismissing] = useState(false)
  const [reason, setReason] = useState('')
  return (
    <li className="rounded-lg border border-slate-200 p-3 text-[13px]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 flex-1 text-slate-900"><span className="mr-1.5 font-mono text-[11px] text-slate-600">{issue.code}</span>{issue.message}</p>
        {issue.status === 'Stale' ? <Chip className="border-slate-300 bg-slate-50 text-slate-800">Changed since the check</Chip> : null}
      </div>
      {issue.claimText ? <p className="mt-1 border-l-2 border-slate-200 pl-2 text-slate-700">“{issue.claimText}”</p> : null}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {issue.sectionCode ? <button type="button" disabled={busy} onClick={() => onFix(issue)} className={btn.small}>Fix{issue.repairAttempts ? ` again (${issue.repairAttempts} tried)` : ''}</button> : null}
        {issue.canDismiss ? <button type="button" disabled={busy} onClick={() => setDismissing(v => !v)} aria-expanded={dismissing} className={btn.small}>Dismiss…</button>
          : issue.status === 'Open' ? <span className="text-[12px] text-slate-600">{issue.repairAttempts === 0 ? 'Try Fix once before dismissing.' : 'This has to be fixed, not dismissed.'}</span> : null}
      </div>
      {dismissing ? (
        <form className="mt-2 space-y-1.5" onSubmit={e => { e.preventDefault(); void onDismiss(issue, reason).then(() => setDismissing(false)) }}>
          <label htmlFor={`lr-dismiss-${issue.id}`} className="block text-[13px] font-medium text-slate-900">Why does this not apply?</label>
          <textarea id={`lr-dismiss-${issue.id}`} rows={2} value={reason} maxLength={500} onChange={e => setReason(e.target.value)} className={inputClass} />
          <button type="submit" disabled={reason.trim().length < 10} className={btn.small}>Dismiss with this reason</button>
        </form>
      ) : null}
    </li>
  )
}
