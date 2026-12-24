import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { AlertCircle, ChevronDown, Download, Loader2, Maximize2, Minus, Plus, X } from 'lucide-react'
import { prismaApi, prismaUnreconciled } from '../../api/prisma'
import { buildPrismaBoxes, formatCount, layoutPrisma } from '../../lib/prismaLayout'
import { downloadBlob } from '../../lib/utils'
import type { PrismaBoxData, PrismaFlowData, PrismaSnapshot, PrismaSnapshotStatus } from '../../types/prisma'
import { StepFooter } from '../literatureReview/StepFooter'
import PrismaChecklistPanel from './PrismaChecklistPanel'
import PrismaCountsCheck from './PrismaCountsCheck'
import { PrismaFlowSvg } from './PrismaFlowSvg'
import PrismaRecordsDrawer from './PrismaRecordsDrawer'
import PrismaSnapshotBanner from './PrismaSnapshotBanner'
import PrismaTableView, { PrismaSearchLogTable } from './PrismaTableView'
import { buildPrismaBundle, prismaPngBase64, prismaPngBlob, prismaSvgBlob } from './prismaExport'

type Tab = 'diagram' | 'table' | 'checklist' | 'search'
const TABS: { id: Tab; label: string }[] = [
  { id: 'diagram', label: 'Diagram' },
  { id: 'table', label: 'Table' },
  { id: 'checklist', label: 'PRISMA checklist' },
  { id: 'search', label: 'Search log' },
]

/** How often the open view re-reads the counts while the student works in another tab or window. */
const REFRESH_MS = 30_000

const narrow = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 767px)').matches

/**
 * The PRISMA 2020 view: the live diagram (every box opens its records), the same numbers as a table, the PRISMA 2020 checklist
 * and the search log, with a counts check and snapshot status. Every number comes from the server; this component only lays
 * them out.
 */
export default function PrismaView({ reviewId, reviewTitle, onClose, backLabel }: {
  reviewId: string
  reviewTitle: string
  onClose: () => void
  /** Set when the view is a workspace tab rather than an overlay: the close control becomes "Back to <step>" and Escape is left alone. */
  backLabel?: string
}) {
  const [searchParams] = useSearchParams()
  const currentStep = searchParams.get('step')
  const [live, setLive] = useState<PrismaFlowData | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [status, setStatus] = useState<PrismaSnapshotStatus | null>(null)
  const [viewing, setViewing] = useState<PrismaSnapshot | null>(null)
  const [tab, setTab] = useState<Tab>(() => (narrow() ? 'table' : 'diagram'))
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const [drawer, setDrawer] = useState<{ box: PrismaBoxData; line: string | null } | null>(null)
  const [scale, setScale] = useState(1)
  const [busy, setBusy] = useState<string | null>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const moreRef = useRef<HTMLDivElement>(null)
  const moreBtnRef = useRef<HTMLButtonElement>(null)
  const [confirmProvisional, setConfirmProvisional] = useState<null | (() => Promise<void>)>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const fittedRef = useRef(false)

  const load = useCallback(async () => {
    try {
      const [f, s] = await Promise.all([prismaApi.flow(reviewId), prismaApi.snapshots(reviewId).catch(() => null)])
      setLive(f)
      if (s) setStatus(s)
      setLoadError(false)
    } catch {
      setLoadError(true)
    }
  }, [reviewId])

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load() }, REFRESH_MS)
    const onFocus = () => void load()
    window.addEventListener('focus', onFocus)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', onFocus) }
  }, [load])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (moreOpen) {
        e.preventDefault()
        setMoreOpen(false)
        moreBtnRef.current?.focus()
        return
      }
      if (!drawer && !backLabel) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawer, moreOpen, onClose, backLabel])

  useEffect(() => {
    if (!moreOpen) return
    const onDown = (e: MouseEvent) => { if (!moreRef.current?.contains(e.target as Node)) setMoreOpen(false) }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [moreOpen])

  const flow = viewing?.flow ?? live
  const layout = useMemo(() => (flow ? layoutPrisma(buildPrismaBoxes(flow)) : null), [flow])
  const flaggedIds = useMemo(() => new Set((flow?.issues ?? []).filter(i => i.severity !== 'warning').map(i => i.boxId)), [flow])
  const currentIds = useMemo(() => new Set((flow?.boxes ?? []).filter(b => b.sourceStage === currentStep).map(b => b.id)), [flow, currentStep])

  const fit = useCallback(() => {
    if (!layout || !canvasRef.current) return
    const available = canvasRef.current.clientWidth - 24
    setScale(Math.max(0.4, Math.min(1.5, available / layout.width)))
  }, [layout])
  useEffect(() => {
    if (layout && tab === 'diagram' && !fittedRef.current) { fittedRef.current = true; fit() }
  }, [layout, tab, fit])

  const openBox = (id: string, line: string | null = null) => {
    const box = flow?.boxes.find(b => b.id === id)
    if (box && !viewing) setDrawer({ box, line })
  }
  const showBox = (id: string) => {
    setTab('diagram')
    setFocusedId(id)
    requestAnimationFrame(() => document.querySelector<SVGGElement>(`[data-box="${id}"]`)?.focus())
  }

  const viewSnapshot = async (id: string | null) => {
    if (!id) { setViewing(null); return }
    try { setViewing(await prismaApi.snapshot(reviewId, id)) } catch { toast.error("Couldn't open that snapshot.") }
  }

  const safeName = (reviewTitle || 'systematic-review').replace(/[^\w-]+/g, '-').replace(/-+/g, '-').slice(0, 60)

  // Every export: refused while counts do not reconcile; a provisional diagram needs an explicit "export anyway".
  const runExport = (key: string, task: () => Promise<void>) => {
    if (!live?.reconciled) return
    const go = async () => {
      setConfirmProvisional(null)
      setMoreOpen(false)
      setBusy(key)
      try {
        await task()
        void prismaApi.snapshots(reviewId).then(setStatus).catch(() => {})
      } catch (err) {
        if (prismaUnreconciled(err)) {
          toast.error('The counts changed and no longer reconcile. Check the counts before exporting.')
          void load()
        } else toast.error("Couldn't create that export. Please try again.")
      } finally {
        setBusy(null)
      }
    }
    if (!live.complete) setConfirmProvisional(() => go)
    else void go()
  }

  const exports: { key: string; label: string; run: () => Promise<void> }[] = live ? [
    { key: 'svg', label: 'Diagram (SVG)', run: async () => { downloadBlob(await prismaSvgBlob(live), `${safeName}-prisma.svg`); await prismaApi.recordSnapshot(reviewId) } },
    { key: 'png', label: 'Diagram (PNG, high resolution)', run: async () => { downloadBlob(await prismaPngBlob(live), `${safeName}-prisma.png`); await prismaApi.recordSnapshot(reviewId) } },
    { key: 'docx', label: 'Diagram as Word figure (.docx)', run: async () => downloadBlob(await prismaApi.figureDocx(reviewId, await prismaPngBase64(live)), `${safeName}-prisma-figure.docx`) },
    { key: 'csv', label: 'PRISMA numbers table (CSV)', run: async () => downloadBlob(await prismaApi.numbersCsv(reviewId), `${safeName}-prisma-numbers.csv`) },
    { key: 'log', label: 'Search log (CSV)', run: async () => downloadBlob(await prismaApi.searchLogCsv(reviewId), `${safeName}-search-log.csv`) },
  ] : []

  const exportDisabledReason = !live ? 'Loading' : viewing ? 'Return to the live counts to export' : !live.reconciled ? 'Fix the counts check before exporting' : null

  const included = live?.boxes.find(b => b.id === 'included')
  const footerSummary = viewing
    ? `Viewing the snapshot from ${new Date(viewing.createdAt).toLocaleDateString()}`
    : !live ? null
    : !live.reconciled ? 'Counts do not reconcile'
    : [
        live.complete ? 'All counts reconcile' : 'Provisional: screening not finished',
        included?.count !== null && included?.count !== undefined
          ? `${formatCount(included.studies ?? included.count)} ${(included.studies ?? included.count) === 1 ? 'study' : 'studies'} included`
          : null,
      ].filter(Boolean).join(' · ')

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-white">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-violet-700">PRISMA 2020</p>
          <h3 id="prisma-view-title" className="text-[17px] font-bold text-slate-900">Study selection flow</h3>
          <p className="text-[12px] text-slate-600">
            Generated from this review's search and screening records{flow?.countsSource === 'ledger' ? " (reviewers' recorded decisions)" : flow ? ' (AI screening verdicts with any manual overrides)' : ''}. Counts cannot be edited.
          </p>
        </div>
        {/* In the overlay the view needs its own close; as a workspace tab, "Back" lives in the footer like every step. */}
        {!backLabel && (
          <button type="button" onClick={onClose} aria-label="Close PRISMA view" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
            <X size={18} />
          </button>
        )}
      </header>

      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-2.5 sm:px-5">
        {flow && <PrismaCountsCheck key={viewing?.id ?? 'live'} flow={flow} onShowBox={showBox} />}
        <div ref={moreRef} className="relative">
          <button
            ref={moreBtnRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={moreOpen}
            disabled={!!exportDisabledReason || busy !== null}
            title={exportDisabledReason ?? undefined}
            onClick={() => setMoreOpen(o => !o)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[12px] font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download size={13} aria-hidden /> More formats <ChevronDown size={13} aria-hidden />
          </button>
          {moreOpen && (
            <ul role="menu" className="absolute left-0 z-30 mt-1 w-64 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
              {exports.map(x => (
                <li key={x.key}>
                  <button role="menuitem" type="button" onClick={() => runExport(x.key, x.run)}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12.5px] text-slate-800 hover:bg-slate-50">
                    {busy === x.key ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} className="text-slate-500" />} {x.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="ml-auto flex items-center gap-1" role="tablist" aria-label="PRISMA views">
          {TABS.map(t => (
            <button key={t.id} role="tab" type="button" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
              className={`rounded-md px-2.5 py-1 text-[12px] font-semibold ${tab === t.id ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {status && (status.latest || viewing) && (
        <div className="px-4 pt-3 sm:px-5">
          <PrismaSnapshotBanner status={status} viewingId={viewing?.id ?? null} onView={id => void viewSnapshot(id)} />
          {viewing && (
            <p className="mt-2 text-[12px] font-semibold text-slate-800">
              Viewing the snapshot from {new Date(viewing.createdAt).toLocaleString()} (read only).{' '}
              <button type="button" className="text-violet-700 hover:underline" onClick={() => setViewing(null)}>Back to live counts</button>
            </p>
          )}
        </div>
      )}

      <div ref={canvasRef} className="relative min-h-0 flex-1 overflow-auto px-4 py-4 sm:px-5">
        {loadError && !live ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5">
            <AlertCircle size={14} className="mt-0.5 shrink-0 text-red-600" />
            <p className="text-[12px] text-red-700">Couldn't load the PRISMA counts. <button className="font-semibold underline" onClick={() => void load()}>Try again</button></p>
          </div>
        ) : !flow || !layout ? (
          <div className="flex justify-center py-20"><Loader2 size={24} className="animate-spin text-slate-400" aria-label="Loading PRISMA counts" /></div>
        ) : tab === 'diagram' ? (
          <div>
            <div className="mb-2 flex items-center gap-1" aria-label="Zoom">
              <button type="button" aria-label="Zoom out" onClick={() => setScale(s => Math.max(0.4, +(s - 0.1).toFixed(2)))} className="rounded border border-slate-200 p-1 text-slate-700 hover:bg-slate-50"><Minus size={13} /></button>
              <span className="w-12 text-center text-[11.5px] tabular-nums text-slate-700" aria-live="polite">{Math.round(scale * 100)}%</span>
              <button type="button" aria-label="Zoom in" onClick={() => setScale(s => Math.min(2, +(s + 0.1).toFixed(2)))} className="rounded border border-slate-200 p-1 text-slate-700 hover:bg-slate-50"><Plus size={13} /></button>
              <button type="button" onClick={fit} className="ml-1 inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11.5px] font-semibold text-slate-700 hover:bg-slate-50"><Maximize2 size={12} /> Fit</button>
              <p className="ml-3 hidden text-[11.5px] text-slate-500 md:block">Select a box to see the records behind its number. Arrow keys move between boxes.</p>
            </div>
            <PrismaFlowSvg
              layout={layout}
              scale={scale}
              interaction={{ focusedId, flaggedIds, currentIds, onFocusBox: setFocusedId, onOpenBox: id => openBox(id) }}
            />
          </div>
        ) : tab === 'table' ? (
          <PrismaTableView flow={flow} flaggedIds={flaggedIds} onOpenBox={(b, line) => openBox(b.id, line ?? null)} />
        ) : tab === 'checklist' ? (
          <PrismaChecklistPanel reviewId={reviewId} />
        ) : (
          <PrismaSearchLogTable flow={flow} />
        )}
      </div>

      {confirmProvisional && (
        <div role="alertdialog" aria-labelledby="prisma-provisional" className="flex flex-wrap items-center gap-2 border-t border-amber-200 bg-amber-50 px-5 py-2">
          <p id="prisma-provisional" className="flex-1 text-[12px] text-amber-900">
            Screening is not finished, so these counts are provisional. The export will say so in its caption.
          </p>
          <button type="button" onClick={() => void confirmProvisional()} className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[12px] font-semibold text-amber-900">Export as provisional</button>
          <button type="button" onClick={() => setConfirmProvisional(null)} className="text-[12px] text-amber-900 hover:underline">Cancel</button>
        </div>
      )}

      {/* The workspace's sticky footer: Back, where the counts stand, and the one primary action. */}
      <StepFooter
        className="mt-0"
        onBack={backLabel ? onClose : undefined}
        backLabel={backLabel}
        summary={footerSummary}
        reason={exportDisabledReason === 'Loading' ? null : exportDisabledReason ? `${exportDisabledReason}.` : null}
        primaryLabel="Export bundle"
        primaryDisabled={!live || busy !== null}
        busy={busy === 'bundle'}
        onPrimary={() => runExport('bundle', async () => downloadBlob(await buildPrismaBundle(reviewId, reviewTitle, live!), `${safeName}-prisma-bundle.zip`))}
      />

      {drawer &&<PrismaRecordsDrawer reviewId={reviewId} box={drawer.box} line={drawer.line} onClose={() => setDrawer(null)} />}
    </div>
  )
}
