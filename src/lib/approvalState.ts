import type { SectionStatus } from '../types/research'

/**
 * What the chapter editor says about a section's approval.
 *
 * The server only knows `Approved`, and demotes a section to `Edited` once an edit is saved (SectionEditPolicy), which
 * can be a second or more after the keystroke. The student should see "Edited since approval" at the first change, so
 * the editor keeps a fingerprint of the approved text and compares the live text with it. Where it is stored:
 *   - the fingerprint lives in memory only (it is taken from the text the page loaded as Approved);
 *   - the fact that an approved section was edited is persisted on the project's synced `sectionContent`
 *     (EDITED_AFTER_APPROVAL_KEY, shared with the Document view) so it survives a reload;
 *   - approving again clears that mark.
 * Nothing here needs a backend change.
 */
export type ApprovalState = 'not_approved' | 'approved' | 'edited_since_approval'

/** Formatting noise that is not an edit: line endings, escapes, `*` vs `_` emphasis, runs of whitespace. */
export function normalizeForApproval(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, '$1')
    .replace(/\*/g, '_')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim()
}

/** 32-bit FNV-1a of the normalised text, as hex. Small enough to keep per section; not a security hash. */
export function approvalFingerprint(text: string): string {
  const s = normalizeForApproval(text)
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

export interface ApprovalInput {
  status: SectionStatus | 'NotStarted'
  /** Fingerprint of the text when it was approved, or null when this page has not seen the approved text. */
  approvedFingerprint: string | null
  /** The text in the editor now. */
  content: string
  /** The persisted "edited after approval" mark for this section. */
  markedEdited: boolean
}

export function deriveApprovalState({ status, approvedFingerprint, content, markedEdited }: ApprovalInput): ApprovalState {
  if (status === 'NotStarted' || status === 'Generating') return 'not_approved'
  // The mark outlasts the status: the server demotes an edited section to Edited, a rewrite resets it to Draft.
  // It stays until the student approves again, even if they type the old text back.
  if (markedEdited) return 'edited_since_approval'
  if (status !== 'Approved') return 'not_approved'
  if (approvedFingerprint !== null && approvalFingerprint(content) !== approvedFingerprint) return 'edited_since_approval'
  return 'approved'
}

export const APPROVAL_STATE_LABELS: Record<ApprovalState, string> = {
  not_approved:          'Not approved',
  approved:              'Approved',
  edited_since_approval: 'Edited since approval',
}

/** Sidebar row text for a chapter: the same wording as the editor, never colour alone. */
export function sidebarStatusText(
  status: SectionStatus | 'NotStarted' | undefined, edited: boolean,
): 'Approved' | 'Edited since approval' | 'Draft' | null {
  if (status === 'Approved' || status === 'Edited' || status === 'Draft') {
    if (edited) return 'Edited since approval'
    if (status === 'Approved') return 'Approved'
    return 'Draft'
  }
  return null
}
