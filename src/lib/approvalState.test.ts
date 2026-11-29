import { describe, expect, it } from 'vitest'
import { approvalFingerprint, deriveApprovalState, normalizeForApproval, sidebarStatusText } from './approvalState'

const TEXT = 'Leadership shapes performance (Dabone, 2024).\n\nSecond paragraph.'

describe('approvalFingerprint', () => {
  it('ignores formatting-only differences', () => {
    expect(approvalFingerprint(TEXT)).toBe(approvalFingerprint(TEXT.replace(/\n/g, '\r\n') + '\n'))
    expect(approvalFingerprint('A *bold* word')).toBe(approvalFingerprint('A _bold_ word'))
    expect(approvalFingerprint('Cost \\(USD\\)')).toBe(approvalFingerprint('Cost (USD)'))
  })
  it('changes when a word changes', () => {
    expect(approvalFingerprint(TEXT)).not.toBe(approvalFingerprint(TEXT.replace('shapes', 'shaped')))
  })
  it('normalises whitespace', () => {
    expect(normalizeForApproval('a   b \n\n  c')).toBe('a b\nc')
  })
})

describe('deriveApprovalState', () => {
  const approved = approvalFingerprint(TEXT)

  it('is approved while the text matches the approved snapshot', () => {
    expect(deriveApprovalState({ status: 'Approved', approvedFingerprint: approved, content: TEXT, markedEdited: false })).toBe('approved')
  })
  it('is edited since approval at the first change, before the server has demoted the section', () => {
    expect(deriveApprovalState({ status: 'Approved', approvedFingerprint: approved, content: TEXT + ' More.', markedEdited: false })).toBe('edited_since_approval')
  })
  it('is edited since approval after the server demotes it, while the mark is kept', () => {
    expect(deriveApprovalState({ status: 'Edited', approvedFingerprint: null, content: TEXT + ' More.', markedEdited: true })).toBe('edited_since_approval')
  })
  it('stays edited when the old text is typed back, until the student approves again', () => {
    expect(deriveApprovalState({ status: 'Approved', approvedFingerprint: approved, content: TEXT, markedEdited: true })).toBe('edited_since_approval')
  })
  it('treats a rewrite that reset the section to Draft as edited when it was marked', () => {
    expect(deriveApprovalState({ status: 'Draft', approvedFingerprint: null, content: 'New text.', markedEdited: true })).toBe('edited_since_approval')
  })
  it('is approved when the page has no snapshot and no mark (approved text just loaded)', () => {
    expect(deriveApprovalState({ status: 'Approved', approvedFingerprint: null, content: TEXT, markedEdited: false })).toBe('approved')
  })
  it('is not approved for drafts, and never for sections that are not started or being written', () => {
    expect(deriveApprovalState({ status: 'Draft', approvedFingerprint: null, content: TEXT, markedEdited: false })).toBe('not_approved')
    expect(deriveApprovalState({ status: 'Edited', approvedFingerprint: null, content: TEXT, markedEdited: false })).toBe('not_approved')
    expect(deriveApprovalState({ status: 'Generating', approvedFingerprint: null, content: '', markedEdited: true })).toBe('not_approved')
    expect(deriveApprovalState({ status: 'NotStarted', approvedFingerprint: null, content: '', markedEdited: true })).toBe('not_approved')
  })
})

describe('sidebarStatusText', () => {
  it('says the same thing as the editor, in words', () => {
    expect(sidebarStatusText('Approved', false)).toBe('Approved')
    expect(sidebarStatusText('Approved', true)).toBe('Edited since approval')
    expect(sidebarStatusText('Edited', true)).toBe('Edited since approval')
    expect(sidebarStatusText('Draft', false)).toBe('Draft')
    expect(sidebarStatusText('NotStarted', false)).toBeNull()
    expect(sidebarStatusText(undefined, false)).toBeNull()
  })
})
