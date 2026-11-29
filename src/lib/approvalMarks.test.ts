import { describe, expect, it } from 'vitest'
import { clearEditedEntries, isMarkedEdited, markEditedEntries } from './approvalMarks'
import { EDITED_AFTER_APPROVAL_KEY } from './designContract'

describe('approval marks', () => {
  it('adds a section once', () => {
    const entries = markEditedEntries({}, '1.0')
    expect(entries).toEqual({ [EDITED_AFTER_APPROVAL_KEY]: '["1.0"]' })
    expect(markEditedEntries(entries, '1.0')).toBeNull()
    expect(isMarkedEdited(entries, '1.0')).toBe(true)
  })
  it('keeps other sections when adding and clearing', () => {
    const content = { [EDITED_AFTER_APPROVAL_KEY]: '["5.6"]' }
    expect(markEditedEntries(content, '1.0')![EDITED_AFTER_APPROVAL_KEY]).toBe('["5.6","1.0"]')
    expect(clearEditedEntries(content, '5.6')![EDITED_AFTER_APPROVAL_KEY]).toBe('[]')
  })
  it('has nothing to clear when the section was not marked', () => {
    expect(clearEditedEntries({}, '1.0')).toBeNull()
    expect(clearEditedEntries(undefined, '1.0')).toBeNull()
  })
})
