import { useCallback, useEffect, useRef, useState } from 'react'
import { useResearchStore } from '../store/researchStore'
import type { GenerationStatus, ResearchProject } from '../types/research'
import { isThesisDocument } from './sectionWorkflow'
import { sectionWordLimit } from '../data/proposalLengthBudget'

// The automatic whole-proposal run (ProposalGenerationJob), seen from inside the document. The job is
// server-side; this only polls its status so the Document view can show it live, the way an
// "agent writes in your document" editor does: sections fill in place while the run moves on.

const ACTIVE_POLL_MS = 2500
// A failed status check is retried with a growing wait, never given up on: an API restart used to leave
// the panel on its last answer ("Drafting") for good, after three failures.
const MAX_RETRY_MS = 30_000

export const isRunActive = (s: GenerationStatus | null | undefined) =>
  s?.status === 'Starting' || s?.status === 'Generating'

/**
 * Every section is written, but the final check of the Word file left faults. Nothing is paused, so there is nothing to
 * resume: the student corrects the points listed in the review panel.
 */
export const isWrittenWithFaults = (s: { status?: string; reason?: string | null } | null | undefined) =>
  s?.status === 'NeedsReview' && !!s.reason?.startsWith('Needs attention:')

/**
 * The run finished and left points for the student (Research:DesignFirst: a quality point never pauses a run). Nothing is
 * restarted for them, so opening the project does not start a new paid run.
 */
export const hasPointsToReview = (s: { status?: string; reason?: string | null } | null | undefined) =>
  s?.status === 'Completed' && !!s.reason?.startsWith('Points to review:')

/**
 * After the student approves a section: the run stopped only for review, and the server lists nothing
 * still waiting on the student, so the run should carry on. An older server without the list never resumes.
 */
export const shouldResumeAfterApproval = (s: GenerationStatus | null | undefined) =>
  s?.status === 'NeedsReview' && Array.isArray(s.sectionsWaiting) && s.sectionsWaiting.length === 0 && !isWrittenWithFaults(s)

/** Fallback per-section length for a thesis that set none (same default as Guided). */
const DEFAULT_SECTION_WORDS = 500

/** A proposal's section length is its share of the fixed 10,000-word cap; a thesis keeps its stored per-section length. */
export function wordsForSection(project: Pick<ResearchProject, 'documentType' | 'sectionContent'>, code: string): number {
  return isThesisDocument(project.documentType)
    ? Number(project.sectionContent?.['targetSectionWordCount']) || DEFAULT_SECTION_WORDS
    : sectionWordLimit(code)
}

/**
 * The same rule as useProposalRun's resumeIfReviewCleared, for a view without the hook (Guided): read the
 * run's status after an approval and carry the run on when nothing else waits for review. True when resumed.
 */
export async function resumeRunIfReviewCleared(projectId: string, targetWords: number): Promise<boolean> {
  const store = useResearchStore.getState()
  const status = await store.getGenerationStatus(projectId).catch(() => null)
  if (!shouldResumeAfterApproval(status)) return false
  await store.generateAutonomous(projectId, targetWords)
  return true
}

/** A run worth showing: anything except "never started". */
export const isRunVisible = (s: GenerationStatus | null | undefined) =>
  !!s && s.status !== 'NotStarted'

export interface ProposalRun {
  status:   GenerationStatus | null
  /** The last status check failed: `status` may be out of date. Checks keep retrying. */
  unreachable: boolean
  resuming: boolean
  stopping: boolean
  refresh:  () => void
  resume:   (targetWords: number) => Promise<void>
  stop:     () => Promise<void>
  /** After an approval: read the run's status now and resume it when nothing else waits for review. */
  resumeIfReviewCleared: (targetWords: number) => Promise<boolean>
}

/**
 * Polls the run while it is active and reloads the sections on every tick, so a section the run
 * starts appears as "writing" (and streams in) even between sections, when no section is Generating.
 */
export function useProposalRun(projectId: string, initial?: GenerationStatus | null): ProposalRun {
  const [status, setStatus] = useState<GenerationStatus | null>(initial ?? null)
  const [unreachable, setUnreachable] = useState(false)
  const [resuming, setResuming] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [revision, setRevision] = useState(0)
  const busy = useRef(false)

  useEffect(() => {
    let cancelled = false
    let timer: number | null = null
    let failures = 0
    const store = useResearchStore.getState()
    const poll = async () => {
      timer = null
      try {
        const next = await store.getGenerationStatus(projectId)
        if (cancelled) return
        failures = 0
        setUnreachable(false)
        setStatus(next)
        if (isRunActive(next)) {
          store.loadSections(projectId).catch(() => {})
          timer = window.setTimeout(poll, ACTIVE_POLL_MS)
        } else {
          // One last section read so the final state (approved, needs review) lands in place.
          store.loadSections(projectId).catch(() => {})
        }
      } catch {
        if (cancelled) return
        failures++
        setUnreachable(true)
        timer = window.setTimeout(poll, Math.min(MAX_RETRY_MS, ACTIVE_POLL_MS * 2 ** failures))
      }
    }
    // Coming back to the tab checks at once, so a run that moved on while the tab slept shows its real state.
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || cancelled) return
      if (timer) window.clearTimeout(timer)
      void poll()
    }
    void poll()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      if (timer) window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [projectId, revision])

  const refresh = useCallback(() => setRevision(v => v + 1), [])

  const resume = useCallback(async (targetWords: number) => {
    if (busy.current) return
    busy.current = true
    setResuming(true)
    try {
      const store = useResearchStore.getState()
      try {
        const next = await store.generateAutonomous(projectId, targetWords)
        setStatus(next)
      } catch (err) {
        // A client timeout does not mean the server refused: it may still have started the run. Report the
        // failure only when the run is not actually going.
        const current = await store.getGenerationStatus(projectId).catch(() => null)
        if (!current || !isRunActive(current)) throw err
        setStatus(current)
      }
      setRevision(v => v + 1)
    } finally {
      busy.current = false
      setResuming(false)
    }
  }, [projectId])

  const stop = useCallback(async () => {
    setStopping(true)
    try {
      const next = await useResearchStore.getState().cancelGeneration(projectId)
      setStatus(next)
      setRevision(v => v + 1)
    } finally {
      setStopping(false)
    }
  }, [projectId])

  const resumeIfReviewCleared = useCallback(async (targetWords: number) => {
    const next = await useResearchStore.getState().getGenerationStatus(projectId).catch(() => null)
    if (!next) return false
    setStatus(next)
    setUnreachable(false)
    if (!shouldResumeAfterApproval(next)) return false
    await resume(targetWords)
    return true
  }, [projectId, resume])

  return { status, unreachable, resuming, stopping, refresh, resume, stop, resumeIfReviewCleared }
}
