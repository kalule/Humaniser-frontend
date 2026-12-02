import { describe, expect, it } from 'vitest'
import { RESEARCH_START_OPTIONS, availableResearchStartOptions, researchStartPath, validateTopic } from './researchStart'
import { readTopicParam } from '../hooks/useTopicPrefill'
import { TOOLS } from '../config/navigation'

describe('homepage research start', () => {
  it('validates the topic', () => {
    expect(validateTopic('   ')).toMatch(/Enter a topic/)
    expect(validateTopic('too short')).toMatch(/at least 10/)
    expect(validateTopic('x'.repeat(501))).toMatch(/under 500/)
    expect(validateTopic('  remote work and wellbeing  ')).toBeNull()
  })

  it('opens each option in its real tool route with the topic encoded', () => {
    const topic = 'Remote work &\n wellbeing?'
    expect(researchStartPath('sources', topic)).toBe('/app/literature-search?q=Remote%20work%20%26%20wellbeing%3F')
    expect(researchStartPath('proposal', topic)).toBe('/app/proposal-studio?topic=Remote%20work%20%26%20wellbeing%3F')
    expect(researchStartPath('paper', topic)).toBe('/app/research-paper?topic=Remote%20work%20%26%20wellbeing%3F')
    expect(researchStartPath('literature-review', topic)).toBe('/app/literature-review?topic=Remote%20work%20%26%20wellbeing%3F')
    for (const o of RESEARCH_START_OPTIONS) expect(researchStartPath(o.kind, topic).startsWith(TOOLS[o.tool].link + '?')).toBe(true)
  })

  it('only offers options whose tool is enabled', () => {
    expect(availableResearchStartOptions(id => id !== 'research-paper').map(o => o.kind)).toEqual(['sources', 'proposal', 'literature-review'])
  })

  it('reads the handed-over topic back exactly, and ignores a blank one', () => {
    const path = researchStartPath('proposal', 'Remote work & wellbeing?')
    expect(readTopicParam(new URL(path, 'http://x').searchParams)).toBe('Remote work & wellbeing?')
    expect(readTopicParam(new URLSearchParams('topic=%20%20'))).toBeNull()
    expect(readTopicParam(new URLSearchParams(''))).toBeNull()
    expect(readTopicParam(new URLSearchParams(`topic=${'a'.repeat(900)}`))?.length).toBe(500)
  })
})
