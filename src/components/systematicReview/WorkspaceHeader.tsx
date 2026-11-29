import { useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import toast from 'react-hot-toast'
import { Pencil } from 'lucide-react'
import { downloadBlob, formatDate } from '../../lib/utils'
import { useSystematicReviewStore } from '../../store/systematicReviewStore'
import { systematicReviewApi } from '../../api/systematicReview'
import type { SystematicReviewDetail } from '../../types/systematicReview'
import { ActionMenu, type MenuItem } from '../literatureReview/ActionMenu'
import RenameReviewModal from './RenameReviewModal'
import { SaveStatus, type SaveTracker } from './saveTracker'

/**
 * Workspace header: the review's name on one line (full text in a tooltip), Rename, the save state, and one "…" menu holding
 * everything that is not the step's primary action. The primary action lives in the step footer, so this row never competes
 * with it.
 */
export function WorkspaceHeader({ detail, currentStepId, currentStepLabel, tracker, onOpenPrismaDiagram }: {
  detail: SystematicReviewDetail
  currentStepId: string
  currentStepLabel: string
  tracker: SaveTracker
  onOpenPrismaDiagram: () => void
}) {
  const store = useSystematicReviewStore()
  const [renaming, setRenaming] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const name = detail.title?.trim() || detail.researchQuestion?.trim() || 'Untitled systematic review'
  const reviewedAt = detail.checkpoints[currentStepId]

  const run = async (key: string, action: () => Promise<void>) => {
    if (busy) return
    setBusy(key)
    try {
      await action()
    } catch (err) {
      // A 409 from the manuscript export is the consistency gate, not a failure: Write SLR lists the discrepancies and carries
      // the "export anyway" action.
      const blocked = (err as { response?: { status?: number } })?.response?.status === 409
      toast.error(blocked
        ? "The manuscript doesn't reconcile with this review's data. Open Write SLR to see what and export from there."
        : 'That did not work. Please try again.')
    } finally {
      setBusy(null)
    }
  }
  const csv = (key: string, label: string, fetcher: (id: string) => Promise<Blob>, filename: string, separated = false): MenuItem => ({
    key, label: busy === key ? `${label} (downloading…)` : label, separated, disabled: busy !== null,
    onSelect: () => void run(key, async () => downloadBlob(await fetcher(detail.id), filename)),
  })

  const items: MenuItem[] = [
    {
      key: 'reviewed',
      label: reviewedAt ? 'Confirm step reviewed again' : 'Mark this step reviewed',
      description: reviewedAt ? `${currentStepLabel} last confirmed ${formatDate(reviewedAt)}` : 'A note for your records; it does not change progress.',
      onSelect: () => void run('reviewed', async () => {
        await store.markCheckpointReviewed(detail.id, currentStepId)
        toast.success(`${currentStepLabel} marked reviewed.`)
      }),
    },
    { key: 'prisma', label: 'PRISMA diagram', onSelect: onOpenPrismaDiagram },
    csv('papers', 'Export papers (CSV)', store.exportPapersCsv, 'papers.csv', true),
    csv('papers-ris', 'Export papers (RIS)', store.exportPapersRis, 'papers.ris'),
    csv('screening', 'Export screening (CSV)', store.exportScreeningCsv, 'screening.csv'),
    csv('extraction', 'Export extraction (CSV)', store.exportExtractionCsv, 'extraction.csv'),
    csv('risk-of-bias', 'Export risk of bias (CSV)', store.exportRiskOfBiasCsv, 'risk-of-bias.csv'),
    csv('grade', 'Export GRADE evidence (CSV)', store.exportEvidenceGradingCsv, 'grade-evidence.csv'),
    csv('excluded', 'Export excluded studies (CSV)', store.exportExcludedStudiesCsv, 'excluded-studies.csv'),
    csv('amendments', 'Export protocol amendments (CSV)', systematicReviewApi.exportAmendmentsCsv, 'protocol-amendments.csv'),
    {
      key: 'prisma-json', label: 'Export PRISMA counts (JSON)', disabled: busy !== null,
      onSelect: () => void run('prisma-json', async () => {
        const data = await store.getPrismaFlow(detail.id)
        downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), 'prisma.json')
      }),
    },
    {
      key: 'manuscript', label: 'Export manuscript (Word)', disabled: busy !== null || detail.manuscript === null,
      description: detail.manuscript === null ? 'Available once Write SLR has a draft.' : undefined,
      onSelect: () => void run('manuscript', async () => downloadBlob(await store.exportManuscript(detail.id), 'systematic-review.docx')),
    },
    detail.researchProjectId
      ? {
          key: 'send', label: 'Send included studies to project', separated: true, disabled: busy !== null,
          onSelect: () => void run('send', async () => {
            const r = await systematicReviewApi.sendToProject(detail.id)
            toast.success(`${r.included} included ${r.included === 1 ? 'study' : 'studies'}: ${r.added} added to your project, ${r.alreadyInProject} already there.`)
          }),
        }
      : { key: 'library', label: 'Save to Library', separated: true, disabled: true, description: 'Not available yet.', onSelect: () => {} },
    {
      key: 'auto-run', label: 'Auto-run all steps', disabled: true,
      description: 'Not built yet. Screening and appraisal need your decisions, so run each step yourself.',
      onSelect: () => {},
    },
  ]

  return (
    <header className="shrink-0 border-b border-slate-200 px-4 py-3 sm:px-6">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-purple-text">Systematic review</p>
          <div className="flex min-w-0 items-center gap-1.5">
            <h1 title={name} className="truncate text-[19px] font-bold text-slate-900">{name}</h1>
            <button
              type="button" onClick={() => setRenaming(true)} aria-label="Rename review"
              className="shrink-0 rounded-md p-1 text-slate-600 outline-none hover:bg-slate-100 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-purple-accent/40"
            >
              <Pencil size={14} aria-hidden />
            </button>
          </div>
          <SaveStatus tracker={tracker} />
        </div>
        <ActionMenu label="More review actions" items={items} />
      </div>
      <AnimatePresence>
        {renaming && (
          <RenameReviewModal
            review={detail}
            onClose={() => setRenaming(false)}
            onSave={async title => { await tracker.track(() => store.renameReview(detail.id, title)); setRenaming(false) }}
          />
        )}
      </AnimatePresence>
    </header>
  )
}
