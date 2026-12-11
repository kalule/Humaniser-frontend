import type { Gap, PoolSource, ReviewRun, SynthesisPoint, Theme, ThemeSource } from './literatureReview'

// Pure rules of the Themes step (Step 4): what a theme's checks add up to, the wording around them, coverage of the sources, the stages of
// the run, and what the shared footer says and whether its button is enabled. Kept out of the components so they can be tested directly.

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/**
 * The server wrote "A quote from Kelly et al. (2019) are not word for word..." for a while: its name fixer turned the sentence's
 * singular verb into a plural one. New messages are right; this repairs the ones already stored.
 */
export function fixPointMessage(message: string | null | undefined): string {
  if (!message) return ''
  return message.replace(/((?:\(\d{4}\)|et al\.|n\.d\.\))) are not\b/g, '$1 is not').replace(/\b(A quote from .*?) are not word for word/, '$1 is not word for word')
}

export type ThemeCheckState = 'checked' | 'partial' | 'review'
export interface ThemeCheck { state: ThemeCheckState; total: number; verified: number; excluded: number; label: string }

/** "Checked" when every point passed, "Checked · 2 points excluded" when some did not, "Needs review" when the theme did not pass. */
export function themeCheck(theme: Pick<Theme, 'verificationState' | 'points'>): ThemeCheck {
  const total = theme.points.length
  const verified = theme.points.filter(p => p.verified).length
  const excluded = total - verified
  if (theme.verificationState !== 'Verified' || (total > 0 && verified === 0)) return { state: 'review', total, verified, excluded, label: 'Needs review' }
  if (excluded > 0) return { state: 'partial', total, verified, excluded, label: `Checked · ${plural(excluded, 'point')} excluded` }
  return { state: 'checked', total, verified, excluded, label: 'Checked' }
}

/** Older servers send no flag: a theme that passed its checks is in the outline. */
export const isIncluded = (t: Pick<Theme, 'includeInOutline' | 'verificationState'>) => t.includeInOutline ?? t.verificationState === 'Verified'
export const passed = (t: Pick<Theme, 'verificationState' | 'points'>) => themeCheck(t).state !== 'review'

/** "6 themes · 5 checked · 2 points excluded" (the last part only when there are any). */
export function countLine(themes: Theme[]): string {
  const checks = themes.map(themeCheck)
  const excluded = checks.reduce((n, c) => n + c.excluded, 0)
  const parts = [plural(themes.length, 'theme'), `${checks.filter(c => c.state !== 'review').length} checked`]
  if (excluded > 0) parts.push(`${plural(excluded, 'point')} excluded`)
  return parts.join(' · ')
}

// ── Names ───────────────────────────────────────────────────────────────────────────────────────────────

/** The chip text "Surname (Year)". The server's name parser supplies it; an older server's byline falls back to its first author. */
export function chipLabel(s: Pick<ThemeSource, 'label' | 'authors' | 'year'>): string {
  if (s.label) return s.label
  const first = (s.authors || '').split(/[;,]/)[0]?.trim() || 'Unknown'
  return s.year ? `${first} (${s.year})` : first
}

/** Only a stance that is not plain support is worth a word on a chip. */
export const showStance = (stance: string) => stance.toLowerCase() !== 'supports'

// ── Points and quotes ───────────────────────────────────────────────────────────────────────────────────

/** "findings" → "Findings", "study_design" → "Study design": where in the extracted record a quote sits. */
export function quoteLocation(field: string): string {
  const s = field.replace(/[_-]+/g, ' ').trim()
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Extracted passage'
}

export const POINT_KIND_LABELS: Record<string, string> = {
  Agreement: 'Agreement', Contradiction: 'Contradiction', MethodDifference: 'Methods differ', TheoryDifference: 'Theories differ',
  Limitation: 'Limitation', UnderexploredContext: 'Under-studied context', Trend: 'Change over time',
  Finding: 'Finding (one source)',
}

/** Points of one kind written back to back, so the card can show the kind's label once. */
export function groupAdjacent(points: SynthesisPoint[]): { kind: string; points: SynthesisPoint[] }[] {
  const groups: { kind: string; points: SynthesisPoint[] }[] = []
  for (const p of points) {
    const last = groups[groups.length - 1]
    if (last && last.kind === p.kind) last.points.push(p)
    else groups.push({ kind: p.kind, points: [p] })
  }
  return groups
}

// ── Coverage ────────────────────────────────────────────────────────────────────────────────────────────

export interface Coverage {
  /** Sources with checked evidence: quoted by a point that passed its checks, in a theme that passed its checks (what drafting can use). */
  used: number
  total: number
  /** The rest, each with why it is not used: not placed by the theme synthesis (its stated reason), no point passed, or in no theme. */
  unused: PoolSource[]
  reasons: Record<string, string>
}

/** The gap type the server stores an unplaced source under (one per source, with the reason as its justification). */
export const UNPLACED_GAP_TYPE = 'Unplaced'

/**
 * Sources of the review that drafting can use and the ones it cannot, with the reason for each (review 398a5e8f, D1): the old count took
 * "in a theme" as used, so a source whose every point failed its checks showed as used and was never cited.
 */
export function coverage(themes: Pick<Theme, 'sources' | 'points' | 'verificationState'>[], pool: PoolSource[], gaps: Pick<Gap, 'gapType' | 'sourceIds' | 'justification'>[] = []): Coverage {
  const withEvidence = new Set<string>()
  const inThemes = new Set<string>()
  const failed = new Map<string, string>()
  for (const t of themes) {
    for (const s of t.sources) inThemes.add(s.literatureId)
    for (const p of t.points ?? []) {
      const ids = [...p.sourceIds, ...p.evidence.map(e => e.source)]
      for (const id of ids) {
        inThemes.add(id)
        if (p.verified && t.verificationState === 'Verified') withEvidence.add(id)
        else if (!failed.has(id)) failed.set(id, p.verified ? (t.verificationState === 'Verified' ? '' : 'its theme did not pass its checks') : (p.failureReason ?? ''))
      }
    }
  }
  const unplaced = new Map<string, string>()
  for (const g of gaps) if (g.gapType === UNPLACED_GAP_TYPE) for (const id of g.sourceIds) unplaced.set(id, g.justification ?? '')
  const unused = pool.filter(p => !withEvidence.has(p.id))
  const reasons: Record<string, string> = {}
  for (const s of unused) {
    const why = unplaced.get(s.id)
    reasons[s.id] = why !== undefined
      ? `Not placed in a theme${why ? `: ${why}` : ''}`
      : failed.has(s.id) ? `No point from it passed the checks${failed.get(s.id) ? `: ${failed.get(s.id)}` : ''}`
      : inThemes.has(s.id) ? 'In a theme, but no checked point quotes it'
      : 'In no theme. A source that has not been extracted cannot be used until it is.'
  }
  return { used: pool.length - unused.length, total: pool.length, unused, reasons }
}

// ── The run ─────────────────────────────────────────────────────────────────────────────────────────────

export type RunStageKey = 'queued' | 'reading' | 'grouping' | 'verifying' | 'saving'
export interface RunStage { key: RunStageKey; index: number; label: string; detail: string | null }
export const RUN_STAGES: { key: RunStageKey; short: string }[] = [
  { key: 'reading', short: 'Reading sources' }, { key: 'grouping', short: 'Grouping into themes' }, { key: 'verifying', short: 'Verifying quotes' },
]

/** What the student sees while themes are found: a named stage and a count only where the number means something. */
export function runStage(run: Pick<ReviewRun, 'stage' | 'done' | 'total'>): RunStage {
  const stage = (run.stage ?? '').toLowerCase()
  if (stage.startsWith('verifying')) {
    return { key: 'verifying', index: 2, label: 'Verifying quotes', detail: run.total > 0 ? `${run.done} of ${plural(run.total, 'point')} passed so far` : null }
  }
  if (stage.startsWith('saving')) return { key: 'saving', index: 2, label: 'Saving themes', detail: null }
  if (stage.startsWith('grouping') || stage.startsWith('finding')) return { key: 'grouping', index: 1, label: 'Grouping into themes', detail: null }
  if (stage.startsWith('reading') || stage.startsWith('gathering')) {
    return { key: 'reading', index: 0, label: run.total > 0 ? `Reading ${plural(run.total, 'extracted source')}` : 'Reading extracted sources', detail: null }
  }
  return { key: 'queued', index: 0, label: 'Starting', detail: null }
}

export function elapsedText(startedAt: string, now: number): string {
  const s = Math.max(0, Math.round((now - new Date(startedAt).getTime()) / 1000))
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
}

// ── The shared footer on this step ──────────────────────────────────────────────────────────────────────

export interface ThemesFooter { summary: string; primaryLabel: string; disabledReason: string | null; included: number }

export function themesFooter(themes: Theme[] | null, opts: { running: boolean; outlineBuilt: boolean; busy: boolean }): ThemesFooter {
  const list = themes ?? []
  const included = list.filter(t => isIncluded(t) && passed(t))
  const excludedPoints = included.reduce((n, t) => n + themeCheck(t).excluded, 0)
  const summary = list.length === 0 ? 'No themes yet'
    : `${plural(included.length, 'theme')} in outline${excludedPoints > 0 ? ` · ${plural(excludedPoints, 'point')} excluded` : ''}`
  let disabledReason: string | null = null
  if (opts.running) disabledReason = 'Themes are still being found.'
  else if (list.length === 0) disabledReason = 'Find themes first.'
  else if (included.length === 0) disabledReason = list.some(passed) ? 'Turn on “Include in outline” for a theme that passed its checks.' : 'No theme has passed its checks yet.'
  else if (opts.busy) disabledReason = 'Saving your changes…'
  return {
    summary, included: included.length, disabledReason,
    primaryLabel: opts.outlineBuilt ? 'Continue to drafting' : 'Build the outline',
  }
}

// ── Reordering ──────────────────────────────────────────────────────────────────────────────────────────

export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items
  const next = items.slice()
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

// ── Pending changes (shown at once, committed after the undo window) ────────────────────────────────────

export interface Overlay { deleted: string[]; merges: { baseId: string; otherId: string }[] }
export const EMPTY_OVERLAY: Overlay = { deleted: [], merges: [] }

/**
 * Delete and Merge are not sent to the server until the undo window closes, so Undo is just "forget the change". This is what the list
 * looks like while a change is pending: a deleted theme is gone, and a merged pair is one theme (the first one's title and position).
 */
export function applyOverlay(themes: Theme[], overlay: Overlay): Theme[] {
  const gone = new Set(overlay.deleted)
  const absorbed = new Set(overlay.merges.map(m => m.otherId))
  return themes.filter(t => !gone.has(t.id) && !absorbed.has(t.id)).map(t => {
    const others = overlay.merges.filter(m => m.baseId === t.id).map(m => themes.find(x => x.id === m.otherId)).filter((x): x is Theme => !!x)
    if (others.length === 0) return t
    const group = [t, ...others]
    const sources = [...new Map(group.flatMap(g => g.sources).map(s => [s.literatureId, s])).values()]
    const points = group.flatMap(g => g.points)
    const verified = sources.length >= 2 && (points.length === 0 || points.some(p => p.verified))
    return { ...t, sources, points, verificationState: verified ? 'Verified' : 'Failed', includeInOutline: group.some(isIncluded) }
  })
}
