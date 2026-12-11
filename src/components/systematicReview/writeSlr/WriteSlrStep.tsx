import { useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import { Download, FileText, Loader2, RefreshCw } from 'lucide-react'
import toast from 'react-hot-toast'
import { systematicReviewApi } from '../../../api/systematicReview'
import { prismaApi, prismaUnreconciled } from '../../../api/prisma'
import { CREDIT_COSTS } from '../../../config/creditCosts'
import { useCreditGate } from '../../../hooks/useCreditGate'
import { downloadBlob } from '../../../lib/utils'
import { MANUSCRIPT_CREDITS, generateCostLine, progressLabel, regenerateAllWarning, sectionsInOrder } from '../../../lib/writeSlrAids'
import type { StepId } from '../../../lib/systematicReviewSteps'
import { useSystematicReviewStore } from '../../../store/systematicReviewStore'
import type { Manuscript, ManuscriptChecks, ManuscriptSection, SystematicReviewDetail } from '../../../types/systematicReview'
import type { ApiError } from '../../../types'
import ConfirmActionModal from '../../app/ConfirmActionModal'
import PrismaFlowDiagram from '../../app/PrismaFlowDiagram'
import { prismaPngBase64 } from '../../prisma/prismaExport'
import { Notice } from '../../literatureReview/ui'
import { btn } from '../../literatureReview/styles'
import { ChecksPanel } from './ChecksPanel'
import { SectionCard } from './SectionCard'
import { useManuscriptRun } from './useManuscriptRun'

/** The server refuses to write while screening is unfinished (409 MANUSCRIPT_NOT_READY) and says exactly what is outstanding. */
function readinessBlockers(err: unknown): { type: string; detail: string }[] | null {
  const e = err as Partial<ApiError> | undefined
  return e?.code === 'MANUSCRIPT_NOT_READY' ? ((e.details as { blockers?: { type: string; detail: string }[] } | undefined)?.blockers ?? []) : null
}

/** A 409 from the export gate carries the individual issues. Anything else is a genuine failure. */
function consistencyIssues(err: unknown): { type: string; section: string; detail: string }[] | null {
  const e = err as Partial<ApiError> | undefined
  return e?.code === 'MANUSCRIPT_CONSISTENCY_BLOCKED' ? ((e.details as { issues?: { type: string; section: string; detail: string }[] } | undefined)?.issues ?? []) : null
}

/**
 * Step 11 of a systematic review: the manuscript. All nine sections are shown in document order (the model writes six, three are built from the
 * review's data and refresh for free). Writing happens in the background with progress and either saves everything or nothing. The student reads
 * and edits each section, can go back to earlier text, sees what changed in the review since it was written, sees every check before exporting,
 * and exports a .docx with the PRISMA flow diagram as Figure 1.
 */
export function WriteSlrStep({ detail, onGoToStep }: { detail: SystematicReviewDetail; onGoToStep: (id: StepId) => void }) {
  const loadDetail = useSystematicReviewStore(s => s.loadDetail)
  const hasEnoughCredits = useCreditGate()
  const reviewId = detail.id

  const [manuscript, setManuscript] = useState<Manuscript | null>(detail.manuscript ?? null)
  const [checks, setChecks] = useState<ManuscriptChecks | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [blockers, setBlockers] = useState<{ type: string; detail: string }[] | null>(null)
  const [startError, setStartError] = useState<string | null>(null)
  const [confirmAll, setConfirmAll] = useState(false)
  // L1: "Write it up anyway" starts a paid write; it asks first, with the cost.
  const [confirmAnyway, setConfirmAnyway] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [exportIssues, setExportIssues] = useState<{ type: string; section: string; detail: string }[] | null>(null)
  const [showPrisma, setShowPrisma] = useState(false)

  useEffect(() => {
    let live = true
    systematicReviewApi.getManuscript(reviewId).then(m => { if (live) setManuscript(m) }).catch(() => {})
    systematicReviewApi.getManuscriptChecks(reviewId).then(c => { if (live) setChecks(c) }).catch(() => {})
    return () => { live = false }
  }, [reviewId, refreshKey])

  const reload = useCallback(async () => {
    setRefreshKey(k => k + 1)
    await loadDetail(reviewId).catch(() => {})
  }, [loadDetail, reviewId])

  const run = useManuscriptRun(reviewId, () => { void reload() })

  const noStudies = !detail.fullTextScreeningSummary || detail.fullTextScreeningSummary.included === 0
  const hasManuscript = !!manuscript && manuscript.sections.length > 0
  const sections = useMemo(() => sectionsInOrder(manuscript?.sections ?? []), [manuscript])
  const staleReasons = manuscript?.staleReasons ?? []
  const edited = (manuscript?.sections ?? []).filter(s => s.isEdited).length
  const status = run.status
  const totalWords = manuscript?.sections.reduce((n, s) => n + s.wordCount, 0) ?? 0

  const write = async (acknowledgeIncomplete = false) => {
    if (!hasEnoughCredits(CREDIT_COSTS.systematicReviewManuscriptGeneration)) { setConfirmAll(false); return }
    setStartError(null)
    setBlockers(null)
    setExportIssues(null)
    try {
      await run.start(acknowledgeIncomplete)
    } catch (err) {
      const b = readinessBlockers(err)
      if (prismaUnreconciled(err)) void reload()
      else if (b) setBlockers(b)
      else setStartError("Couldn't start writing the manuscript. Nothing was changed or charged. Try again.")
    } finally { setConfirmAll(false) }
  }

  const setSection = (s: ManuscriptSection) => {
    setManuscript(m => (m ? { ...m, sections: m.sections.map(x => (x.key === s.key ? s : x)) } : m))
    void reload()
  }

  const refreshTables = async () => {
    setRefreshing(true)
    try { setManuscript(await systematicReviewApi.refreshManuscriptTables(reviewId)); void reload() }
    catch { toast.error("Couldn't refresh the tables. Nothing was changed.") }
    finally { setRefreshing(false) }
  }

  // Export is gated on the manuscript reconciling with the review's own data; the issues are shown and export can proceed on a second, explicit request.
  const exportDocx = async (acknowledgeConflicts = false) => {
    setExportError(null)
    setExportIssues(null)
    setExporting(true)
    try {
      // The PRISMA diagram goes in as Figure 1, drawn from the same server counts as the Results text. If it cannot be drawn here the manuscript is exported without it.
      let figure: string | null = null
      try {
        const flow = await prismaApi.flow(reviewId)
        if (flow.reconciled) figure = await prismaPngBase64(flow)
      } catch { figure = null }
      const blob = await prismaApi.manuscriptWithFigure(reviewId, figure, acknowledgeConflicts)
      const safeTitle = (detail.researchQuestion || 'systematic-review').slice(0, 60).replace(/[^\w\- ]/g, '').trim()
      downloadBlob(blob, `${safeTitle || 'systematic-review'}.docx`)
    } catch (err) {
      const issues = consistencyIssues(err)
      if (prismaUnreconciled(err)) void reload()
      else if (issues) setExportIssues(issues)
      else setExportError("Couldn't export the manuscript. Try again.")
    } finally { setExporting(false) }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-[20px] font-bold text-slate-900">Write your review</h2>
        <p className="mt-0.5 max-w-3xl text-[14px] text-slate-800">
          A full manuscript from everything in this review: Abstract, Introduction, Methods, Study characteristics, Risk of bias, Results, Discussion,
          Limitations and Conclusion. Citations come from your included studies, never from the model.
        </p>
      </div>

      {noStudies ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-14 text-center">
          <p className="text-[14px] font-semibold text-slate-900">No included studies yet.</p>
          <p className="mt-1 text-[13px] text-slate-700">The manuscript is written from the studies you include at full text screening.</p>
          <button type="button" className={btn.secondary + ' mt-3'} onClick={() => onGoToStep('screening-ft')}>Go to full text screening</button>
        </div>
      ) : (
        <>
          <ChecksPanel checks={checks ? { ...checks, issues: exportIssues ?? checks.issues } : exportIssues ? { readinessBlockers: [], prismaIssues: [], issues: exportIssues } : null}
            staleReasons={staleReasons} hasManuscript={hasManuscript} readinessOverride={blockers} refreshing={refreshing} generating={run.running}
            onWriteAnyway={() => setConfirmAnyway(true)} onRefreshTables={() => void refreshTables()} onOpenPrisma={() => setShowPrisma(true)} />

          <section aria-labelledby="sr-ms-run" className="rounded-xl border border-slate-200 bg-white p-4">
            <h3 id="sr-ms-run" className="text-[15px] font-semibold text-slate-900">{hasManuscript ? 'Your manuscript' : 'Write the manuscript'}</h3>

            {run.running ? (
              <div className="mt-2">
                <div role="status" aria-live="polite" className="flex items-center gap-2 text-[14px] text-slate-900">
                  <Loader2 size={15} className="animate-spin text-purple-accent" aria-hidden />
                  {progressLabel(status?.done ?? 0, status?.total ?? 0)}
                </div>
                <div className="mt-2 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label="Sections written"
                  aria-valuemin={0} aria-valuemax={status?.total ?? 0} aria-valuenow={status?.done ?? 0}>
                  <div className="h-full bg-purple-accent transition-all" style={{ width: `${status && status.total ? Math.min(100, Math.round((status.done / status.total) * 100)) : 0}%` }} />
                </div>
                <p className="mt-2 text-[13px] text-slate-700">You can leave this page; the writing keeps going. Nothing is saved until every section is done.</p>
              </div>
            ) : (
              <div className="mt-2 flex flex-wrap items-center gap-3">
                {hasManuscript ? (
                  <>
                    <button type="button" className={btn.primary} disabled={exporting} onClick={() => void exportDocx(false)}>
                      {exporting ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Download size={15} aria-hidden />} Export .docx
                    </button>
                    <button type="button" className={btn.secondary} onClick={() => setConfirmAll(true)}>
                      <RefreshCw size={15} aria-hidden /> Write it all again ({MANUSCRIPT_CREDITS} credits)
                    </button>
                    <span className="text-[13px] text-slate-700">{totalWords} words · {manuscript!.citations.length} citation{manuscript!.citations.length === 1 ? '' : 's'}</span>
                  </>
                ) : (
                  <>
                    <button type="button" className={btn.primary} disabled={run.busy} onClick={() => void write(false)}>
                      {run.busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : null} Write the manuscript
                    </button>
                    <span className="text-[13px] text-slate-700">{generateCostLine()}</span>
                  </>
                )}
              </div>
            )}

            {(status?.error || startError) && <div className="mt-3"><Notice tone="error" role="alert">{startError ?? status?.error}</Notice></div>}
            {run.loadFailed && !status && <div className="mt-3"><Notice tone="error" role="alert">Couldn't read the state of the writing. Reload the page to try again.</Notice></div>}
            {exportError && <div className="mt-3"><Notice tone="error" role="alert">{exportError}</Notice></div>}
            {exportIssues && exportIssues.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <span className="text-[13px] text-slate-800">The issues are listed above.</span>
                <button type="button" className={btn.secondary} disabled={exporting} onClick={() => void exportDocx(true)}>Export anyway</button>
              </div>
            )}
          </section>

          {!hasManuscript && !run.running && (
            <div className="rounded-xl border border-dashed border-slate-300 px-6 py-10 text-center">
              <FileText size={26} className="mx-auto mb-2 text-slate-500" aria-hidden />
              <p className="text-[14px] font-semibold text-slate-900">No manuscript yet</p>
              <p className="mx-auto mt-1 max-w-md text-[13px] text-slate-700">It is drafted from your criteria, included studies, extracted data, risk of bias and evidence grading.</p>
            </div>
          )}

          {hasManuscript && sections.map(({ def, section }) => section && (
            <SectionCard key={def.key} reviewId={reviewId} label={def.label} hint={def.hint} section={section} onSection={setSection} />
          ))}

          {hasManuscript && (
            <section aria-labelledby="sr-ms-cites" className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 id="sr-ms-cites" className="text-[15px] font-semibold text-slate-900">Citations ({manuscript!.citations.length})</h3>
              {manuscript!.citations.length === 0 ? (
                <p className="mt-1 text-[14px] text-slate-800">No studies have been included at full text screening, so there are no citations.</p>
              ) : (
                <ol className="mt-2 space-y-1.5">
                  {manuscript!.citations.map(c => (
                    <li key={c.paperId} className="text-[14px] leading-relaxed text-slate-900"><span className="font-semibold text-purple-deep">[{c.index}]</span> {c.citationText}</li>
                  ))}
                </ol>
              )}
            </section>
          )}
        </>
      )}

      {showPrisma && <PrismaFlowDiagram reviewId={reviewId} onClose={() => { setShowPrisma(false); void reload() }} />}

      <AnimatePresence>
        {confirmAll && (
          <ConfirmActionModal
            title="Write the whole manuscript again?"
            message={regenerateAllWarning(edited)}
            confirmLabel="Write it again"
            onClose={() => setConfirmAll(false)}
            onConfirm={async () => { await write(false) }}
          />
        )}
        {confirmAnyway && (
          <ConfirmActionModal
            title="Write it up with screening unfinished?"
            message={`The manuscript will draw its conclusions from a partly examined set of records, and will say so in its Abstract, Methods and Results. This costs ${CREDIT_COSTS.systematicReviewManuscriptGeneration} credits.`}
            confirmLabel={`Write it up anyway (${CREDIT_COSTS.systematicReviewManuscriptGeneration} credits)`}
            onClose={() => setConfirmAnyway(false)}
            onConfirm={async () => { setConfirmAnyway(false); await write(true) }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
