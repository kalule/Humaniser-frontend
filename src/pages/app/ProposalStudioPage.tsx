import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, FileText, Plus, Trash2 } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { btn } from '../../components/literatureReview/styles'
import { DocumentList, type DocumentListEntry } from '../../components/app/DocumentList'
import { ProposalSetupDialog, type ProposalSetup } from '../../components/research-design/ProposalSetupDialog'
import { useTopicPrefill } from '../../hooks/useTopicPrefill'
import { useDesignFirst } from '../../hooks/useDesignFirst'
import { AutonomousProposalModal, GenerationBanner, useAutonomousProposalFlow } from '../../components/app/AutonomousProposalTools'
import type { AcademicLevel, CitationStyle } from '../../types/research'
import { researchApi } from '../../api/research'
import { proposalJourneyApi } from '../../api/proposalJourney'
import { useAuthStore } from '../../store/authStore'
import { useResearchStore } from '../../store/researchStore'
import { useStudioStore } from '../../store/studioStore'
import { useLibraryStore } from '../../store/libraryStore'
import { matchesProposalFilter, proposalNextLabel, proposalStageLabel, type ProposalFilter } from '../../lib/proposalJourney'
import { formatShortDate } from '../../lib/utils'
import { apiErrorMessage } from '../../lib/deepResearch'
import { DOCUMENT_KIND_META } from '../../config/documentKinds'
import { FORMAT_LABELS } from '../../types/citation'
import '../../components/research-design/researchDesign.css'

const filters: { value: ProposalFilter; label: string }[] = [{ value: 'all', label: 'All' }, { value: 'inProgress', label: 'In progress' }, { value: 'attention', label: 'Needs attention' }, { value: 'reviewed', label: 'Completed versions' }]
const levels: Record<string, string> = { UNDERGRADUATE: 'Undergraduate', MASTERS: 'Masters', PHD: 'PhD', HONOURS: 'Honours' }
export default function ProposalStudioPage() {
  const navigate = useNavigate(), userId = useAuthStore(s => s.user?.id ?? '')
  const research = useResearchStore(), studio = useStudioStore(), library = useLibraryStore()
  // The automated writing flow: its own details form, then a live progress panel while sections are written.
  const auto = useAutonomousProposalFlow()
  const [quick, setQuick] = useState<{ topic: string; level: AcademicLevel; citationStyle: CitationStyle } | null>(null)
  const designFirst = useDesignFirst()
  // A topic handed over from the homepage opens the New proposal dialog with it filled in; nothing starts until the student does.
  const handoffTopic = useTopicPrefill()
  const [prefill, setPrefill] = useState(handoffTopic)
  const [filter, setFilter] = useState<ProposalFilter>('all'), [search, setSearch] = useState(''), [limit, setLimit] = useState(25)
  const [deleteBusy, setDeleteBusy] = useState(false), [deleteError, setDeleteError] = useState(''), [sort, setSort] = useState('updated'), [creating, setCreating] = useState(handoffTopic !== null), [deleting, setDeleting] = useState<{ id: string; title: string; remove: () => Promise<void>; canStop: boolean } | null>(null), [stopBusy, setStopBusy] = useState(false)
  const projects = useQuery({ queryKey: ['proposal-projects', userId], queryFn: async () => { await research.loadProjects(); return useResearchStore.getState().projects }, enabled: !!userId, retry: false, refetchOnWindowFocus: true, refetchInterval: q => q.state.data?.some(p => ['Starting', 'Generating'].includes(p.generation?.status ?? '')) ? 10000 : false })
  const journeys = useQuery({ queryKey: ['proposal-journeys', userId], queryFn: ({ signal }) => proposalJourneyApi.list(signal), enabled: !!userId, retry: false, refetchOnWindowFocus: true, refetchInterval: q => q.state.data?.some(v => ['Designing', 'CheckingEvidence', 'Writing'].includes(v.stage)) ? 10000 : false })
  useEffect(() => { void studio.loadDocuments().catch(() => {}) }, [userId])
  useEffect(() => { setLimit(25) }, [filter, search])
  const allEntries = useMemo(() => {
    const proposals = (projects.data ?? []).map(p => {
      const summary = journeys.data?.find(v => v.projectId === p.id)
      return {
        id: p.id, title: p.title || p.selectedTopic?.title || p.fieldInterest || 'Untitled proposal',
        kind: p.documentMode === 'DISSERTATION' ? 'DISSERTATION' as const : 'PROPOSAL' as const,
        createdAt: p.createdAt, updatedAt: p.updatedAt, summary,
        meta: `${levels[p.academicLevel] ?? 'Research'} | Updated ${formatShortDate(p.updatedAt)} | ${FORMAT_LABELS[p.citationStyle]} citations`,
        // New proposals go straight to the writing workspace. Only proposals already started with the
        // retired design-first flow still need the workflow page to finish their accepted design.
        open: () => navigate(summary?.designRequired && p.documentMode !== 'DISSERTATION' ? `/app/research-agent/${p.id}/proposal-workflow` : `/app/research-agent/${p.id}`),
        viewDocument: () => navigate(`/app/research-agent/${p.id}/document`),
        remove: () => research.deleteProject(p.id),
        canStop: true,
      }
    })
    const documents = studio.documents.filter(doc => !proposals.some(p => p.id === doc.id)).map(doc => ({
      id: doc.id, title: doc.title || 'Untitled document', kind: doc.wizardMode, createdAt: doc.createdAt, updatedAt: doc.updatedAt, summary: undefined,
      meta: `Updated ${formatShortDate(doc.updatedAt)}`,
      open: async () => {
        let editorId = doc.linkedEditorId
        if (!editorId) { const d = await library.createDocument({ title: doc.title, type: 'doc' }); editorId = d.id; await studio.updateDocument(doc.id, { linkedEditorId: editorId }) }
        navigate(`/app/editor/${editorId}`)
      }, viewDocument: undefined as (() => void) | undefined, remove: () => studio.deleteDocument(doc.id), canStop: false,
    }))
    return [...proposals, ...documents]
  }, [projects.data, journeys.data, studio.documents])
  const entries = allEntries.filter(e => matchesProposalFilter(e.summary, filter) && e.title.toLowerCase().includes(search.toLowerCase())).sort((a, b) => sort === 'title' ? a.title.localeCompare(b.title) : Date.parse(sort === 'created' ? b.createdAt : b.updatedAt) - Date.parse(sort === 'created' ? a.createdAt : a.updatedAt))
  const rows: DocumentListEntry[] = entries.slice(0, limit).map(entry => {
    const kind = DOCUMENT_KIND_META[entry.kind], summary = entry.summary
    return { id: entry.id, title: entry.title, icon: <kind.icon size={16} />, iconClassName: `${kind.bg} ${kind.color}`, metaLine: entry.meta,
      statusBadge: summary ? { label: proposalStageLabel(summary.stage), className: ['NeedsInput', 'NeedsAttention'].includes(summary.stage) ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-700' } : undefined,
      onOpen: () => { void entry.open() },
      inlineActions: [{ key: 'continue', icon: <ArrowRight size={14} />, label: proposalNextLabel(summary?.nextAction), showLabel: true, onClick: () => { void entry.open() } }],
      overflowActions: [{ key: 'open', icon: <FileText size={14} />, label: 'Open', destructive: false, onClick: () => { void entry.open() } }, ...(entry.viewDocument ? [{ key: 'view-document', icon: <FileText size={14} />, label: 'View document', destructive: false, onClick: () => { entry.viewDocument?.() } }] : []), { key: 'delete', icon: <Trash2 size={14} />, label: 'Delete', destructive: true, onClick: () => { setDeleteError(''); setDeleting(entry) } }],
    }
  })
  // A proposal is never deleted while its writing runs or is paused (the server refuses too). Read from the live list,
  // which refreshes every 10 seconds while a run is active, so the dialog changes once a stopped run ends.
  const deletingStatus = deleting?.canStop ? projects.data?.find(p => p.id === deleting.id)?.generation?.status : undefined
  const deletingBlock = deletingStatus === 'NeedsReview' ? 'paused' : deletingStatus === 'Starting' || deletingStatus === 'Generating' ? 'running' : null
  const stopWriting = async () => {
    if (!deleting || stopBusy) return
    setStopBusy(true); setDeleteError('')
    try { await researchApi.cancelGeneration(deleting.id); await projects.refetch(); void journeys.refetch() }
    catch (e) { setDeleteError(apiErrorMessage(e, 'We could not stop the writing. Please try again.')) }
    finally { setStopBusy(false) }
  }
  const confirmDelete = async () => {
    if (!deleting || deleteBusy) return
    setDeleteBusy(true)
    try { await deleting.remove(); setDeleting(null); await projects.refetch(); await journeys.refetch() }
    catch (e) { setDeleteError(apiErrorMessage(e, 'We could not delete this proposal. Please try again.')); void projects.refetch() }
    finally { setDeleteBusy(false) }
  }
  const create = async (setup: ProposalSetup) => {
    const project = await researchApi.create({ generatorMode: 'GENERATOR', documentMode: 'PROPOSAL', designFirst: false, topic: setup.topic, academicLevel: setup.academicLevel, citationStyle: setup.citationStyle })
    setCreating(false); void projects.refetch(); void journeys.refetch()
    navigate(`/app/research-agent/${project.id}`)
  }
  return <div className="research-design h-full overflow-y-auto bg-white min-w-0 w-full px-4 sm:px-6 py-6 sm:py-8">
    <div className="flex flex-wrap items-center justify-between gap-4 mb-7"><p className="text-sm text-text-secondary">Write your proposal yourself with AI help, or let us draft it automatically.</p><button type="button" onClick={() => setCreating(true)} className={`${btn.primary} !min-h-0`}><Plus size={16} aria-hidden /> New proposal</button></div>
    {auto.gen && <div className="mb-6"><GenerationBanner gen={auto.gen} onCancel={auto.onCancelGeneration} onClose={auto.onCloseGeneration} onOpenDocument={auto.onOpenGeneratedDocument} onResume={() => void auto.onResumeGeneration()} resuming={auto.resuming} /></div>}
    {(projects.error || journeys.error) && <div role="alert" className="text-sm mb-5"><p>We could not check the latest proposal status. Your saved proposals remain available.</p><Button variant="ghost" onClick={() => { void projects.refetch(); void journeys.refetch() }}>Refresh proposals</Button></div>}
    {projects.isPending && <p role="status" className="mb-4 text-sm">Loading your proposals...</p>}
    <DocumentList entries={rows} totalCount={allEntries.length} search={search} onSearchChange={setSearch} searchPlaceholder="Search proposals..."
      filterBar={<div className="flex flex-wrap gap-1" aria-label="Filter proposals">{filters.map(f => <Button key={f.value} size="sm" variant={filter === f.value ? 'secondary' : 'ghost'} aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>{f.label} {allEntries.filter(e => matchesProposalFilter(e.summary, f.value)).length}</Button>)}</div>}
      headerRight={<select aria-label="Sort proposals" className="rounded-lg border border-border bg-card p-2 text-sm" value={sort} onChange={e => setSort(e.target.value)}><option value="updated">Last modified</option><option value="title">Title</option><option value="created">Created</option></select>}
      emptyIcon={<FileText size={22} />} emptyTitle="No proposals here yet" emptySubtitle="Start a proposal or change the filter to find your saved work." />
    {entries.length > limit && <div className="flex justify-center mt-5"><Button variant="secondary" onClick={() => setLimit(v => v + 25)}>Load more ({entries.length - limit} remaining)</Button></div>}
    {creating && <ProposalSetupDialog initialTopic={prefill ?? ''} onClose={() => { setCreating(false); setPrefill(null) }} onCreate={create} onAutomate={s => { setCreating(false); setPrefill(null); setQuick({ topic: s.topic, level: s.academicLevel, citationStyle: s.citationStyle }) }} />}
    {quick && <AutonomousProposalModal initialTitle={quick.topic} initialLevel={quick.level} initialCitationStyle={designFirst ? quick.citationStyle : undefined} onClose={() => setQuick(null)}
      onCreate={async config => { await auto.handleCreate(config); setQuick(null); void projects.refetch(); void journeys.refetch() }} />}
    {deleting && <Modal panelClassName="research-design" isOpen title={deletingBlock ? 'Stop writing before deleting' : 'Delete proposal?'} onClose={() => { if (!deleteBusy && !stopBusy) setDeleting(null) }}>
      {deletingBlock
        ? <p className="text-sm text-slate-800 break-words">"{deleting.title}" {deletingBlock === 'paused' ? 'has paused writing that can still be resumed' : 'is being written right now'}. Stop the writing first, then you can delete it.{deletingBlock === 'running' && ' Stopping takes effect after the section in progress.'}</p>
        : <p className="text-sm text-slate-800 break-words">"{deleting.title}" and its saved workspace will be deleted. This cannot be undone.</p>}
      {deleteError && <p role="alert" className="text-sm mt-4 rounded-lg bg-red-tint px-3 py-2 text-red-text">{deleteError}</p>}
      <div className="mt-5 flex justify-end gap-3">
        <button type="button" className={btn.secondary} disabled={deleteBusy || stopBusy} onClick={() => setDeleting(null)}>{deletingBlock ? 'Close' : 'Cancel'}</button>
        {deletingBlock
          ? <button type="button" className={btn.primary} disabled={stopBusy} onClick={() => void stopWriting()}>{stopBusy ? 'Stopping...' : 'Stop writing'}</button>
          : <button type="button" className={btn.danger} disabled={deleteBusy} onClick={() => void confirmDelete()}>{deleteBusy ? 'Deleting...' : 'Delete'}</button>}
      </div>
    </Modal>}
  </div>
}
