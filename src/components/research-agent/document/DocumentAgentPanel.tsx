import { memo, useEffect, useState, type ReactNode } from 'react'
import { AlertTriangle, ArrowDown, Check, ChevronDown, ChevronRight, Circle, Download, Pause, Play, X } from 'lucide-react'
import type { ApprovalMode, GenerationStatus, ProjectSection } from '../../../types/research'
import { researchApi } from '../../../api/research'
import { useLiveDraft } from '../../../lib/liveDraftStore'
import { isRunActive } from '../../../lib/proposalRun'
import { MINIMAL_INTERACTION } from '../../../config/features'
import type { DocumentCounts } from '../../../lib/documentOutline'
import type { ActivityEntry } from './DocumentModeView'
import { AgentActivity } from '../../proposal-agent/AgentActivityList'
import { UserSourcesCoverage } from './UserSourcesCoverage'

/** The automatic whole-proposal run, when this project has one. */
export interface RunInfo {
  status:   GenerationStatus
  /** Section label for the run's current section ("1.2 Background"), if known. */
  currentLabel: string | null
  resuming: boolean
  stopping: boolean
  /** The last status check failed: `status` may be out of date, so it is not shown as live. */
  unreachable?: boolean
  onResume: () => void
  onStop:   () => void
}

/**
 * The one thing the student should do now, shown first in the panel with its only primary button.
 * Chosen in DocumentModeView, in this order: run the final review once every section is drafted; review the next drafted section; draft the
 * rest (or resume); export when everything is approved; otherwise nothing (the agent is working).
 */
export type NextStep =
  | { kind: 'final_review' }
  /** `undrafted`: sections still to write while nothing is drafting or paused; drafting them need not wait for the review. */
  | { kind: 'review'; section: ProjectSection; more: number; undrafted?: number }
  | { kind: 'draft'; remaining: number }
  /**
   * `before`: the next section to draft ("4.1 Research Questions"), when known. `instructable`: the whole-proposal run is what
   * is paused, so an instruction for that next section can be given before resuming.
   */
  | { kind: 'resume'; before?: string | null; instructable?: boolean }
  | { kind: 'export' }
  | { kind: 'waiting' }

interface Props {
  run?:         RunInfo | null
  projectId:    string
  writing:      ProjectSection[]
  /** Flagged sections in reading order (empty when flag counts are hidden). */
  flagGroups:   FlagGroup[]
  onNextFlag:   () => void
  nextStep:     NextStep
  /** Sections still waiting in the agent's queue. */
  queued:       string[]
  /** Words a section is drafted to (a proposal section: its share of the fixed length). */
  wordsFor:     (code: string) => number
  activity:     ActivityEntry[]
  onJump:       (code: string) => void
  /** Sections drafted or edited since the last consistency check. */
  staleAlignment: string[]
  isValidating: boolean
  onCheckAlignment: () => void
  /** The opt-in "draft ahead, review later" setting, shown only while chapter order is enforced. */
  draftAhead:   boolean
  showDraftAhead: boolean
  onToggleDraftAhead: () => void
  /** The document's own section counts: the same numbers the outline shows. */
  counts:       DocumentCounts
  onPause:      () => void
  pausing:      boolean
  /** Something was paused (a queue or the whole-proposal run) and can be resumed. */
  paused:       boolean
  /** Resume; `instruction` (optional) is for the next section the run drafts. */
  onResume:     (instruction?: string) => void
  /** Pause was asked of the whole-proposal run, which first finishes this section ("3.3 Conceptual Framework"). */
  pausingAfter?: string | null
  onDraftAll:   () => void
  onExport:     () => void
  isExporting:  boolean
  /** The whole-document review, rendered inside the Next step card when nextStep is 'final_review'. */
  review:       ReactNode
  /** Why the framework figure cannot be drawn yet, and the section it follows. A working note: shown here, not in the document. */
  figureNote?:  { text: string; code: string } | null
}

export interface FlagGroup { code: string; label: string; count: number }

/** Rows shown before "Show all". */
const FLAG_ROWS = 5

const secondary = 'dm-action shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold disabled:opacity-60'
const secondaryStyle = { border: '1px solid var(--border-strong)', color: 'var(--text-primary)' }
const primary = 'dm-action self-start inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-[13px] font-semibold text-white disabled:opacity-60'
const primaryStyle = { background: 'var(--color-purple)' }

/** Things to check, by section, in reading order. Calm styling: a to-do list, not an alarm. */
function FlagsCard({ groups, onJump, onNextFlag }: { groups: FlagGroup[]; onJump: (key: string) => void; onNextFlag: () => void }) {
  const [expanded, setExpanded] = useState(false)
  const total = groups.reduce((n, g) => n + g.count, 0)
  const shown = expanded ? groups : groups.slice(0, FLAG_ROWS)
  return (
    <section aria-label="Things to check" className="rounded-[10px] p-3.5" style={{ border: '0.5px solid var(--border-strong)' }}>
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: 'var(--color-amber)' }} />
            {total} thing{total === 1 ? '' : 's'} to check
          </div>
          <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>in {groups.length} section{groups.length === 1 ? '' : 's'}</div>
        </div>
        <button type="button" onClick={onNextFlag} className={secondary} style={secondaryStyle}>
          Next <ArrowDown size={12} aria-hidden="true" />
        </button>
      </div>
      <ul className="list-none m-0 p-0 flex flex-col">
        {shown.map(g => (
          <li key={g.code}>
            <button type="button" onClick={() => onJump(g.code)}
              aria-label={`${g.label}: ${g.count} to check`}
              className="dm-action w-full flex items-center gap-2 rounded-md px-1.5 py-1 text-left text-[12px] hover:bg-slate-50">
              <span className="flex-1 min-w-0 truncate" style={{ color: 'var(--text-secondary)' }}>{g.label}</span>
              <span className="shrink-0 text-[11px] font-semibold rounded-full px-1.5" style={{ background: 'var(--color-amber-tint)', color: 'var(--color-amber-text)' }}>{g.count}</span>
            </button>
          </li>
        ))}
      </ul>
      {groups.length > FLAG_ROWS && (
        <button type="button" onClick={() => setExpanded(e => !e)} aria-expanded={expanded}
          className="dm-action mt-1 px-1.5 text-[12px] font-semibold hover:underline" style={{ color: 'var(--color-purple-text)' }}>
          {expanded ? 'Show fewer' : `Show all ${groups.length} sections`}
        </button>
      )}
    </section>
  )
}

const label = (s: ProjectSection) => `${s.displayCode || s.code} ${s.title}`

function Mark({ state }: { state: ActivityEntry['state'] }) {
  if (state === 'done') return <Check size={13} className="mt-0.5 shrink-0" aria-label="Done" style={{ color: 'var(--color-green)' }} />
  if (state === 'error') return <X size={13} className="mt-0.5 shrink-0" aria-label="Problem" style={{ color: 'var(--color-red)' }} />
  return <Circle size={9} className="dm-pulse mt-1 shrink-0" aria-label="In progress" fill="var(--color-purple)" style={{ color: 'var(--color-purple)' }} />
}

/** The Next step card frame: accent border and a "Next step" eyebrow. */
function NextStepFrame({ children }: { children: ReactNode }) {
  return (
    <section aria-label="Next step" className="rounded-[10px] p-3.5 flex flex-col gap-2" style={{ border: '1.5px solid var(--color-purple)' }}>
      <div className="text-[11px] font-semibold tracking-[0.08em]" style={{ color: 'var(--color-purple-text)' }}>NEXT STEP</div>
      {children}
    </section>
  )
}

/** Longest instruction kept (the server cuts at 800 characters too). */
const INSTRUCTION_MAX = 800

/** The paused card's optional instruction for the next section, then Resume. */
function ResumeControls({ step, onResume, resuming }: {
  step: Extract<NextStep, { kind: 'resume' }>; onResume: (instruction?: string) => void; resuming: boolean
}) {
  const [instruction, setInstruction] = useState('')
  const target = step.before ?? 'the next section'
  return (
    <>
      {step.instructable && (
        <label className="flex flex-col gap-1 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
          <span>Instruction for {target} <span style={{ color: 'var(--text-muted)' }}>(optional)</span></span>
          <textarea value={instruction} maxLength={INSTRUCTION_MAX} rows={3}
            onChange={e => setInstruction(e.target.value)}
            placeholder="e.g. Compare transformational and transactional leadership"
            className="rounded-md px-2 py-1.5 text-[12px] leading-[1.45] resize-y"
            style={{ border: '1px solid var(--border-strong)', color: 'var(--text-primary)' }} />
          <span style={{ color: 'var(--text-muted)' }}>Used for that section only. Citation and evidence rules still apply</span>
        </label>
      )}
      <button type="button" onClick={() => onResume(instruction.trim() || undefined)} disabled={resuming} className={primary} style={primaryStyle} aria-label="Resume drafting">
        <Play size={11} aria-hidden="true" /> {resuming ? 'Resuming…' : 'Resume'}
      </button>
    </>
  )
}

/** "Draft all remaining" drafts section by section. Unlike a whole-proposal run, it never approves, whatever the run's approval mode (PS-18). */
const DRAFT_ALL_POLICY = 'The agent drafts them in order. Each stops at Ready for review; nothing is approved for you'

function NextStepCard({ step, review, onJump, onDraftAll, onResume, onExport, isExporting, resuming, unreachable }: {
  step: NextStep; review: ReactNode; onJump: (code: string) => void; onDraftAll: () => void; onResume: (instruction?: string) => void
  onExport: () => void; isExporting: boolean; resuming: boolean; unreachable?: boolean
}) {
  switch (step.kind) {
    case 'final_review':
      return <NextStepFrame>{review}</NextStepFrame>
    case 'review':
      return (
        <NextStepFrame>
          <div className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>Review {label(step.section)}</div>
          <p className="m-0 text-[12px] leading-[1.45]" style={{ color: 'var(--text-secondary)' }}>
            Read it, then approve or rewrite it{step.more > 0 ? `. ${step.more} more after this one` : ''}
          </p>
          <button type="button" onClick={() => onJump(step.section.code)} className={primary} style={primaryStyle}>
            Go to {step.section.displayCode || step.section.code}
          </button>
          {!!step.undrafted && (
            <button type="button" onClick={onDraftAll} title={DRAFT_ALL_POLICY}
              className="self-start border-0 bg-transparent p-0 text-[12px] underline cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
              {step.undrafted === 1 ? 'Draft the remaining section' : `Draft the ${step.undrafted} remaining sections`}
            </button>
          )}
        </NextStepFrame>
      )
    case 'draft':
      return (
        <NextStepFrame>
          <div className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            {step.remaining} section{step.remaining === 1 ? '' : 's'} still to draft
          </div>
          <p className="m-0 text-[12px] leading-[1.45]" style={{ color: 'var(--text-secondary)' }}>
            {DRAFT_ALL_POLICY}
          </p>
          <button type="button" onClick={onDraftAll} className={primary} style={primaryStyle}>Draft all remaining</button>
        </NextStepFrame>
      )
    case 'resume':
      return (
        <NextStepFrame>
          <div className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            {step.before ? `Paused before ${step.before}` : 'Drafting is paused'}
          </div>
          <p className="m-0 text-[12px] leading-[1.45]" style={{ color: 'var(--text-secondary)' }}>
            Text written so far is kept, and you can edit any section now. Resume to carry on from {step.before ? 'there' : 'the next unwritten section'}
          </p>
          <ResumeControls step={step} onResume={onResume} resuming={resuming} />
        </NextStepFrame>
      )
    case 'export':
      return (
        <NextStepFrame>
          <div className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>Every section is approved</div>
          <p className="m-0 text-[12px] leading-[1.45]" style={{ color: 'var(--text-secondary)' }}>Export the proposal as a Word document</p>
          <button type="button" onClick={onExport} disabled={isExporting} className={primary} style={primaryStyle}>
            <Download size={12} aria-hidden="true" /> {isExporting ? 'Exporting…' : 'Export .docx'}
          </button>
        </NextStepFrame>
      )
    case 'waiting':
    default:
      return (
        <section aria-label="Next step" className="rounded-[10px] px-3.5 py-3" style={{ border: '0.5px solid var(--border-strong)' }}>
          <div className="text-[11px] font-semibold tracking-[0.08em] mb-1" style={{ color: 'var(--text-secondary)' }}>NEXT STEP</div>
          <p className="m-0 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            {unreachable ? 'Checking what the agent is doing. The server is not answering yet' : 'Nothing needed from you right now. The agent is drafting'}
          </p>
        </section>
      )
  }
}

/** One line under the drafting progress bar: sources read, then what the agent is doing. */
function LiveLine({ projectId, section, targetWords }: { projectId: string; section: ProjectSection; targetWords: number }) {
  const live = useLiveDraft(projectId, section.code)
  const pct = Math.min(100, Math.round((live.words / Math.max(1, targetWords)) * 100))
  const doing = live.streamEnded ? 'checking citations and claims'
    : live.words > 0 ? 'writing'
    : (live.activities[live.activities.length - 1] ?? 'finding sources').toLowerCase()
  const sources = live.sourcesRead !== null ? `${live.sourcesRead} source${live.sourcesRead === 1 ? '' : 's'} read · ` : ''
  return (
    <>
      <div className="h-1.5 rounded-full mt-2" style={{ background: 'var(--surface-rail)' }}
        role="progressbar" aria-valuemin={0} aria-valuemax={targetWords} aria-valuenow={live.words} aria-label={`${live.words} of about ${targetWords} words`}>
        <div className="h-1.5 rounded-full" style={{ width: `${pct}%`, background: 'var(--color-purple)', transition: 'width .2s' }} />
      </div>
      <p className="m-0 mt-1.5 text-[12px] truncate" style={{ color: 'var(--text-secondary)' }} aria-live="polite">{sources}{doing}</p>
    </>
  )
}

/**
 * What the agent is doing, compactly: the section being drafted (with a live progress line), how
 * many are waiting, and Pause. After a pause it says so; Resume lives in the Next step card.
 */
function DraftingCard({ projectId, writing, queued, run, counts, wordsFor, onJump, onPause, pausing, paused, onResume, pausingAfter }: {
  projectId: string; writing: ProjectSection[]; queued: string[]; run: RunInfo | null | undefined; counts: DocumentCounts
  wordsFor: (code: string) => number; onJump: (code: string) => void; onPause: () => void; pausing: boolean; paused: boolean
  pausingAfter?: string | null
  /** Set when the Next step card is showing something else, so Resume stays reachable here (secondary). */
  onResume?: (instruction?: string) => void
}) {
  const runActive = isRunActive(run?.status)
  const busy = writing.length > 0 || queued.length > 0 || runActive
  const current = writing[0]
  const runError = run?.status.status === 'Error'
  const stalled = run?.status.runState === 'Stalled'
  // A stale status (checks failing) is never shown as live drafting.
  const lost = !!run?.unreachable
  const reason = run?.status.reason
  if (!busy && !paused && !runError && !lost) return null
  return (
    <section aria-label="Drafting" className="rounded-[10px] p-3.5" style={{ border: '0.5px solid var(--border-strong)' }}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
            <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full shrink-0 ${busy && !lost ? 'dm-pulse' : ''}`}
              style={{ background: busy && !lost ? 'var(--color-purple)' : 'var(--color-amber)' }} />
            {lost ? 'Lost contact with the server, retrying' : stalled ? 'Not responding, restarting' : busy ? (pausingAfter ? 'Pausing' : 'Drafting') : runError ? 'Stopped by an error' : run?.status.status === 'NeedsReview' ? 'Paused for your review' : 'Paused'}
            {runActive && !lost && <span> · {Math.min(counts.drafted, counts.total)} of {counts.total} drafted</span>}
          </div>
          {pausingAfter && (
            <p className="m-0 text-[12px] leading-[1.45]" style={{ color: 'var(--text-secondary)' }} role="status">
              Pausing after {pausingAfter} is finished. Nothing new starts after it
            </p>
          )}
          {current ? (
            <button type="button" onClick={() => onJump(current.code)} className="dm-action text-left text-[13px] font-semibold hover:underline truncate max-w-full" style={{ color: 'var(--text-primary)' }}>
              {label(current)}{writing.length > 1 ? ` +${writing.length - 1} more` : ''}
            </button>
          ) : lost ? (
            <div className="text-[12px] leading-[1.45]" style={{ color: 'var(--text-secondary)' }}>The run's status will update as soon as the server answers</div>
          ) : busy ? (
            <div className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>Preparing the next section…</div>
          ) : (
            <div className="text-[12px] leading-[1.45]" style={{ color: 'var(--text-secondary)' }}>
              {reason ?? (runError ? 'Written sections are kept; you can try again.' : 'Text written so far is kept for review.')}
            </div>
          )}
        </div>
        {busy ? (!MINIMAL_INTERACTION && (
          <button type="button" onClick={onPause} disabled={pausing || !!pausingAfter} className={secondary} style={secondaryStyle} aria-label="Pause drafting">
            <Pause size={10} aria-hidden="true" /> {pausing || pausingAfter ? 'Pausing…' : 'Pause'}
          </button>
        )) : onResume && (paused || runError) && (
          <button type="button" onClick={() => onResume()} disabled={run?.resuming} className={secondary} style={secondaryStyle} aria-label="Resume drafting">
            <Play size={10} aria-hidden="true" /> {run?.resuming ? 'Resuming…' : 'Resume'}
          </button>
        )}
      </div>
      {current && <LiveLine projectId={projectId} section={current} targetWords={wordsFor(current.code)} />}
      {current && <div className="mt-2"><AgentActivity projectId={projectId} section={current.code} active title="What the research agent did" /></div>}
      {!current && runActive && run?.status.lastActivity && (
        <p className="m-0 mt-1.5 text-[12px] truncate" style={{ color: 'var(--text-secondary)' }} title={run.status.lastActivity}>{run.status.lastActivity}</p>
      )}
      {busy && queued.length > 0 && (
        <p className="m-0 mt-1.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>Then {queued.length} more, in order</p>
      )}
    </section>
  )
}

/** "1.0 changed since the last check" in one line, with a link to check. */
function ConsistencyLine({ codes, isValidating, onCheck }: { codes: string[]; isValidating: boolean; onCheck: () => void }) {
  const named = codes.length <= 3 ? codes.join(', ') : `${codes.slice(0, 2).join(', ')} and ${codes.length - 2} more`
  return (
    <p className="m-0 flex items-start gap-1.5 text-[12px] leading-[1.45]" style={{ color: 'var(--text-secondary)' }} role="status">
      <AlertTriangle size={12} className="mt-[2px] shrink-0" aria-hidden="true" style={{ color: 'var(--color-amber)' }} />
      <span>
        {named} changed since the last check. Sections may drift apart.{' '}
        <button type="button" onClick={onCheck} disabled={isValidating}
          className="dm-action font-semibold hover:underline disabled:opacity-60" style={{ color: 'var(--color-purple-text)' }}>
          {isValidating ? 'Checking…' : 'Check consistency'}
        </button>
      </span>
    </p>
  )
}

/** The framework figure's missing-input note, with a link to where the figure goes. Never part of the manuscript. */
function FigureNoteLine({ note, onJump }: { note: { text: string; code: string }; onJump: (code: string) => void }) {
  return (
    <p className="m-0 flex items-start gap-1.5 text-[12px] leading-[1.45]" style={{ color: 'var(--text-secondary)' }} data-testid="framework-figure-note">
      <AlertTriangle size={12} className="mt-[2px] shrink-0" aria-hidden="true" style={{ color: 'var(--color-amber)' }} />
      <span>
        No framework figure yet: {note.text}{' '}
        <button type="button" onClick={() => onJump(note.code)}
          className="dm-action font-semibold hover:underline" style={{ color: 'var(--color-purple-text)' }}>
          Go to {note.code}
        </button>
      </span>
    </p>
  )
}

const MODE_LABEL: Record<ApprovalMode, string> = { Auto: 'Automatic', Manual: 'I approve each section', HighRiskOnly: 'I approve high-risk sections' }
const MODE_HELP: Record<ApprovalMode, string> = {
  Auto: 'Drafts that pass every check are approved for you. Anything a check stops waits for your review.',
  Manual: 'Nothing is approved for you. Every draft waits at Ready for review.',
  HighRiskOnly: 'Like Automatic, but the problem statement, hypotheses, design, sampling, analysis, ethics and budget always wait for you.',
}

/** Addendum R3, R23: the project's approval mode, changeable at any time; the next run (or the next section) uses it. */
function ApprovalModeControl({ projectId, mode, disabled }: { projectId: string; mode: ApprovalMode; disabled?: boolean }) {
  const [value, setValue] = useState<ApprovalMode>(mode)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { setValue(mode) }, [mode])
  const change = async (next: ApprovalMode) => {
    const before = value
    setValue(next); setSaving(true); setError(null)
    try { await researchApi.setApprovalMode(projectId, next) }
    catch { setValue(before); setError('Could not change the approval mode. Try again.') }
    finally { setSaving(false) }
  }
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor="approval-mode" className="text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>Approval</label>
      <select id="approval-mode" value={value} disabled={disabled || saving} aria-describedby="approval-mode-help"
        onChange={e => void change(e.target.value as ApprovalMode)}
        className="rounded-md px-2 py-1 text-[12px]" style={{ border: '1px solid var(--border-strong)', color: 'var(--text-primary)' }}>
        {(Object.keys(MODE_LABEL) as ApprovalMode[]).map(m => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}
      </select>
      <p id="approval-mode-help" className="m-0 text-[11px] leading-[1.45]" style={{ color: 'var(--text-muted)' }}>{MODE_HELP[value]}</p>
      {error && <p className="m-0 text-[11px]" role="alert" style={{ color: 'var(--color-red)' }}>{error}</p>}
    </div>
  )
}

/** The activity log, collapsed by default. */
function ActivityLog({ activity }: { activity: ActivityEntry[] }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls="agent-activity"
        className="dm-action inline-flex items-center gap-1 text-[11px] font-semibold tracking-[0.08em]" style={{ color: 'var(--text-secondary)' }}>
        {open ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" />}
        ACTIVITY <span className="font-normal tracking-normal" style={{ color: 'var(--text-muted)' }}>· {activity.length}</span>
      </button>
      {open && (
        <ul id="agent-activity" className="list-none m-0 mt-2 p-0 flex flex-col gap-2 text-[13px] leading-[1.4]" style={{ color: 'var(--text-secondary)' }}>
          {activity.map(a => <li key={a.id} className="flex gap-2"><Mark state={a.state === 'active' ? 'done' : a.state} />{a.text}</li>)}
        </ul>
      )}
    </div>
  )
}

/**
 * The agent panel, top to bottom: the Next step (the one thing to do now, the panel's only primary
 * button), what the agent is drafting, a one-line consistency warning, and the activity log, collapsed.
 * (The study decisions are planned by the server from the topic; there is no card for them.)
 */
function DocumentAgentPanelImpl({
  run, projectId, writing, flagGroups, onNextFlag, nextStep, queued, wordsFor,
  activity, onJump, staleAlignment, isValidating, onCheckAlignment, draftAhead, showDraftAhead, onToggleDraftAhead,
  counts, onPause, pausing, paused, onResume, onDraftAll, onExport, isExporting, review, figureNote, pausingAfter,
}: Props) {
  const runActive = isRunActive(run?.status)
  const mode: ApprovalMode = run?.status.approvalMode ?? 'Auto'

  return (
    <aside aria-label="Agent" className="h-full flex flex-col gap-4 p-[18px] overflow-y-auto dm-scroll">
      <h2 className="m-0 text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>Agent</h2>

      <NextStepCard step={nextStep} review={review} onJump={onJump} onDraftAll={onDraftAll} onResume={onResume}
        onExport={onExport} isExporting={isExporting} resuming={run?.resuming ?? false} unreachable={run?.unreachable} />

      <DraftingCard projectId={projectId} writing={writing} queued={queued} run={run} counts={counts} wordsFor={wordsFor}
        onJump={onJump} onPause={onPause} pausing={pausing} paused={paused} pausingAfter={pausingAfter}
        onResume={nextStep.kind === 'resume' ? undefined : onResume} />

      {staleAlignment.length > 0 && !runActive && (
        <ConsistencyLine codes={staleAlignment} isValidating={isValidating} onCheck={onCheckAlignment} />
      )}

      {/* Mid-run the inputs (5.7, 4.4) are usually just not written yet; the note waits until the run stops. */}
      {figureNote && !runActive && writing.length === 0 && <FigureNoteLine note={figureNote} onJump={onJump} />}

      {flagGroups.length > 0 && <FlagsCard groups={flagGroups} onJump={onJump} onNextFlag={onNextFlag} />}

      {!runActive && <UserSourcesCoverage projectId={projectId} onJump={onJump} refreshKey={`${counts.drafted}:${counts.approved}`} />}

      {activity.length > 0 && <ActivityLog activity={activity} />}

      {run && <ApprovalModeControl projectId={projectId} mode={mode} />}

      {showDraftAhead && (
        <div className="mt-auto flex items-start gap-2.5 pt-2.5" style={{ borderTop: '0.5px solid var(--border-hairline)' }}>
          <button type="button" role="switch" aria-checked={draftAhead} onClick={onToggleDraftAhead}
            aria-describedby="draft-ahead-help"
            className="dm-action shrink-0 mt-0.5 relative w-8 h-[18px] rounded-full transition-colors"
            style={{ background: draftAhead ? 'var(--color-purple)' : 'var(--border-strong)' }}>
            <span className="sr-only">Draft ahead, review later</span>
            <span aria-hidden="true" className="absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white transition-all" style={{ left: draftAhead ? 16 : 2 }} />
          </button>
          <div>
            <div className="text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>Draft ahead, review later {draftAhead ? '· On' : '· Off'}</div>
            <p id="draft-ahead-help" className="m-0 text-[11px] leading-[1.45]" style={{ color: 'var(--text-muted)' }}>
              Chapters 1 to 3 draft without waiting for approval. Chapter 4 onward and Results always wait.
            </p>
          </div>
        </div>
      )}
    </aside>
  )
}

export const DocumentAgentPanel = memo(DocumentAgentPanelImpl)
