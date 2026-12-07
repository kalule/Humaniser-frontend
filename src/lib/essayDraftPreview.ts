import type { WriteWithAiResponse } from '../types/workbench'

/**
 * An essay draft is sent as soon as it is written ({ draft } stream frame, completionStatus 'Checking'), about a minute and a half
 * before claim checking finishes. The editor shows it read-only; the checked result replaces it.
 */
export function isDraftPreview(result: Pick<WriteWithAiResponse, 'completionStatus'>): boolean {
  return result.completionStatus === 'Checking'
}

/** The run stopped while a draft was still being checked, so the checked version will not arrive: unlock the draft and say so. */
export function checkingDraftEnded(checkingDraft: boolean, busy: boolean): boolean {
  return checkingDraft && !busy
}

export const CHECKING_BANNER = 'Your draft is ready to read. Its citations are being checked against their sources; editing unlocks when that finishes.'
export const CHECK_STOPPED_MESSAGE = 'Checking stopped before it finished. You can edit the draft, but not every citation in it has been verified.'

/**
 * B0b: a document whose essay draft was kept without its citations being checked (the run stopped while checking, or ended Incomplete with
 * verification unfinished). Remembered per document so a reload still says the draft is unchecked; only a Complete result clears it.
 */
const UNCHECKED_KEY = (documentId: string) => `essay-unchecked:${documentId}`
export const UNCHECKED_DRAFT_MESSAGE = 'The citations in this essay draft were not fully checked against their sources. Review them before submission.'

/** The result leaves the draft unchecked: true, false (verified, clear the marker) or null (not an essay result; leave the marker). */
export function resultLeavesUnchecked(result: Pick<WriteWithAiResponse, 'completionStatus' | 'isEssay' | 'essayFlags'>): boolean | null {
  if (!result.isEssay) return null
  if (result.completionStatus === 'Complete') return false
  if (result.completionStatus === 'Checking') return null
  return (result.essayFlags ?? []).some(f => f.code === 'ClaimVerificationIncomplete')
}

export function markUncheckedDraft(documentId: string, storage: Pick<Storage, 'setItem'> = localStorage): void {
  try { storage.setItem(UNCHECKED_KEY(documentId), new Date().toISOString()) } catch { /* storage full or blocked: the banner is advisory */ }
}
export function clearUncheckedDraft(documentId: string, storage: Pick<Storage, 'removeItem'> = localStorage): void {
  try { storage.removeItem(UNCHECKED_KEY(documentId)) } catch { /* ignore */ }
}
export function hasUncheckedDraft(documentId: string, storage: Pick<Storage, 'getItem'> = localStorage): boolean {
  try { return storage.getItem(UNCHECKED_KEY(documentId)) !== null } catch { return false }
}
