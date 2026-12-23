import { describe, expect, it } from 'vitest'
import { STEPS } from '../data/proposalOutline'
import { adjacentStep, introductionWaits } from './stepNavigation'

const at = (id: string) => STEPS.findIndex(s => s.id === id)
const sec = (code: string, over: object = {}) => ({ code, status: 'NotStarted', isApplicableForMethodology: true, ...over }) as never
const waiting = sec('1.0', { workflow: { state: 'AwaitingDependencies', dependsOn: ['1.2'], awaitingOn: ['1.2'] } })
const go = (id: string, dir: 1 | -1, sections: never[] = [], type = 'Proposal') => {
  const i = adjacentStep(at(id), dir, sections, type)
  return i === null ? null : STEPS[i].id
}

describe('adjacentStep (PS-06)', () => {
  it('visits every step once, Background first and the Introduction after the last section', () => {
    const seen = ['research-topic']
    for (let s = go(seen[0], 1); s; s = go(s, 1)) seen.push(s)
    expect([...seen].sort()).toEqual(STEPS.map(s => s.id).sort())
    expect(seen.slice(4, 7)).toEqual(['literature', '1.2', '2.0'])
    expect(seen.slice(-5)).toEqual(['6.3', '1.0', 'references', 'full-document', 'download'])
    expect(seen.indexOf('5.7')).toBeLessThan(seen.indexOf('5.5')) // the sample size is written from the variables
  })

  it('goes back along the same path', () => {
    expect(go('1.2', -1)).toBe('literature')
    expect(go('1.0', -1)).toBe('6.3')
    expect(go('references', -1)).toBe('1.0')
    expect(go('research-topic', -1)).toBeNull()
    expect(go('download', 1)).toBeNull()
  })

  it('passes over sections that do not apply to the study', () => {
    const off = [sec('4.4', { isApplicableForMethodology: false }), sec('5.7', { isApplicableForMethodology: false })]
    expect(go('4.3', 1, off)).toBe('5.1')
    expect(go('5.4', 1, off)).toBe('5.5')
  })

  it('leads from an Introduction that has to wait to the first section not approved', () => {
    expect(go('1.0', 1, [waiting, sec('1.2', { status: 'Approved' }), sec('2.0')])).toBe('2.0')
    expect(go('1.0', 1, [sec('1.0', { status: 'Approved' })])).toBe('references')
  })

  it('keeps reading order for a thesis', () => {
    expect(go('literature', 1, [], 'Thesis')).toBe('1.0')
    expect(go('1.2', -1, [], 'Dissertation')).toBe('1.0')
  })
})

describe('introductionWaits', () => {
  it('is true only while the section is unwritten and something it needs is missing', () => {
    expect(introductionWaits([waiting])).toBe(true)
    expect(introductionWaits([sec('1.0', { status: 'Draft', workflow: { awaitingOn: ['2.0'] } })])).toBe(false)
    expect(introductionWaits([sec('1.0', { workflow: { awaitingOn: [] } })])).toBe(false)
    expect(introductionWaits([sec('1.0')])).toBe(false)
    expect(introductionWaits([])).toBe(false)
  })
})
