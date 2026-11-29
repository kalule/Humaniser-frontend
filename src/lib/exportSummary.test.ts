import { describe, expect, it } from 'vitest'
import { exportSummary } from './exportSummary'

const base = { thesis: false, setupConfirmed: 5, setupTotal: 5, chaptersApproved: 26, chaptersTotal: 26 }

describe('exportSummary', () => {
  it('is a plain export once setup is confirmed and every chapter is approved', () => {
    expect(exportSummary(base)).toEqual({ complete: true, label: 'Export .docx', note: null })
    expect(exportSummary({ ...base, thesis: true }).label).toBe('Export thesis')
  })
  it('is a draft export, with a note, while chapters are not all approved', () => {
    const s = exportSummary({ ...base, chaptersApproved: 12 })
    expect(s.complete).toBe(false)
    expect(s.label).toBe('Export draft .docx')
    expect(s.note).toContain('12 of 26 chapters are approved')
    expect(s.note).toContain('Setup is complete.')
  })
  it('names the unconfirmed setup steps', () => {
    const s = exportSummary({ ...base, setupConfirmed: 3 })
    expect(s.label).toBe('Export draft .docx')
    expect(s.note).toContain('Setup: 3 of 5 steps confirmed.')
  })
  it('is a draft when there are no chapters at all', () => {
    expect(exportSummary({ ...base, chaptersApproved: 0, chaptersTotal: 0 }).complete).toBe(false)
  })
  it('labels a thesis draft', () => {
    expect(exportSummary({ ...base, thesis: true, chaptersApproved: 1 }).label).toBe('Export draft thesis')
  })
})
