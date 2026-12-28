import { describe, expect, it } from 'vitest'
import type { ProjectSection } from '../types/research'
import { STEPS, getStepLabel } from '../data/proposalOutline'
import { abstractLockedReason } from '../pages/app/abstractStepStatus'
import { buildOutline, documentCounts } from './documentOutline'
import { methodologyDependentSections } from './methodologyImpact'
import { buildProgressRows } from './proposalGenerationProgress'

// The server gives a section the heading of the study's design, and says when the design has no such section.
const section = (code: string, extra: Partial<ProjectSection> = {}) => ({
  code, displayCode: code, title: extra.profileTitle ?? code, order: parseFloat(code), content: '', status: 'NotStarted', wordCount: 0,
  isApplicableForMethodology: true, notApplicableReason: null, ...extra,
}) as ProjectSection

const step = (id: string) => STEPS.find(s => s.id === id)!
const data = section('5.3', { profileTitle: 'Data and Study Period' })
const hidden = section('5.7', { isHidden: true, isApplicableForMethodology: false })

describe('design profile sections', () => {
  it('shows the design heading of a section, before the methodology wording', () => {
    expect(getStepLabel(step('5.3'), 'Quantitative', data)).toBe('5.3 Data and Study Period')
    expect(getStepLabel(step('5.9'), 'Qualitative', { profileTitle: 'Rigour' })).toBe('5.9 Rigour')
  })

  it('keeps every label as it was without one', () => {
    for (const s of STEPS) expect(getStepLabel(s, undefined, section(s.id))).toBe(s.label)
    expect(getStepLabel(step('5.9'), 'Qualitative', section('5.9'))).toBe('5.9 Trustworthiness')
  })

  it('leaves a section the design does not have out of the outline, the counts and the progress list', () => {
    const sections = [section('5.1'), data, hidden]
    for (const layout of ['Compact', 'Detailed'])
      expect(buildOutline(sections, 'Proposal', layout).flatMap(c => c.sections.map(s => s.code))).toEqual(['5.1', '5.3'])
    expect(documentCounts(sections).total).toBe(2)

    const rows = buildProgressRows({ steps: STEPS, sections, currentSection: null, phase: 'Generating', targetWords: 100 })
    expect(rows.some(r => r.code === '5.7')).toBe(false)
    expect(rows.find(r => r.code === '5.3')?.label).toBe('5.3 Data and Study Period')
    expect(buildProgressRows({ steps: STEPS, sections: [], currentSection: null, phase: 'Generating', targetWords: 100 }).some(r => r.code === '5.7')).toBe(true)
  })

  it('still lists a section that only does not apply', () => {
    const off = section('4.4', { isApplicableForMethodology: false })
    expect(buildOutline([off], 'Proposal', 'Detailed').flatMap(c => c.sections.map(s => s.code))).toContain('4.4')
  })

  it('names the design heading in the Abstract lock and the methodology notice', () => {
    const abstract = { code: '0.0', status: 'NotStarted', workflow: { dependsOn: ['5.2', '5.3'] } }
    expect(abstractLockedReason([abstract, data], 'Proposal')).toBe('Unlocks after Study Design and Data and Study Period are approved')
    const analysis = section('5.7a', { profileTitle: 'Model and Data Analysis' })
    expect(methodologyDependentSections([analysis]).map(s => s.label)).toEqual(['5.7a Model and Data Analysis'])
  })
})
