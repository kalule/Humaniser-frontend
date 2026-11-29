import { describe, expect, it } from 'vitest'
import { deriveSaveStatus } from './saveStatus'

describe('deriveSaveStatus', () => {
  it('is saved when nothing is pending', () => {
    expect(deriveSaveStatus({ isSaving: false, isDirty: false, failed: false })).toBe('saved')
  })
  it('is saving while a request is in flight or an edit waits for its autosave', () => {
    expect(deriveSaveStatus({ isSaving: true, isDirty: true, failed: false })).toBe('saving')
    expect(deriveSaveStatus({ isSaving: false, isDirty: true, failed: false })).toBe('saving')
  })
  it('is failed whenever the last save failed, even while retrying', () => {
    expect(deriveSaveStatus({ isSaving: false, isDirty: true, failed: true })).toBe('failed')
    expect(deriveSaveStatus({ isSaving: true, isDirty: true, failed: true })).toBe('failed')
  })
})
