// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Editor } from '@tiptap/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// PS-01, the page's half: what the student types must reach the server exactly, and a finished save must not put
// older text back into the editor. The API client is replaced; the page, the store and the editor are real.
const saved = vi.hoisted(() => ({ calls: [] as { code: string; content: string }[], hold: null as Promise<void> | null }))
vi.mock('../../api/client', () => {
  const ok = (data: unknown) => Promise.resolve({ data: { success: true, data } })
  const client = {
    get: () => ok([]), post: () => ok([]), put: () => ok({}), delete: () => ok({}),
    patch: async (url: string, body: { content: string }, config?: { params?: { code: string } }) => {
      if (!url.endsWith('/sections')) return ok({})
      const code = config!.params!.code
      saved.calls.push({ code, content: body.content })
      if (saved.hold) await saved.hold
      return ok(section(code, body.content))
    },
  }
  return { default: client, client }
})

const { ChapterWriterView } = await import('./ResearchAgentPage')
const { useResearchStore } = await import('../../store/researchStore')

function section(code: string, content: string) {
  return { id: code, code, title: code, content, status: 'Edited', wordCount: 0, displayOrder: 1 }
}
const project = { id: 'p1', title: 'T', documentMode: 'THESIS', documentType: 'Proposal', citationStyle: 'harvard', sectionContent: {}, generatorMode: 'GENERATOR' }

const editor = () => (document.querySelector('.ProseMirror') as unknown as { editor: Editor }).editor
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
async function type(text: string) {
  for (const key of text) {
    act(() => { const { view } = editor(); view.dispatch(view.state.tr.insertText(key)) })
    await wait(20)
  }
}
const view = (code: string) => <MemoryRouter><ChapterWriterView project={project as never} externalCode={code} /></MemoryRouter>

beforeEach(() => {
  vi.useFakeTimers()
  saved.calls = []; saved.hold = null
  useResearchStore.setState({
    projects: [project], sections: { p1: [section('1.2', 'Start.'), section('3.1', 'Other.')] },
    initSections: async () => {}, loadSections: async () => {}, syncProject: async () => {},
  } as never)
})
afterEach(() => { cleanup(); vi.useRealTimers() })

const caretToEnd = () => act(() => { editor().commands.setTextSelection(editor().state.doc.content.size - 1) })

describe('saving what was typed (PS-01)', () => {
  it('sends the whole phrase once, last letter included, and leaves the editor as typed', async () => {
    render(view('1.2')); await wait(50)
    caretToEnd(); await type(' alpha beta gamma')
    await wait(6000)
    expect(saved.calls).toEqual([{ code: '1.2', content: 'Start. alpha beta gamma' }])
    expect(editor().state.doc.textContent).toBe('Start. alpha beta gamma')
  })

  it('saves a single edit, such as clearing the section', async () => {
    render(view('1.2')); await wait(50)
    act(() => { editor().commands.clearContent(true) })
    await wait(6000)
    expect(saved.calls).toEqual([{ code: '1.2', content: '' }])
  })

  it('keeps text typed while a save is still running, and saves it next', async () => {
    let finish!: () => void
    saved.hold = new Promise<void>(r => { finish = r })
    render(view('1.2')); await wait(50)
    caretToEnd(); await type(' alpha'); await wait(1000)
    expect(saved.calls).toHaveLength(1)
    await type(' beta')
    saved.hold = null
    await act(async () => { finish(); await Promise.resolve() })
    await wait(20)
    expect(editor().state.doc.textContent).toBe('Start. alpha beta')
    await wait(6000)
    expect(saved.calls.at(-1)).toEqual({ code: '1.2', content: 'Start. alpha beta' })
    expect(editor().state.doc.textContent).toBe('Start. alpha beta')
  })

  // PS-29: the save waited for its timer after the page had closed, so opening the project again within it showed the old text.
  it('saves a section cleared just before leaving the page at once, and only once', async () => {
    const { unmount } = render(view('1.2')); await wait(50)
    act(() => { editor().commands.clearContent(true) })
    await wait(20)
    unmount(); await act(async () => { await Promise.resolve() })
    expect(saved.calls).toEqual([{ code: '1.2', content: '' }])
    await wait(6000)
    expect(saved.calls).toHaveLength(1)
  })

  it('never writes an unsaved edit over text that replaced it', async () => {
    const { unmount } = render(view('1.2')); await wait(50)
    act(() => { editor().commands.clearContent(true) })
    await wait(20)
    act(() => { useResearchStore.setState({ sections: { p1: [section('1.2', 'A new draft.'), section('3.1', 'Other.')] } } as never) })
    unmount(); await act(async () => { await Promise.resolve() })
    expect(saved.calls).toEqual([])
  })

  it('sends nothing on leaving when everything is saved', async () => {
    const { unmount } = render(view('1.2')); await wait(50)
    act(() => { editor().commands.clearContent(true) })
    await wait(6000)
    unmount(); await wait(6000)
    expect(saved.calls).toHaveLength(1)
  })

  it('saves an edit made just before switching section, to the section it was made in', async () => {
    const { rerender } = render(view('1.2')); await wait(50)
    act(() => { editor().commands.clearContent(true) })
    await wait(100)
    rerender(view('3.1')); await wait(6000)
    expect(editor().state.doc.textContent).toBe('Other.')
    expect(saved.calls).toEqual([{ code: '1.2', content: '' }])
  })
})
