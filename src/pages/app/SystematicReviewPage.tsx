import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Trash2, X, Loader2, ClipboardList, ArrowRight, Plus, CheckCircle2, FileText, Pencil, Copy, 
} from 'lucide-react'
import { cn, formatShortDate } from '../../lib/utils'
import { useSystematicReviewStore } from '../../store/systematicReviewStore'
import { DocumentList, type DocumentListEntry } from '../../components/app/DocumentList'
import type { SystematicReview } from '../../types/systematicReview'
import { screeningLedgerApi } from '../../api/screeningLedger'
import { researchApi } from '../../api/research'
import { projectResearchQuestions } from '../../api/projectContext'
import type { SharedReview } from '../../types/screeningLedger'
import {
  STATUS_FILTERS, composePicoQuestion, listStatus, matchesStatusFilter, parseSort, parseStatusFilter, relativeTime,
  type PicoFields, type ReviewListStatus,
} from '../../lib/systematicReviewList'

// ── Constants ─────────────────────────────────────────────────────────────────

const PAGE_SIZE = 25

const STATUS_STYLES: Record<ReviewListStatus, { label: string; className: string }> = {
  NeedsSearch: { label: 'Needs search', className: 'bg-[var(--color-purple-tint)] text-[var(--color-purple-text)]' },
  Searching:   { label: 'Searching',    className: 'bg-amber-tint text-amber-text' },
  Screening:   { label: 'Screening',    className: 'bg-amber-tint text-amber-text' },
  Extracting:  { label: 'Extracting',   className: 'bg-amber-tint text-amber-text' },
  Drafting:    { label: 'Drafting',     className: 'bg-amber-tint text-amber-text' },
  InProgress:  { label: 'In progress',  className: 'bg-amber-tint text-amber-text' },
  Complete:    { label: 'Complete',     className: 'bg-green-tint text-green-text' },
}

// Data-driven so these can be swapped for domain-relevant examples later.
const EXAMPLE_QUESTIONS = [
  'In adults with asthma, do biologic therapies improve symptom control compared with standard care?',
  'Among undergraduate students, how effective are spaced-repetition interventions for long-term retention?',
  'In patients with type 2 diabetes, does continuous glucose monitoring improve glycemic outcomes?',
]

const MIN_QUESTION_LENGTH = 15
// Below this length the question likely lacks a population/intervention/outcome — nudge, don't block.
const HINT_THRESHOLD_LENGTH = 30

// ── Delete confirmation modal ──────────────────────────────────────────────────

function DeleteModal({
  review,
  onClose,
  onConfirm,
}: {
  review:    SystematicReview
  onClose:   () => void
  onConfirm: () => Promise<void>
}) {
  const [loading, setLoading] = useState(false)

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16, ease: 'easeOut' }}
    >
      <div className="absolute inset-0 bg-black/50" onClick={() => !loading && onClose()} />
      <motion.div
        initial={{ opacity: 0, y: 10, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 6, scale: 0.98 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="relative bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm p-6 will-change-transform"
      >
        <button onClick={onClose} disabled={loading} className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 transition-colors disabled:opacity-40">
          <X size={16} />
        </button>

        <div className="flex items-center justify-center w-12 h-12 rounded-full bg-red-50 mb-4">
          <Trash2 size={20} className="text-red-500" />
        </div>

        <h3 className="text-[17px] font-bold text-slate-900 mb-1">Delete this review?</h3>
        <p className="text-[13px] text-slate-500 mb-1">You are about to delete:</p>
        <p className="text-[13px] font-semibold text-slate-800 truncate mb-5">
          "{review.title || review.researchQuestion || 'Untitled systematic review'}"
        </p>
        <p className="text-[12px] text-slate-400 mb-6">
          The review, its screening decisions and every paper in it will be removed. This cannot be undone.
        </p>

        <div className="flex gap-2 justify-end">
          <button
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 text-[13px] text-slate-500 hover:text-slate-800 border border-slate-200 rounded-xl transition-colors disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            onClick={async () => { setLoading(true); await onConfirm() }}
            disabled={loading}
            className="flex items-center gap-2 px-5 py-2 rounded-xl bg-red-500 hover:bg-red-600 text-white text-[13px] font-semibold transition-colors disabled:opacity-60"
          >
            {loading ? <Loader2 size={14} className="animate-spin" /> : null}
            Delete
          </button>
        </div>
      </motion.div>
    </motion.div>
  )
}

// ── Rename modal ───────────────────────────────────────────────────────────────

function RenameModal({ review, onClose, onSave }: {
  review: SystematicReview
  onClose: () => void
  onSave: (title: string | null) => Promise<void>
}) {
  const [value, setValue] = useState(review.title ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = async () => {
    setSaving(true); setError(null)
    try { await onSave(value.trim() || null) } catch { setError('Could not rename the review. Please try again.'); setSaving(false) }
  }
  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      onKeyDown={e => { if (e.key === 'Escape' && !saving) onClose() }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      transition={{ duration: 0.16, ease: 'easeOut' }}
    >
      <div className="absolute inset-0 bg-black/50" onClick={() => !saving && onClose()} />
      <motion.div role="dialog" aria-modal="true" aria-labelledby="sr-rename-title"
        initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 6, scale: 0.98 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="relative bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-6 will-change-transform">
        <h3 id="sr-rename-title" className="text-[17px] font-bold text-slate-900 mb-1">Rename review</h3>
        <p className="text-[12px] text-slate-500 mb-4">The name is only a label. Your research question stays as written; leave this blank to show the question again.</p>
        <label htmlFor="sr-rename-input" className="block text-[11px] font-semibold text-slate-600 mb-1.5">Name</label>
        <input id="sr-rename-input" autoFocus value={value} maxLength={300} disabled={saving} onChange={e => setValue(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void save() } }}
          placeholder={review.researchQuestion ?? 'Untitled systematic review'}
          className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] text-slate-800 outline-none focus:border-[var(--color-purple)] focus:ring-2 focus:ring-[var(--color-purple-tint)] placeholder-slate-400" />
        {error && <p className="text-[12px] text-red-600 mt-2">{error}</p>}
        <div className="flex gap-2 justify-end mt-5">
          <button onClick={onClose} disabled={saving} className="px-4 py-2 text-[13px] text-slate-600 hover:text-slate-900 border border-slate-200 rounded-xl disabled:opacity-40">Cancel</button>
          <button onClick={() => void save()} disabled={saving}
            className="flex items-center gap-2 px-5 py-2 rounded-xl bg-purple-accent hover:bg-purple-deep text-white text-[13px] font-semibold disabled:opacity-60">
            {saving ? <Loader2 size={14} className="animate-spin" /> : null} Save
          </button>
        </div>
      </motion.div>
    </motion.div>
  )
}

// ── New review modal ────────────────────────────────────────────────────────

function NewReviewModal({
  existingQuestions,
  onClose,
  onCreated,
}: {
  existingQuestions: string[]
  onClose:           () => void
  onCreated:         (review: SystematicReview) => void
}) {
  const store = useSystematicReviewStore()
  const [question, setQuestion] = useState('')
  const [submitting, setSubmitting] = useState(false)
  // Starting from a research project (research-platform W1.4): optional, and an empty question is filled from the
  // project's first research question, which the student can edit.
  const [projects, setProjects] = useState<{ id: string; title: string }[]>([])
  const [projectId, setProjectId] = useState('')
  const [linkOpen, setLinkOpen] = useState(false)
  useEffect(() => {
    let cancelled = false
    researchApi.list()
      .then(list => { if (!cancelled) setProjects(list.map(p => ({ id: p.id, title: p.title || 'Untitled project' }))) })
      .catch(() => { if (!cancelled) setProjects([]) })
    return () => { cancelled = true }
  }, [])
  const chooseProject = (id: string) => {
    setProjectId(id)
    if (!id || question.trim()) return
    projectResearchQuestions(id).then(rqs => {
      const first = [...rqs].sort((a, b) => a.number - b.number)[0]?.questionText.trim()
      if (first) setQuestion(prev => (prev.trim() ? prev : first))
    }).catch(() => { /* optional prefill */ })
  }
  const [error, setError] = useState<string | null>(null)
  const [picoOpen, setPicoOpen] = useState(false)
  const [pico, setPico] = useState<PicoFields>({ population: '', intervention: '', comparison: '', outcome: '' })
  const updatePico = (k: keyof PicoFields, v: string) => {
    const next = { ...pico, [k]: v }
    setPico(next)
    const composed = composePicoQuestion(next)
    if (composed) setQuestion(composed)
  }

  const trimmed = question.trim()
  const isValid = trimmed.length >= MIN_QUESTION_LENGTH
  const looksWellFormed = trimmed.length >= HINT_THRESHOLD_LENGTH && trimmed.endsWith('?')
  const canSubmit = isValid && !submitting

  // Never offer an example that would create a duplicate of an existing review.
  const visibleExamples = useMemo(() => {
    const existing = new Set(existingQuestions.map(q => q.trim().toLowerCase()))
    return EXAMPLE_QUESTIONS.filter(q => !existing.has(q.trim().toLowerCase()))
  }, [existingQuestions])

  const handleSubmit = async () => {
    if (!canSubmit) return
    setSubmitting(true)
    setError(null)
    try {
      const review = await store.createReview({ researchQuestion: trimmed, creationPath: 'PrismaFirst', researchProjectId: projectId || null })
      onCreated(review)
    } catch {
      setError('Could not create the review. Please try again.')
      setSubmitting(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && !submitting) { onClose(); return }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); void handleSubmit() }
  }

  return (
    // The wrapper is the motion element AnimatePresence tracks, so the exit fade actually plays. The backdrop is a
    // plain dim (no backdrop-blur: blurring the whole page on every frame of the fade is what made it stutter).
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      onKeyDown={handleKeyDown}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16, ease: 'easeOut' }}
    >
      <div className="absolute inset-0 bg-black/50" onClick={() => !submitting && onClose()} />
      <motion.div
        role="dialog"
        aria-modal="true"
        initial={{ opacity: 0, y: 10, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 6, scale: 0.98 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="relative bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg p-6 will-change-transform"
      >
        <button onClick={onClose} disabled={submitting} className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 transition-colors disabled:opacity-40">
          <X size={16} />
        </button>

        <div className="flex items-start gap-3 mb-5">
          <div className="w-10 h-10 shrink-0 rounded-full bg-[var(--color-purple-tint)] text-[var(--color-purple-text)] flex items-center justify-center">
            <ClipboardList size={18} />
          </div>
          <div>
            <h3 className="text-[17px] font-bold text-slate-900">New systematic review</h3>
            <p className="text-[13px] text-slate-500 mt-1">
              Enter one research question. We'll set up the workspace, then you search databases for papers.
            </p>
          </div>
        </div>

        <label htmlFor="sr-research-question" className="block text-[11px] font-semibold text-slate-500 uppercase tracking-widest mb-1.5">
          Research question
        </label>
        <textarea
          id="sr-research-question"
          autoFocus
          rows={4}
          value={question}
          disabled={submitting}
          onChange={e => setQuestion(e.target.value)}
          placeholder="e.g. In adults with asthma, do biologic therapies improve symptom control compared with standard care?"
          data-gramm="false"
          data-gramm_editor="false"
          data-enable-grammarly="false"
          className="w-full resize-none border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] text-slate-800 outline-none focus:border-[var(--color-purple)] focus:ring-2 focus:ring-[var(--color-purple-tint)] transition placeholder-slate-400 disabled:opacity-60 disabled:bg-slate-50"
        />
        <p className={cn(
          'text-[11px] mt-1.5 flex items-center gap-1',
          looksWellFormed ? 'text-[var(--color-purple-text)]' : 'text-slate-500',
        )}>
          {looksWellFormed && <CheckCircle2 size={12} />}
          {looksWellFormed
            ? 'Looks like a well-formed question.'
            : "Tip: include who, what you're testing, and the outcome."}
        </p>
        <button type="button" onClick={() => setPicoOpen(v => !v)} aria-expanded={picoOpen}
          className="mt-2 text-[12px] font-medium text-[var(--color-purple-text)] hover:underline">
          {picoOpen ? 'Hide question builder' : 'Build it from PICO fields'}
        </button>
        <AnimatePresence initial={false}>
        {picoOpen && (
          <motion.div
            key="pico"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="overflow-hidden"
          >
          <div className="pt-2 px-0.5 pb-0.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {([
              ['population', 'Population', 'e.g. adults with asthma'],
              ['intervention', 'Intervention or exposure', 'e.g. biologic therapy'],
              ['comparison', 'Comparison (optional)', 'e.g. standard care'],
              ['outcome', 'Outcome', 'e.g. symptom control'],
            ] as [keyof PicoFields, string, string][]).map(([k, label, ph]) => (
              <label key={k} className="block text-[11px] font-semibold text-slate-600">
                {label}
                <input value={pico[k]} disabled={submitting} onChange={e => updatePico(k, e.target.value)} placeholder={ph}
                  className="mt-1 w-full border border-slate-200 rounded-lg px-3 py-2 text-[13px] font-normal text-slate-800 outline-none focus:border-[var(--color-purple)] placeholder-slate-400" />
              </label>
            ))}
          </div>
          </motion.div>
        )}
        </AnimatePresence>
        {projects.length > 0 && !linkOpen && !projectId && (
          <motion.button type="button" onClick={() => setLinkOpen(true)}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}
            className="mt-3 block text-[12px] font-medium text-[var(--color-purple-text)] hover:underline">
            Link to a research project
          </motion.button>
        )}
        {projects.length > 0 && (linkOpen || !!projectId) && (
          <div className="mt-4">
            <label htmlFor="sr-project" className="block text-[11px] font-semibold text-slate-500 uppercase tracking-widest mb-1.5">
              Research project <span className="normal-case font-normal tracking-normal">(optional)</span>
            </label>
            <select id="sr-project" value={projectId} disabled={submitting} onChange={e => chooseProject(e.target.value)}
              className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-[14px] text-slate-800 outline-none focus:border-[var(--color-purple)] bg-white disabled:opacity-60">
              <option value="">No project</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
            <p className="text-[11px] mt-1 text-slate-500">Linking lets you send the studies you include to that project's sources.</p>
          </div>
        )}

        {visibleExamples.length > 0 && (
          <div className="mt-3 mb-5">
            <p className="text-[11px] font-medium text-slate-400 mb-1.5">Or try an example</p>
            <div className="flex flex-wrap gap-2">
              {visibleExamples.map(example => (
                <button
                  key={example}
                  type="button"
                  disabled={submitting}
                  onClick={() => setQuestion(example)}
                  className="text-[11px] text-left text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-full px-3 py-1.5 transition-colors disabled:opacity-50"
                >
                  {example}
                </button>
              ))}
            </div>
          </div>
        )}
        {visibleExamples.length === 0 && <div className="mb-5" />}

        {error && (
          <p className="text-[12px] text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-4">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between">
          <span className="text-[11px] text-slate-500">
            {typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ + Enter' : 'Ctrl + Enter'} to create
          </span>
          <div className="flex gap-2">
            <button
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-[13px] text-slate-500 hover:text-slate-800 transition-colors disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              onClick={handleSubmit}
              disabled={!canSubmit}
              className={cn(
                'flex items-center gap-2 px-5 py-2 rounded-xl text-[13px] font-semibold transition-colors',
                canSubmit
                  ? 'bg-purple-accent hover:bg-purple-deep text-white'
                  : 'bg-slate-200 text-slate-600 cursor-not-allowed',
              )}
            >
              {submitting ? <Loader2 size={14} className="animate-spin" /> : null}
              {submitting ? 'Creating…' : 'Create review'}
              {!submitting && <ArrowRight size={14} />}
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  )
}

// ── Main page ──────────────────────────────────────────────────────────────────

export default function SystematicReviewPage() {
  const navigate = useNavigate()
  const store = useSystematicReviewStore()

  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [searchParams, setSearchParams] = useSearchParams()
  const sortBy = parseSort(searchParams.get('sort'))
  const statusFilter = parseStatusFilter(searchParams.get('status'))
  const setParam = (key: string, value: string, fallback: string) =>
    setSearchParams(prev => { const n = new URLSearchParams(prev); if (value === fallback) n.delete(key); else n.set(key, value); return n }, { replace: true })
  const [newReviewOpen, setNewReviewOpen] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<SystematicReview | null>(null)
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [announcement, setAnnouncement] = useState('')
  const [pendingRename, setPendingRename] = useState<SystematicReview | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300)
    return () => clearTimeout(timer)
  }, [search])

  // Reset paging whenever the search changes, so a shorter result set can't
  // leave visibleCount pointing past the end of it.
  useEffect(() => {
    setVisibleCount(PAGE_SIZE)
  }, [debouncedSearch, statusFilter, sortBy])

  useEffect(() => {
    store.loadReviews(debouncedSearch || undefined)
      .catch(() => {})
      .finally(() => setLoaded(true))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch])

  // Reviews other people own that this user was added to as a screener.
  const [shared, setShared] = useState<SharedReview[]>([])
  useEffect(() => {
    screeningLedgerApi.listShared().then(setShared).catch(() => setShared([]))
  }, [])

  const reviews = store.reviews
  const hasAnyReviews = loaded && reviews.length > 0
  const showListArea = hasAnyReviews || debouncedSearch !== '' || statusFilter !== 'all'

  const sorted = useMemo(() => {
    const copy = reviews.filter(r => matchesStatusFilter(r, statusFilter))
    if (sortBy === 'title') copy.sort((a, b) => (a.researchQuestion || '').localeCompare(b.researchQuestion || ''))
    else if (sortBy === 'created') copy.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    else copy.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    return copy
  }, [reviews, sortBy, statusFilter])

  const visibleReviews = sorted.slice(0, visibleCount)
  const hasMore = sorted.length > visibleReviews.length

  const documentEntries: DocumentListEntry[] = visibleReviews.map(review => {
    const st = listStatus(review)
    const style = STATUS_STYLES[st]
    // An empty review's next step is the search, not the review's last-open step.
    const target = st === 'NeedsSearch' ? `/app/systematic-review/${review.id}?step=search-strings` : `/app/systematic-review/${review.id}`
    const openReview = () => navigate(target)
    const question = review.researchQuestion || 'Untitled systematic review'
    const title = review.title || question
    return {
      id: review.id,
      icon: <ClipboardList size={16} />,
      iconClassName: 'bg-[var(--color-purple-tint)] border-transparent text-[var(--color-purple-text)]',
      title,
      titleTooltip: review.title ? question : undefined,
      metaLine: `${review.paperCount} ${review.paperCount === 1 ? 'record' : 'records'}${review.includedCount != null ? ` · ${review.includedCount} included` : ''} · Updated ${relativeTime(review.updatedAt)} (${formatShortDate(review.updatedAt)})`,
      badges: review.importedCount ? [{ label: `${review.importedCount} imported`, className: 'bg-slate-50 text-slate-600 border-slate-200' }] : undefined,
      statusBadge: { label: style.label, className: style.className },
      primaryAction: { label: 'Continue', onClick: openReview },
      onOpen: openReview,
      inlineActions: [],
      overflowActions: [
        { key: 'open', icon: <FileText size={14} />, label: 'Open', destructive: false, onClick: () => openReview() },
        { key: 'rename', icon: <Pencil size={14} />, label: 'Rename', destructive: false, onClick: () => setPendingRename(review) },
        { key: 'duplicate', icon: <Copy size={14} />, label: 'Duplicate', destructive: false, onClick: () => { void handleDuplicate(review) } },
        { key: 'delete', icon: <Trash2 size={14} />, label: 'Delete', onClick: () => setPendingDelete(review) },
      ],
    }
  })

  const handleDuplicate = async (review: SystematicReview) => {
    try {
      const copy = await store.duplicateReview(review.id)
      setAnnouncement(`Duplicated review as ${copy.title || 'a new review'}`)
    } catch {
      setAnnouncement('Could not duplicate the review. Please try again.')
    }
  }

  const handleRename = async (title: string | null) => {
    if (!pendingRename) return
    await store.renameReview(pendingRename.id, title)
    setPendingRename(null)
    setAnnouncement(title ? `Renamed review to ${title}` : 'Review name cleared')
  }

  const handleReviewCreated = (review: SystematicReview) => {
    setNewReviewOpen(false)
    navigate(`/app/systematic-review/${review.id}`)
  }

  const handleDelete = async () => {
    if (!pendingDelete) return
    const name = pendingDelete.title || pendingDelete.researchQuestion || 'Untitled systematic review'
    await store.deleteReview(pendingDelete.id)
    setPendingDelete(null)
    setAnnouncement(`Deleted review: ${name}`)
  }

  return (
    <div className="flex flex-col h-full overflow-y-auto bg-white">
      <div className="w-full px-6 py-8">

        {/* ── Page header ───────────────────────────────────────────────────── */}
        {/* AppNavbar already renders the page's <h1> ("Systematic Review") —
            this body only adds the review count as a subtitle, not a second,
            disagreeing heading (it used to say "Systematic Reviews"). */}
        <div className="flex items-start justify-between gap-4 mb-6">
          <p className="text-[13px] text-slate-500 mt-1">
            {loaded ? `${reviews.length} review${reviews.length === 1 ? '' : 's'}` : 'Loading…'}
          </p>

          {/* The only filled-purple CTA on this page. */}
          <button
            onClick={() => setNewReviewOpen(true)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-accent hover:bg-purple-deep text-white text-[13px] font-semibold transition-colors shadow-sm shrink-0"
          >
            <Plus size={14} /> New review
          </button>
        </div>
        <p role="status" aria-live="polite" className="sr-only">{announcement}</p>

        {shared.length > 0 && (
          <div className="mb-8">
            <h2 className="text-[13px] font-bold text-slate-800 mb-2">Shared with me for screening</h2>
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
              {shared.map(r => (
                <button key={r.reviewId} onClick={() => navigate(`/app/systematic-review/${r.reviewId}/screen`)}
                  className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-slate-50/60">
                  <span className="flex-1 text-[13px] font-semibold text-slate-800 truncate">{r.researchQuestion || 'Untitled review'}</span>
                  <span className="text-[11px] text-slate-500">{r.ownerEmail} · {r.role === 'Adjudicator' ? 'screen and adjudicate' : 'screen'}</span>
                  <ArrowRight size={14} className="text-slate-400" />
                </button>
              ))}
            </div>
          </div>
        )}


        {/* ── Empty state (no reviews at all yet) ──────────────────────────── */}
        {loaded && !hasAnyReviews && debouncedSearch === '' && (
          <div className="border border-slate-200 rounded-xl py-12 px-6 flex flex-col items-center gap-4 text-center">
            <div className="w-12 h-12 rounded-xl bg-[var(--color-purple-tint)] flex items-center justify-center">
              <ClipboardList size={22} className="text-[var(--color-purple-text)]" />
            </div>
            <div>
              <p className="text-[14px] text-slate-700 font-semibold mb-1">No systematic reviews yet</p>
              <p className="text-[12px] text-slate-500 max-w-sm">
                A systematic review answers one focused question by searching databases, screening every result against set criteria and reporting the process transparently. Use <span className="font-medium">New review</span> to start from your question.
              </p>
            </div>
          </div>
        )}

        {showListArea && (
          <>
            <div className="mt-2">
              <DocumentList
                entries={documentEntries}
                totalCount={reviews.length}
                search={search}
                onSearchChange={setSearch}
                searchPlaceholder="Search reviews..."
                headerRight={
                  <div className="flex items-center gap-2">
                    <select
                      value={statusFilter}
                      onChange={e => setParam('status', e.target.value, 'all')}
                      aria-label="Filter by status"
                      className="text-[12px] text-slate-700 border border-slate-200 rounded-lg px-2 py-2 outline-none focus:border-purple-accent focus:ring-2 focus:ring-purple-tint transition"
                    >
                      {STATUS_FILTERS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
                    </select>
                    <select
                      value={sortBy}
                      onChange={e => setParam('sort', e.target.value, 'updated')}
                      aria-label="Sort reviews"
                      className="text-[12px] text-slate-700 border border-slate-200 rounded-lg px-2 py-2 outline-none focus:border-purple-accent focus:ring-2 focus:ring-purple-tint transition"
                    >
                      <option value="updated">Recently updated</option>
                      <option value="created">Created</option>
                      <option value="title">Title</option>
                    </select>
                  </div>
                }
                emptyIcon={<ClipboardList size={22} className="text-slate-400" />}
                emptyTitle="No reviews found"
                emptySubtitle={debouncedSearch ? `No reviews match "${debouncedSearch}".` : 'No reviews match this filter.'}
              />
            </div>

            {hasMore && (
              <div className="flex items-center justify-center pt-4">
                <button
                  onClick={() => setVisibleCount(c => c + PAGE_SIZE)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-[12px] font-medium text-slate-600 hover:text-slate-900 hover:border-slate-300 transition-colors"
                >
                  Load more ({sorted.length - visibleReviews.length} remaining)
                </button>
              </div>
            )}
          </>
        )}

      </div>

      <AnimatePresence>
        {newReviewOpen && (
          <NewReviewModal
            existingQuestions={reviews.map(r => r.researchQuestion).filter((q): q is string => !!q)}
            onClose={() => setNewReviewOpen(false)}
            onCreated={handleReviewCreated}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {pendingRename && <RenameModal review={pendingRename} onClose={() => setPendingRename(null)} onSave={handleRename} />}
      </AnimatePresence>

      <AnimatePresence>
        {pendingDelete && (
          <DeleteModal
            review={pendingDelete}
            onClose={() => setPendingDelete(null)}
            onConfirm={handleDelete}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
