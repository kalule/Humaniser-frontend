// @vitest-environment jsdom
import { StrictMode, useState } from 'react'
import { act, cleanup, render } from '@testing-library/react'
import type { Editor } from '@tiptap/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DocumentSurface } from './DocumentSurface'

// PS-01: the page hands every emitted change straight back as the `content` prop. The editor used to read its own
// text as new content, re-parse it, and drop the space just typed ("alpha beta gamma" was saved as "alphabetagamma").
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { cleanup(); vi.useRealTimers() })

const PHRASE = 'alpha beta gamma'

function props(over: Partial<React.ComponentProps<typeof DocumentSurface>>): React.ComponentProps<typeof DocumentSurface> {
  return {
    sectionCode: '1.2', sectionTitle: 'Background', sectionDescription: 'Describe the background.', content: '',
    status: 'Draft', wordCount: 0, isGenerating: false, isSaving: false, hasContent: true, citationStyle: 'harvard',
    literature: [], bibliography: null, onContentChange: vi.fn(), onSave: vi.fn(), onGenerate: vi.fn(),
    sectionWordLimit: 700, onRegenerate: vi.fn(), onApprove: vi.fn(), onOpenReferences: vi.fn(), ...over,
  }
}

const page = { sections: {} as Record<string, string>, open: (_code: string) => {}, load: (_code: string, _text: string) => {} }
const onSave = vi.fn()

/** The page's wiring: one surface per section, `content` derived from state, changes written back to that state. */
function Page({ initial, start = '1.2' }: { initial: Record<string, string>; start?: string }) {
  const [sections, setSections] = useState(initial)
  const [code, setCode] = useState(start)
  page.sections = sections
  page.open = setCode
  page.load = (c, text) => setSections(s => ({ ...s, [c]: text }))
  return <DocumentSurface key={code} {...props({
    sectionCode: code, content: sections[code], onSave,
    onContentChange: text => setSections(s => ({ ...s, [code]: text })),
  })} />
}

const editor = () => (document.querySelector('.ProseMirror') as unknown as { editor: Editor }).editor
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(20) })

/** One transaction per key at the caret, as the browser does it, with a render between keys. */
async function type(text: string) {
  for (const key of text) {
    act(() => { const { view } = editor(); view.dispatch(view.state.tr.insertText(key)) })
    await settle()
  }
}
const caretToEnd = () => act(() => { editor().commands.setTextSelection(editor().state.doc.content.size - 1) })

describe('typing in the Guided editor (PS-01)', () => {
  it.each([['', false], ['', true], ['Loaded text. ', false], ['Loaded text. ', true]])(
    'keeps every typed space (loaded text %j, StrictMode %s)', async (loaded, strict) => {
      render(strict ? <StrictMode><Page initial={{ '1.2': '' }} /></StrictMode> : <Page initial={{ '1.2': '' }} />)
      await settle()
      // The section's text arrives after the editor exists, so the sync effect has pushed content once.
      if (loaded) { act(() => page.load('1.2', loaded + 'End')); await settle() }
      caretToEnd()
      await type((loaded ? ' ' : '') + PHRASE)
      expect(page.sections['1.2']).toBe(loaded ? `${loaded}End ${PHRASE}` : PHRASE)
      expect(editor().state.doc.textContent).toBe(page.sections['1.2'])
    })

  it('keeps a space typed as the very first key after a section loads', async () => {
    render(<Page initial={{ '1.2': '' }} />)
    await settle()
    act(() => page.load('1.2', 'Loaded text.'))
    await settle()
    caretToEnd()
    await type(' ')
    expect(editor().state.doc.textContent).toBe('Loaded text. ')
    expect(editor().state.selection.from).toBe(editor().state.doc.content.size - 1)
  })

  it('keeps the caret in place when typing in the middle of a sentence', async () => {
    render(<Page initial={{ '1.2': 'One three.' }} />)
    await settle()
    act(() => { editor().commands.setTextSelection(5) })
    await type('two ')
    expect(page.sections['1.2']).toBe('One two three.')
  })

  it.each([false, true])('switching sections shows each section its own text and keeps both edits (StrictMode %s)', async strict => {
    const ui = <Page initial={{ '1.2': 'First.', '3.1': 'Second.' }} />
    render(strict ? <StrictMode>{ui}</StrictMode> : ui)
    await settle(); caretToEnd(); await type(' a b')
    act(() => page.open('3.1')); await settle()
    expect(editor().state.doc.textContent).toBe('Second.')
    caretToEnd(); await type(' c d')
    act(() => page.open('1.2')); await settle()
    expect(editor().state.doc.textContent).toBe('First. a b')
    expect(page.sections).toEqual({ '1.2': 'First. a b', '3.1': 'Second. c d' })
  })

  it('still replaces the text when new content arrives, including text typed earlier', async () => {
    render(<Page initial={{ '1.2': 'Old.' }} />)
    await settle(); caretToEnd(); await type(' x')
    act(() => page.load('1.2', 'A new draft.')); await settle()
    expect(editor().state.doc.textContent).toBe('A new draft.')
    act(() => page.load('1.2', 'Old. x')); await settle()
    expect(editor().state.doc.textContent).toBe('Old. x')
  })

  it('saves exactly the text on screen, including the last key and a single edit', async () => {
    onSave.mockClear()
    render(<Page initial={{ '1.2': '' }} />)
    await settle()
    await type(PHRASE)
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith(PHRASE)
    act(() => { editor().commands.clearContent(true) })
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(onSave).toHaveBeenLastCalledWith('')
  })
})
