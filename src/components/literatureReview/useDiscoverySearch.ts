import { useCallback, useEffect, useRef, useState } from 'react'
import { literatureReviewApi } from '../../api/literatureReview'
import { researchApi } from '../../api/research'
import { errorMessage, type Coverage, type Review } from '../../lib/literatureReview'
import { candidatesToScreen, progressLine, runSummary, searchPhase, searchProgress, type SearchPhase } from '../../lib/literatureReviewSearch'
import type { DiscoveryConfig, DiscoveryDatabase, DiscoveryStatus, LiteratureSearchQuery } from '../../types/research'

/**
 * The Sources step's database search: its status, the databases the student picked, and every action on it. Held by the step (not the
 * Search tab) so the sticky footer, the side panel and the stepper read the same state while another tab is open.
 * The search itself is a server job, so it keeps running if the student leaves; coming back reads its state again.
 */
export function useDiscoverySearch(review: Review, onStatus: (s: DiscoveryStatus) => void) {
  const projectId = review.researchProjectId
  const [status, setStatus] = useState<DiscoveryStatus | null>(null)
  const [coverage, setCoverage] = useState<Coverage | null>(null)
  const [config, setConfig] = useState<DiscoveryConfig | null>(null)
  const [queries, setQueries] = useState<LiteratureSearchQuery[]>([])
  const [selected, setSelected] = useState<string[]>([])
  // The candidate cap the search uses: the level default from the server, or what the student set under Advanced (F4).
  const [cap, setCap] = useState<number | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  // Bumped on every failed poll. A failed poll leaves `status` unchanged, so without this the polling effect never re-ran and one
  // transient error (for example the API restarting) froze a running search's progress for good.
  const [failedPolls, setFailedPolls] = useState(0)
  const onStatusRef = useRef(onStatus)
  onStatusRef.current = onStatus

  const refresh = useCallback(async () => {
    try {
      const [s, c] = await Promise.all([researchApi.getDiscoveryStatus(projectId), literatureReviewApi.coverage(review.id)])
      setStatus(s)
      onStatusRef.current(s)
      setCoverage(c)
      setError(null)
      setFailedPolls(0)
      return s
    } catch (e) {
      setError(errorMessage(e, 'The search status could not be loaded. Retrying.'))
      setFailedPolls(n => n + 1)
      return null
    } finally {
      setLoaded(true)
    }
  }, [projectId, review.id])

  const loadQueries = useCallback(() => {
    researchApi.listDiscoveryQueries(projectId).then(q => setQueries(q.filter(x => x.enabled))).catch(() => setQueries([]))
  }, [projectId])

  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => {
    researchApi.getDiscoveryConfig(projectId).then(c => {
      setConfig(c)
      setCap(c.candidateCap)
      // Everything the server recommends or the student picked before is on; at least one stays selected.
      const on = c.databases.filter(d => d.enabled && d.available).map(d => d.id)
      setSelected(on.length > 0 ? on : c.databases.filter(d => d.available && d.recommended).map(d => d.id))
    }).catch(() => setConfig(null))
  }, [projectId])

  const phase: SearchPhase = searchPhase(status)
  const running = phase === 'running'
  const finishedAt = status?.completedAt ?? ''
  useEffect(() => { if (phase !== 'idle') loadQueries() }, [phase, finishedAt, loadQueries])
  useEffect(() => {
    if (!running) return
    // Back off after failures (3s, 6s, 12s, up to 30s) so a down API is not hammered.
    const delay = Math.min(30000, 3000 * 2 ** Math.min(failedPolls, 4))
    const t = window.setTimeout(() => void refresh(), delay)
    return () => window.clearTimeout(t)
  }, [running, status, failedPolls, refresh])

  // Screen-reader updates: only when what a student cares about changes (databases finished, failures, the end), never per poll.
  const providers = coverage?.providers ?? []
  const progress = searchProgress(providers, status)
  const progressKey = `${phase}|${progress.finished}|${progress.failed}`
  const lastKey = useRef('')
  useEffect(() => {
    if (!loaded || progressKey === lastKey.current) return
    const first = lastKey.current === ''
    lastKey.current = progressKey
    if (phase === 'running') setAnnouncement(`Searching. ${progressLine(progress)}.`)
    else if (phase === 'finished' && !first && status) {
      const { found, duplicates, toScreen } = runSummary(status)
      setAnnouncement(status.status === 'Error' && toScreen === 0
        ? 'The search stopped with an error.'
        : `Search ${status.stopReason === 'Stopped by user' ? 'stopped' : 'finished'}. ${found} records found, ${duplicates} duplicates removed, ${toScreen} to screen.${progress.failed > 0 ? ` ${progress.failed} ${progress.failed === 1 ? 'database' : 'databases'} did not respond.` : ''}`)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progressKey, loaded])

  const toggle = (id: string) => setSelected(cur => {
    if (!cur.includes(id)) return [...cur, id]
    return cur.length > 1 ? cur.filter(x => x !== id) : cur // at least one database must stay selected
  })

  const start = async () => {
    setError(null)
    try {
      let existing = await researchApi.listDiscoveryQueries(projectId)
      if (existing.length === 0) {
        setBusy('Planning the search from your question')
        await researchApi.generateTopicScope(projectId)
        // The backend builds queries from the enabled research dimensions, so they must exist first.
        await researchApi.generateDiscoveryDimensions(projectId)
        existing = await researchApi.generateDiscoveryQueries(projectId)
      }
      // Only the databases the student left selected are searched. Saved after planning so the plan's dimensions are not overwritten.
      // Always saved (F1, review 398a5e8f): saving only when the ticks differed from the server's defaults left nothing stored, and the
      // search then fell back to databases the student had unticked.
      const cfg = await researchApi.getDiscoveryConfig(projectId)
      setBusy('Saving your database choice')
      await researchApi.updateDiscoveryConfig(projectId, {
        strategy: cfg.strategy, candidateCap: cap ?? cfg.candidateCap, selectedDatabases: selected, topicScope: cfg.topicScope, dimensions: cfg.dimensions,
      })
      setBusy('Starting the search')
      await researchApi.startDiscovery(projectId)
      setAnnouncement('Search started.')
      await refresh()
    } catch (e) { setError(errorMessage(e, 'The search could not be started. Try again.')) } finally { setBusy(null) }
  }

  /** Re-runs only the databases that failed and merges what they find; everything already found stays. */
  const retryFailed = async () => {
    setError(null)
    setBusy('Retrying the databases that did not respond')
    try {
      await researchApi.retryFailedSources(projectId)
      setAnnouncement('Retrying the databases that did not respond.')
      await refresh()
    } catch (e) { setError(errorMessage(e, 'The databases could not be retried.')) } finally { setBusy(null) }
  }

  /**
   * Stopping keeps every paper already found (the job finishes with "Stopped by user"). The stop is requested here and takes effect
   * after the query in progress, so this waits for the run to end before it hands back, which is when screening has the papers.
   */
  const stop = async (): Promise<boolean> => {
    setError(null)
    setBusy('Stopping the search')
    try {
      await researchApi.stopDiscovery(projectId)
      for (let i = 0; i < 40; i++) {
        const s = await refresh()
        if (s && s.status !== 'Running') return true
        await new Promise(r => window.setTimeout(r, 1500))
      }
      setError('The search is still finishing its last query. Try Continue in a moment.')
      return false
    } catch (e) { setError(errorMessage(e, 'The search could not be stopped.')); return false } finally { setBusy(null) }
  }

  const databases: DiscoveryDatabase[] = (config?.databases ?? []).filter(d => d.available)
  return {
    status, coverage, providers, queries, config, databases, selected, toggle, cap, setCap, busy, error, loaded, announcement,
    phase, running, progress, toScreen: candidatesToScreen(status),
    start, retryFailed, stop, refresh,
  }
}

export type DiscoverySearch = ReturnType<typeof useDiscoverySearch>
