// Step 3 of the Literature Review Studio is three sub-steps (Screen, Extract, Review evidence), each ending in the shared sticky footer with
// one primary action. This file keeps what those footers say and when they are disabled, so it is tested without rendering anything.

import type { ExtractPlan } from './literatureReview'

export type SubStep = 'screen' | 'extract' | 'evidence'

export const SUB_STEPS: { id: SubStep; label: string; hint: string }[] = [
  { id: 'screen', label: 'Screen', hint: 'Decide what joins the review' },
  { id: 'extract', label: 'Extract', hint: 'Read the evidence from each source' },
  { id: 'evidence', label: 'Review evidence', hint: 'Check what was extracted' },
]

/** The sub-step in the URL (?sub=). Anything unknown is the first one, so a hand-edited link never shows a blank step. */
export function readSub(params: URLSearchParams): SubStep {
  const raw = params.get('sub')
  return SUB_STEPS.some(s => s.id === raw) ? (raw as SubStep) : 'screen'
}

/** Params with the sub-step set, every other key (the screening filters, ?step=) left alone. The first sub-step is the default, so it leaves no key. */
export function writeSub(params: URLSearchParams, sub: SubStep): URLSearchParams {
  const next = new URLSearchParams(params)
  if (sub === 'screen') next.delete('sub')
  else next.set('sub', sub)
  return next
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export interface FlowFacts { extracted?: number; needDecision?: number }

/** The footer's live line: "62 in review · 61 extracted · 6 need a decision". A figure the step has not loaded yet is left out, never shown as 0. */
export function footerSummary(inReview: number, facts: FlowFacts): string {
  const parts = [`${inReview} in review`]
  if (facts.extracted !== undefined) parts.push(`${facts.extracted} extracted`)
  if (facts.needDecision !== undefined) parts.push(`${facts.needDecision} ${facts.needDecision === 1 ? 'needs' : 'need'} a decision`)
  return parts.join(' · ')
}

export interface FooterSpec {
  primaryLabel: string
  /** What the primary button does when pressed. */
  action: 'approve' | 'extract' | 'continue'
  /** Why it is disabled, or null when it is not. */
  reason: string | null
}

/**
 * Screen: the primary button commits the decisions (adds the included papers to the review) and moves on. Once nothing is left to add it
 * becomes a plain continue, so a reviewer who comes back is never asked to commit again.
 */
export function screenFooter(o: { canApprove: boolean; pendingInclusions: number; sourceCount: number; busy: boolean; needsAck?: boolean; acked?: boolean }): FooterSpec {
  if (!o.canApprove) return { primaryLabel: 'Add papers and continue', action: 'approve', reason: 'Finish screening first.' }
  if (o.busy) return { primaryLabel: 'Adding…', action: 'approve', reason: 'Saving your decisions…' }
  if (o.pendingInclusions > 0) {
    return {
      primaryLabel: o.sourceCount > 0 ? 'Update review and continue' : `Add ${plural(o.pendingInclusions, 'paper')} and continue`,
      // When the search was limited enough that the server will not add the papers without it, the acknowledgement above is required first.
      action: 'approve', reason: o.needsAck && !o.acked ? 'Tick the box above before adding papers.' : null,
    }
  }
  if (o.sourceCount > 0) return { primaryLabel: 'Continue to extract', action: 'continue', reason: null }
  return { primaryLabel: 'Add papers and continue', action: 'approve', reason: 'Include at least one paper first.' }
}

/**
 * Extract: the primary button IS the one Extract button, so its label is the plan's (scope and cost together). With nothing left to
 * extract it moves on to the evidence.
 */
export function extractFooter(o: { plan: ExtractPlan; remaining: number; matrixRows: number; poolSize: number; running: boolean; consentOk: boolean; limitReason?: string | null }): FooterSpec {
  if (o.remaining > 0 || o.matrixRows === 0) {
    let reason: string | null = null
    if (o.running) reason = 'An extraction is running.'
    else if (o.poolSize === 0) reason = 'Add papers to the review first.'
    else if (o.limitReason) reason = o.limitReason
    else if (o.plan.count === 0) reason = o.plan.scope === 'selected' ? 'Every ticked source is already extracted.' : 'There is nothing to extract.'
    else if (!o.consentOk) reason = 'Agree to the AI-service notice above first.'
    return { primaryLabel: o.running ? 'Extracting…' : o.plan.label, action: 'extract', reason }
  }
  return { primaryLabel: 'Continue to review evidence', action: 'continue', reason: null }
}

/** Review evidence: continue to the themes once at least one source has extracted evidence. */
export function evidenceFooter(o: { extracted: number }): FooterSpec {
  return {
    primaryLabel: 'Continue to themes', action: 'continue',
    reason: o.extracted > 0 ? null : 'Extract evidence for at least one source first.',
  }
}
