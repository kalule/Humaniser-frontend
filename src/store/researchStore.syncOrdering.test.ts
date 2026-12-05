import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ResearchProject, ResearchTopic } from '../types/research'

// R22 (5 Dec live run): an autosave sent before the student chose "Use my topic as written" came back after the choice and
// replaced the project with selectedTopic: null. The next step change then sent that null. Only the newest sync's
// response may be applied.

const mocks = vi.hoisted(() => ({ sync: vi.fn() }))

vi.mock('../api/research', () => ({ researchApi: { sync: mocks.sync } }))

const { useResearchStore } = await import('./researchStore')

const topic: ResearchTopic = { id: '__own_topic__', title: 'AI administrative systems', description: '', tags: [], gapSummary: '' }
const base = {
  id: 'p-1', title: 'Untitled Research Project', fieldInterest: '', selectedTopic: null, suggestedTopics: [],
  generatedTitles: [], currentStep: 0, sectionContent: {},
} as unknown as ResearchProject

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>(r => { resolve = r })
  return { promise, resolve }
}

describe('researchStore.syncProject ordering', () => {
  beforeEach(() => {
    mocks.sync.mockReset()
    useResearchStore.setState({ projects: [base] })
  })

  it('ignores an older response that arrives after a newer sync was sent', async () => {
    const older = deferred<ResearchProject>()
    const newer = deferred<ResearchProject>()
    mocks.sync.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise)
    const store = useResearchStore.getState()

    const first = store.syncProject('p-1')                        // autosave with no topic yet
    store.selectTopic('p-1', topic)
    store.updateProject('p-1', { fieldInterest: topic.title })
    const second = store.syncProject('p-1')                       // the save of the chosen topic

    newer.resolve({ ...base, title: topic.title, fieldInterest: topic.title, selectedTopic: topic })
    await second
    older.resolve(base)                                           // the stale response, carrying selectedTopic: null
    await first

    const saved = useResearchStore.getState().projects[0]
    expect(saved.selectedTopic).toEqual(topic)
    expect(saved.fieldInterest).toBe(topic.title)
    expect(mocks.sync.mock.calls[1][1]).toMatchObject({ selectedTopic: topic, fieldInterest: topic.title })
  })

  it('applies the response when no later sync was sent', async () => {
    mocks.sync.mockResolvedValueOnce({ ...base, currentStep: 1 })
    await useResearchStore.getState().syncProject('p-1')
    expect(useResearchStore.getState().projects[0].currentStep).toBe(1)
  })
})
