// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// Phase 3 workflow defects (PS-06, PS-07, PS-08, PS-11, PS-21), through the real page and store. Only the HTTP client is
// replaced, by a small server that keeps one project and applies the server's own setup rules.
type Json = Record<string, unknown>
const CONFIRMED = 'setupConfirmedSteps'
const server = vi.hoisted(() => ({
  project: {} as Record<string, unknown>,
  sections: [] as Record<string, unknown>[],
  patches: [] as Record<string, unknown>[],
  confirms: [] as Record<string, unknown>[],
  /** Holds the first GET of the project until released, as a slow network does. */
  holdGet: null as Promise<void> | null,
  literature: [] as Record<string, unknown>[],
  suggestions: 0,
  designFirst: false,
}))

vi.mock('../../api/client', () => {
  const ok = (data: unknown) => Promise.resolve({ data: { success: true, data: structuredClone(data) } })
  const client = {
    get: async (url: string) => {
      if (/\/projects\/p1$/.test(url)) {
        const snapshot = structuredClone(server.project)
        if (server.holdGet) await server.holdGet
        return ok(snapshot)
      }
      if (/\/sections$/.test(url)) return ok(server.sections)
      if (/\/literature$/.test(url)) return ok(server.literature)
      if (/\/client-settings$/.test(url)) return ok({ showProposalIssues: false, designFirst: server.designFirst })
      if (/\/study-decisions$/.test(url)) return ok({ items: [], assumptions: [] })
      if (/\/bibliography$/.test(url)) return ok({ entries: [], total: 0 })
      return ok([])
    },
    post: async (url: string, body: Json) => {
      if (/\/methodology\/confirm$/.test(url)) {
        server.confirms.push(body)
        await new Promise(r => setTimeout(r, 5))
        server.project = { ...server.project, methodologyType: body.methodologyType, confirmedMethodology: { ...body, version: 1 } }
        return ok(server.project)
      }
      if (/\/sections/.test(url)) return ok(server.sections)
      if (url.includes('methodology-recommendation')) server.suggestions++
      return ok(url.includes('methodology-recommendation') ? { approach: 'Quantitative', design: 'Experimental', dataCollection: [], analysis: [],
        timeFrame: 'Unspecified', rationale: 'r', signals: [], assumptions: [], missingInformation: [], confidence: 'High', confidenceReason: '', clarificationOptions: [] } : [])
    },
    put: () => ok({}), delete: () => ok({}),
    patch: async (url: string, body: Json) => {
      if (!/\/projects\/p1$/.test(url)) return ok({})
      server.patches.push(body)
      const from = server.project.currentStep as number
      const to = body.currentStep as number
      const content = body.sectionContent as Record<string, string>
      const hasSources = body.gatherMode === 'web' || body.gatherMode === 'hybrid' || !!content.literature?.trim()
      const missing: string[] = []
      const leaves = (step: number) => to > from && step >= from && step < to
      if (leaves(0) && !body.selectedTopic) missing.push('Choose or confirm a research topic.')
      if (leaves(4) && !hasSources) missing.push('Add at least one source.')
      if (missing.length) throw { code: 'STEP_REQUIREMENTS_NOT_MET', message: 'Not complete', details: missing.map(message => ({ message })) }
      const complete = (id: string) => id !== 'literature' || hasSources
      const stored = JSON.parse((server.project.sectionContent as Record<string, string>)[CONFIRMED] ?? '[]') as string[]
      const asked = JSON.parse(content[CONFIRMED] ?? '[]') as string[]
      const kept = [...new Set([...stored, ...asked.filter(complete)])]
      server.project = { ...server.project, ...body, sectionContent: { ...content, ...(kept.length ? { [CONFIRMED]: JSON.stringify(kept) } : {}) } }
      return ok(server.project)
    },
  }
  return { default: client, client }
})
vi.mock('react-hot-toast', () => {
  const toast = Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), loading: vi.fn(), dismiss: vi.fn() })
  return { default: toast, toast }
})

const toast = (await import('react-hot-toast')).default
const { default: ResearchAgentPage } = await import('./ResearchAgentPage')
const { useResearchStore } = await import('../../store/researchStore')
const { STEPS } = await import('../../data/proposalOutline')

const topic = { id: 't', title: 'Query expansion', description: '', tags: [], gapSummary: '' }
const base = {
  id: 'p1', title: 'Query expansion', academicLevel: 'MASTERS', fieldInterest: 'Query expansion', selectedTopic: topic, suggestedTopics: [], generatedTitles: [],
  currentStep: 0, sectionContent: {}, documentMode: 'PROPOSAL', generatorMode: 'GENERATOR', documentType: 'Proposal', citationStyle: 'harvard', progressPct: 0,
  methodologyType: 'Quantitative', methodologySubType: '', confirmedMethodology: { methodologyType: 'Quantitative', methodologySubType: '', dataCollectionApproach: '', version: 1 },
  studyLocation: 'Online', studyPopulation: 'Papers', gatherMode: 'web', selectedLibraryDocumentIds: [], createdAt: '', updatedAt: '',
}
const section = (code: string, over: Json = {}) => ({
  code, displayCode: code, title: code, order: 1, content: '', status: 'NotStarted', wordCount: 0, isApplicableForMethodology: true,
  workflow: { state: 'ReadyToGenerate', dependsOn: [], awaitingOn: [] }, ...over,
})
const waitingIntro = () => section('1.0', { workflow: { state: 'AwaitingDependencies', dependsOn: ['1.2', '2.0'], awaitingOn: ['1.2', '2.0'] } })

const open = (query = '') => render(
  <MemoryRouter initialEntries={[`/app/research-agent/p1${query}`]}>
    <Routes><Route path="/app/research-agent/:projectId" element={<ResearchAgentPage />} /><Route path="*" element={<div />} /></Routes>
  </MemoryRouter>)
const settle = (ms = 60) => act(async () => { await new Promise(r => setTimeout(r, ms)) })
/** The footer's Next button; its accessible name says where it leads. */
const next = () => screen.getAllByRole('button').find(b => /^(Confirm and continue|Continue|Next|Finish)\b/.test(b.getAttribute('aria-label') ?? ''))!
const railRow = (name: RegExp) => screen.getAllByRole('button', { name }).find(b => b.closest('aside'))!
const confirmedOnServer = () => JSON.parse((server.project.sectionContent as Record<string, string>)[CONFIRMED] ?? '[]') as string[]
const start = (project: Json, sections = [waitingIntro(), section('1.2'), section('2.0'), section('3.1')]) => {
  server.project = { ...base, ...project }; server.sections = sections
  // The page opens with the copy the browser already has.
  useResearchStore.setState({ projects: [structuredClone(server.project)], sections: { p1: structuredClone(sections) } } as never)
}

beforeEach(() => {
  localStorage.clear(); vi.clearAllMocks()
  Element.prototype.scrollIntoView = vi.fn()
  server.patches = []; server.confirms = []; server.holdGet = null; server.literature = []; server.suggestions = 0; server.designFirst = false
})
afterEach(cleanup)

// The first render loads the whole page. In the full suite that alone can pass the 5 s limit, and a test stopped halfway breaks the ones after it.
vi.setConfig({ testTimeout: 30_000 })
beforeAll(async () => {
  Element.prototype.scrollIntoView = vi.fn()
  start({}); open(); await settle(200)
  cleanup()
}, 60_000)

describe('PS-08: the topic typed when the proposal was created', () => {
  it.each([['the project loads at once', false], ['the first load answers late, without the topic', true]])('is accepted on Confirm without touching the card (%s)', async (_n, slow) => {
    start({ selectedTopic: null, fieldInterest: '' })
    let release = () => {}
    if (slow) server.holdGet = new Promise<void>(r => { release = r })
    open(); await settle()
    release(); server.holdGet = null
    await settle()
    fireEvent.click(next()); await settle()
    expect(toast.error).not.toHaveBeenCalled()
    expect(server.project.currentStep).toBe(1)
    expect(server.project.selectedTopic).toMatchObject({ title: 'Query expansion' })
  })

  it('is saved without waiting for Confirm, in the shape a clicked card sends', async () => {
    start({ selectedTopic: null, fieldInterest: '' })
    open(); await settle()
    expect(server.project.selectedTopic).toEqual({ id: '__own_topic__', title: 'Query expansion', description: '', tags: [], gapSummary: '' })
    expect(server.project.fieldInterest).toBe('Query expansion')
  })

  it('never saves an old browser copy over newer work on the server', async () => {
    start({ selectedTopic: null, fieldInterest: '' })
    server.project = { ...server.project, title: 'Newer title', selectedTopic: { ...topic, title: 'Newer title' }, studyLocation: 'Kigali' }
    let release = () => {}
    server.holdGet = new Promise<void>(r => { release = r })
    open('?step=0'); await settle()
    expect(server.patches).toEqual([])
    release(); await settle()
    expect(server.project).toMatchObject({ title: 'Newer title', studyLocation: 'Kigali' })
    expect(useResearchStore.getState().projects[0].selectedTopic).toMatchObject({ title: 'Newer title' })
  })

  it('stays cleared when the student chooses Change Topic', async () => {
    start({})
    open(); await settle()
    fireEvent.click(screen.getByRole('button', { name: /Change Topic/ })); await settle()
    expect(useResearchStore.getState().projects[0].selectedTopic).toBeNull()
  })
})

describe('PS-07 and PS-21: a step is confirmed when the server accepts it', () => {
  it.each(['web', 'documents'])('moves on from Literature Gathering with only Web showing (stored mode: %s)', async gatherMode => {
    start({ currentStep: 4, gatherMode })
    open(); await settle()
    fireEvent.click(next()); await settle()
    expect(toast.error).not.toHaveBeenCalled()
    expect(server.project.gatherMode).toBe('web')
    expect(confirmedOnServer()).toEqual(['literature'])
  })

  it('stays "Needs attention" after the server refuses it', async () => {
    start({ currentStep: 4 })
    open(); await settle()
    fireEvent.click(screen.getByRole('radio', { name: /My Documents/ })); await settle()
    fireEvent.click(next()); await settle()
    expect(toast.error).toHaveBeenCalledWith('Add at least one source.')
    expect(within(railRow(/Literature Gathering/)).getByText('Needs attention')).toBeTruthy()
    expect(confirmedOnServer()).toEqual([])
  })

  it('is not shown as confirmed while the server is still answering', async () => {
    start({ currentStep: 2 })
    open(); await settle()
    fireEvent.click(next())
    expect(within(railRow(/Location/)).queryByText('Confirmed')).toBeNull()
    await settle()
    expect(within(railRow(/Location/)).getByText('Confirmed')).toBeTruthy()
  })

  it('is still confirmed in a browser that has never seen the project', async () => {
    start({ currentStep: 2 })
    open(); await settle()
    fireEvent.click(next()); await settle()
    cleanup(); localStorage.clear()
    useResearchStore.setState({ projects: [], sections: {} } as never)
    open(); await settle()
    expect(within(railRow(/Location/)).getByText('Confirmed')).toBeTruthy()
  })

  it('moves what an older version kept in the browser to the server, except a step with nothing in it', async () => {
    localStorage.setItem('ra-confirmed-steps:p1', JSON.stringify(['location', 'literature']))
    start({ currentStep: 6, gatherMode: 'documents' })
    open(); await settle()
    expect(confirmedOnServer()).toEqual(['location'])
    expect(within(railRow(/Literature Gathering/)).getByText('Needs attention')).toBeTruthy()
    expect(localStorage.getItem('ra-confirmed-steps:p1')).toBeNull()
  })
})

describe('PS-06: the Introduction is written last', () => {
  it('leads from setup to 1.2 Background and names it on the button', async () => {
    start({ currentStep: 4, sectionContent: { literature: 'Smith, J. (2020). A study.' } })
    open(); await settle()
    expect(next().getAttribute('aria-label')).toMatch(/1\.2 Background/)
    fireEvent.click(next()); await settle()
    expect(server.project.currentStep).toBe(6)
  })

  it('marks 1.0 "Written last" until what it introduces exists', async () => {
    start({ currentStep: 6 })
    open(); await settle()
    expect(within(railRow(/Introduction/)).getByText('Written last')).toBeTruthy()
    cleanup()
    start({ currentStep: 6 }, [section('1.0'), section('1.2')])
    open(); await settle()
    expect(within(railRow(/Introduction/)).queryByText('Written last')).toBeNull()
  })

  it('does not leave a student who is already on 1.0 stuck there', async () => {
    start({ currentStep: 5 })
    open(); await settle()
    expect(next().getAttribute('aria-label')).toMatch(/1\.2 Background/)
    expect((next() as HTMLButtonElement).disabled).toBe(false)
  })

  it('offers 1.0 after the last chapter, and References after it', async () => {
    start({}, [section('1.0', { status: 'Approved', content: 'x' }), section('6.3', { status: 'Approved', content: 'x' })])
    open('?step=30'); await settle()
    expect(next().getAttribute('aria-label')).toMatch(/Chapter 1: Introduction/)
    cleanup()
    open('?step=5'); await settle()
    expect(next().getAttribute('aria-label')).toMatch(/References/)
  })
})

describe('Phase 5: what the page shows', () => {
  const draft = '### Themes\n\n**Bold** claim.\n\n| Phase | M1 |\n|---|---|\n| Review | X |'
  const written = { currentStep: 0, studyLocation: 'Kigali', studyPopulation: 'Nurses' }
  const step = (label: RegExp) => STEPS.findIndex(s => label.test(s.label))

  it('PS-17: the Guided editor and its toolbar are not painted or reachable behind Document view', async () => {
    start({ currentStep: 6 }, [section('1.2', { content: 'Text.', status: 'Draft' })])
    open('?view=document'); await settle()
    const guided = document.querySelector('[data-guided-editor]')!
    expect(guided.className).toMatch(/\binvisible\b/)
    cleanup(); open(); await settle()
    expect(document.querySelector('[data-guided-editor]')!.className).not.toMatch(/\binvisible\b/)
  })

  it('PS-18 and PS-27: Full Document shows the location that was saved, the chosen papers and formatted text', async () => {
    server.literature = [{ id: 'l1', title: 'A chosen paper', authors: 'A', year: 2020, source: 'openalex', includedByStudent: true }]
    start(written, [section('1.2', { content: draft, status: 'Draft' })])
    open(`?step=${step(/Full Document/)}`); await settle()
    const main = within(document.querySelector('[data-full-document]') as HTMLElement)
    expect(main.getByText(/Study area: Kigali/)).toBeTruthy()
    expect(main.getByText(/Target population: Nurses/)).toBeTruthy()
    expect(main.getByText(/A chosen paper/)).toBeTruthy()
    expect(main.getByRole('heading', { name: 'Themes' })).toBeTruthy()
    expect(main.getByRole('table')).toBeTruthy()
    expect(main.queryByText(/\*\*Bold\*\*|###/)).toBeNull()
  })

  it('PS-18: opening an output step does not mark it Done, and Download counts drafted sections without calling them ready', async () => {
    start(written, [section('1.2', { content: draft, status: 'Draft' }), section('2.0')])
    open(`?step=${step(/^Download/)}`); await settle()
    expect(within(railRow(/References/)).queryByText('Done')).toBeNull()
    expect(screen.getByText('1 section drafted.')).toBeTruthy()
    expect(screen.queryByText(/ready\./)).toBeNull()
  })

  it('PS-18: an approved section that needs an alignment review is not counted as approved in the Guided list either', async () => {
    const aligned = { workflow: { state: 'NeedsAlignmentReview', dependsOn: [], awaitingOn: [] } }
    start({ currentStep: 6 }, [section('1.0'), section('1.2', { content: 'T.', status: 'Approved', ...aligned })])
    open(); await settle()
    expect(screen.getByText(/0\/2 approved · 1 needs alignment/)).toBeTruthy()
  })

  it('PS-14: the literature step leads to the search in a new tab, so the step stays open', async () => {
    start({ currentStep: 4 })
    open(); await settle()
    const link = screen.getByRole('link', { name: /Search for papers/ })
    expect(link.getAttribute('href')).toBe('/app/literature-search')
    expect(link.getAttribute('target')).toBe('_blank')
  })

  it('PS-18: the sidebar stops asking for a source once papers were chosen', async () => {
    start({ currentStep: 4 })
    open(); await settle()
    fireEvent.click(screen.getByRole('radio', { name: /My Documents/ })); await settle()
    expect(railRow(/Literature Gathering/).textContent).toMatch(/Add at least 1 source/)
    cleanup()
    server.literature = [{ id: 'l1', title: 'A chosen paper', authors: 'A', year: 2020, source: 'openalex', includedByStudent: true }]
    open(); await settle()
    expect(railRow(/Literature Gathering/).textContent).not.toMatch(/Add at least 1 source|Needs attention/)
  })

  it.each([[true, null], [false, 'Add at least 1 source']])('counts the papers the agent gathered only with design-first (%s)', async (designFirst, asks) => {
    server.designFirst = designFirst
    server.literature = [{ id: 'l1', title: 'A gathered paper', authors: 'A', year: 2020, source: 'openalex', includedByStudent: false }]
    // On a chapter-less step, which does not load the papers itself.
    start({ currentStep: 2, gatherMode: 'documents' })
    open(); await settle()
    const text = railRow(/Literature Gathering/).textContent ?? ''
    if (asks) expect(text).toContain(asks); else expect(text).not.toMatch(/Add at least 1 source|Needs attention/)
  })

  it('opens the section itself from Document view when the project is still on setup step 1', async () => {
    // As the agent leaves it: the step is 0 and nothing was confirmed, so the server would refuse a move past setup.
    start({ currentStep: 0, selectedTopic: null, gatherMode: 'documents' }, [section('1.2', { content: 'Text.', status: 'Draft' }), section('2.0', { content: 'More.', status: 'Draft' })])
    open('?view=document'); await settle()
    fireEvent.click(screen.getByRole('button', { name: /Open 2\.0.* in Guided/ })); await settle()
    expect(toast.error).not.toHaveBeenCalled()
    expect(railRow(/Literature Review/).getAttribute('aria-current')).toBe('step')
    expect(document.querySelector('[data-guided-editor]')!.className).not.toMatch(/\binvisible\b/)
  })

  it('PS-18: a location the student switched off is not listed as unfinished in Full Document', async () => {
    start({ ...written, studyLocation: '', studyPopulation: '', sectionContent: { 'location-enabled': 'false' } }, [section('1.2', { content: draft, status: 'Draft' })])
    open(`?step=${step(/Full Document/)}`); await settle()
    expect(within(document.querySelector('[data-full-document]') as HTMLElement).queryByText('Location')).toBeNull()
  })

  it('PS-28 and PS-30: every step renders without an update loop, and the methodology suggestion is asked for once', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    start({ ...written, currentStep: 3, confirmedMethodology: null, methodologyType: '' }, [section('1.2', { content: draft, status: 'Draft' })])
    open(); await settle(120)
    expect(server.suggestions).toBe(1)
    for (let i = 0; i < STEPS.length; i++) { cleanup(); open(`?step=${i}`); await settle(20) }
    cleanup(); open('?view=document'); await settle(120)
    expect(errors.mock.calls.filter(c => /Maximum update depth/.test(String(c[0])))).toEqual([])
    errors.mockRestore()
  }, 60_000)
})

describe('PS-11: confirming the methodology', () => {
  const unconfirmed = { currentStep: 3, confirmedMethodology: null, methodologyType: '' }

  it('sends one request and shows one message', async () => {
    start(unconfirmed)
    open(); await settle()
    fireEvent.click(screen.getAllByText('Quantitative').map(e => e.closest('[role=radio],button')).find(Boolean)!)
    await settle(120)
    expect(server.confirms).toHaveLength(1)
    expect(server.confirms[0]).toMatchObject({ methodologyType: 'Quantitative' })
    expect(toast.success).toHaveBeenCalledTimes(1)
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('sends one request for a double click', async () => {
    start(unconfirmed)
    open(); await settle()
    const el = screen.getAllByText('Quantitative').map(e => e.closest('[role=radio],button')).find(Boolean)!
    fireEvent.click(el); fireEvent.click(el)
    await settle(120)
    expect(server.confirms).toHaveLength(1)
  })

  it('still confirms once a choice saved before confirmation existed', async () => {
    start({ ...unconfirmed, methodologyType: 'Qualitative' })
    open(); await waitFor(() => expect(server.confirms).toHaveLength(1)); await settle()
    expect(server.confirms).toHaveLength(1)
  })
})
