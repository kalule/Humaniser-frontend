import { describe, expect, it } from 'vitest'
import {
  criteriaReplacedBy, criteriaWarnings, endDateOf, missingCriterionTypes, parseChips, recommendSources, regeneratePlan,
  serializeChips, startDateOf, validateYearRange, yearOf,
} from './systematicReviewEligibility'
import { makeCriterion } from '../components/systematicReview/testFixtures'
import type { SuggestedCriterion } from '../types/systematicReview'

const sug = (type: SuggestedCriterion['type'], description = `${type} rule`): SuggestedCriterion =>
  ({ type, name: type, description, include: `${type} in`, exclude: `${type} out` })

describe('chip lists', () => {
  it('splits on lines only, so commas inside an item survive', () => {
    expect(parseChips('Student engagement (e.g., participation, interaction)')).toEqual(['Student engagement (e.g., participation, interaction)'])
    expect(parseChips('A\n  B \r\n\nC')).toEqual(['A', 'B', 'C'])
    expect(parseChips(null)).toEqual([])
  })
  it('round-trips and stores an empty list as null', () => {
    expect(serializeChips(['A', ' B '])).toBe('A\nB')
    expect(serializeChips(['  '])).toBeNull()
  })
})

describe('missingCriterionTypes', () => {
  it('lists only types and presets the review lacks', () => {
    const m = missingCriterionTypes([
      makeCriterion({ type: 'Population' }), makeCriterion({ type: 'Outcome' }),
      makeCriterion({ type: 'Custom', name: 'language' }),
    ])
    expect(m.standard.map(t => t.type)).toEqual(['Intervention', 'Comparator', 'StudyDesign'])
    expect(m.presets.map(p => p.name)).toEqual(['Time period', 'Publication type', 'Setting'])
  })
})

describe('criteriaWarnings', () => {
  it('warns about missing Population/Outcome, empty search terms and blank descriptions', () => {
    const w = criteriaWarnings([makeCriterion({ type: 'Intervention', name: 'Intervention', description: '', include: null, exclude: null })]).map(x => x.message)
    expect(w).toContain('There is no Population criterion, so screening cannot check who was studied.')
    expect(w).toContain('There is no Outcome criterion, so screening cannot check what was measured.')
    expect(w).toContain('Intervention has no description, so screening ignores it.')
    expect(w).toContain('Intervention is used to find papers but has no Include terms.')
  })
  it('flags an item both included and excluded', () => {
    const w = criteriaWarnings([
      makeCriterion({ type: 'Population', include: 'Postgraduates', exclude: null }),
      makeCriterion({ type: 'Outcome', name: 'Outcome', include: 'Grades', exclude: 'postgraduates' }),
    ]).map(x => x.message)
    expect(w).toContain('"Postgraduates" is included in Population but excluded in Outcome.')
  })
  it('says nothing for an empty list (the generator handles that)', () => {
    expect(criteriaWarnings([])).toEqual([])
  })
})

describe('recommendSources', () => {
  it('does not recommend clinical sources for an education question', () => {
    const r = recommendSources('Among higher-education students in Africa, do mobile-learning interventions improve engagement?')
    expect(r).toEqual(['OpenAlex', 'Semantic Scholar'])
  })
  it('adds PubMed and ClinicalTrials.gov for a drug trial question', () => {
    expect(recommendSources('In adults with type 2 diabetes, do randomised trials of metformin reduce mortality?'))
      .toEqual(['OpenAlex', 'Semantic Scholar', 'PubMed', 'ClinicalTrials.gov'])
  })
  it('adds arXiv for computing questions', () => {
    expect(recommendSources('Does deep learning improve code review accuracy?')).toContain('arXiv')
  })
})

describe('years', () => {
  const now = new Date('2026-06-01')
  it('validates from <= to and sane bounds', () => {
    expect(validateYearRange(2015, 2010, now)).toBe('The From year must be the same as or before the To year.')
    expect(validateYearRange(1800, null, now)).toBe('From year must be between 1900 and 2027.')
    expect(validateYearRange(2010, 2020, now)).toBeNull()
    expect(validateYearRange(null, null, now)).toBeNull()
  })
  it('stores whole years as dates and reads them back', () => {
    expect(startDateOf(2010)).toBe('2010-01-01')
    expect(endDateOf(2020)).toBe('2020-12-31')
    expect(yearOf('2020-12-31')).toBe(2020)
    expect(yearOf(null)).toBeNull()
  })
})

describe('regeneratePlan', () => {
  const edited = makeCriterion({ type: 'Population', description: 'My own wording' })
  const blank = makeCriterion({ type: 'Outcome', name: 'Outcome', description: '', include: null, exclude: null })

  it('keep: never touches edited criteria, fills blanks and adds missing types', () => {
    const plan = regeneratePlan([edited, blank], [sug('Population'), sug('Outcome'), sug('Intervention')], 'keep')
    expect(plan.updates.map(u => u.criterion.id)).toEqual([blank.id])
    expect(plan.adds.map(a => a.type)).toEqual(['Intervention'])
  })
  it('replace: rewrites the existing criterion of each type instead of doubling it', () => {
    const plan = regeneratePlan([edited, blank], [sug('Population'), sug('Outcome'), sug('Intervention')], 'replace')
    expect(plan.updates.map(u => u.criterion.id)).toEqual([edited.id, blank.id])
    expect(plan.adds.map(a => a.type)).toEqual(['Intervention'])
  })
  it('names only criteria with content as replaced', () => {
    expect(criteriaReplacedBy([edited, blank], [sug('Population'), sug('Outcome')]).map(c => c.id)).toEqual([edited.id])
  })
})
