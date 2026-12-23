// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DocumentSurface } from './DocumentSurface'

afterEach(cleanup)

const CONTENT = 'Leadership shapes performance (Dabone, 2024).\n\nSecond paragraph here.'

function surface(over: Partial<React.ComponentProps<typeof DocumentSurface>> = {}) {
  const props: React.ComponentProps<typeof DocumentSurface> = {
    sectionCode: '1.0',
    sectionTitle: 'Introduction',
    sectionDescription: 'Write a compelling introduction that contextualises the study and outlines its importance within the field.',
    content: CONTENT,
    status: 'Draft',
    wordCount: 0,
    isGenerating: false,
    isSaving: false,
    hasContent: true,
    citationStyle: 'apa7',
    literature: [],
    bibliography: null,
    onContentChange: vi.fn(),
    onSave: vi.fn(),
    onGenerate: vi.fn(),
    sectionWordLimit: 700,
    onRegenerate: vi.fn(),
    onApprove: vi.fn(),
    onOpenReferences: vi.fn(),
    ...over,
  }
  return { props, ...render(<DocumentSurface {...props} />) }
}

describe('DocumentSurface toolbar', () => {
  it('gives every toolbar button an accessible name, including undo and redo while unavailable', () => {
    surface()
    const toolbar = screen.getByRole('toolbar', { name: 'Text formatting' })
    const buttons = Array.from(toolbar.querySelectorAll('button'))
    expect(buttons.length).toBeGreaterThan(8)
    for (const b of buttons) expect(b.getAttribute('aria-label') ?? b.textContent, b.outerHTML).toBeTruthy()
    const undo = screen.getByRole('button', { name: 'Undo' })
    expect(undo.getAttribute('aria-disabled')).toBe('true')
    expect((undo as HTMLButtonElement).disabled).toBe(false)
    fireEvent.focus(undo)
    expect(screen.getByRole('tooltip').textContent).toBe('Undo (Ctrl+Z)')
  })

  it('marks formatting toggles with aria-pressed and names the citation control', () => {
    surface()
    for (const name of ['Bold', 'Italic', 'Underline', 'Strikethrough', 'Bullet List', 'Numbered List']) {
      expect(screen.getByRole('button', { name }).getAttribute('aria-pressed'), name).toBe('false')
    }
    const cite = screen.getByRole('button', { name: 'Cite: insert citation' })
    expect(cite.textContent).toBe('Cite')
  })

  it('opens the References drawer from the citation control with a plain click (keyboard Enter/Space)', () => {
    const { props } = surface()
    fireEvent.click(screen.getByRole('button', { name: 'Cite: insert citation' }))
    expect(props.onOpenReferences).toHaveBeenCalledTimes(1)
  })

  it('the text-style and More menus announce that they open menus', () => {
    surface()
    const textStyle = screen.getByRole('button', { name: 'Text style' })
    expect(textStyle.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(textStyle)
    expect(textStyle.getAttribute('aria-expanded')).toBe('true')
    fireEvent.keyDown(textStyle, { key: 'Escape' })
    expect(textStyle.getAttribute('aria-expanded')).toBe('false')
    const more = screen.getByRole('button', { name: 'More formatting' })
    expect(more.getAttribute('aria-haspopup')).toBe('menu')
  })
})

describe('DocumentSurface header', () => {
  it('shows the word count (with the target), References and History in the header, and the guidance in full', () => {
    const onOpenHistory = vi.fn()
    surface({ wordTarget: 700, onOpenHistory })
    expect(screen.getByTestId('word-count').textContent).toBe('8 / 700 words')
    fireEvent.click(screen.getByRole('button', { name: /History/ }))
    expect(onOpenHistory).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /References/ })).toBeTruthy()
    expect(screen.getByText(/importance within the field\.$/)).toBeTruthy()
  })

  it('collapses the guidance once the section is approved', () => {
    surface({ status: 'Approved', approvalState: 'approved' })
    expect(screen.getByRole('button', { name: 'Show guidance' }).getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText(/importance within the field\./)).toBeNull()
  })

  it('shows Approved as a status, not a button', () => {
    surface({ status: 'Approved', approvalState: 'approved' })
    expect(screen.queryByRole('button', { name: /Approved/ })).toBeNull()
    expect(screen.getAllByRole('status').some(el => el.textContent?.includes('Approved'))).toBe(true)
  })

  it('shows Edited since approval with Re-approve, which approves again', () => {
    const { props } = surface({ status: 'Approved', approvalState: 'edited_since_approval' })
    expect(screen.getAllByRole('status').some(el => el.textContent?.includes('Edited since approval'))).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: /Re-approve/ }))
    expect(props.onApprove).toHaveBeenCalledTimes(1)
  })

  it('Rewrite is a keyboard-operable button', () => {
    const { props } = surface()
    fireEvent.click(screen.getByRole('button', { name: /Rewrite/ }))
    expect(props.onRegenerate).toHaveBeenCalledTimes(1)
  })

  it('shows the save status in a live region, with Retry when the save failed', () => {
    const onRetrySave = vi.fn()
    surface({ saveStatus: 'failed', onRetrySave })
    const region = screen.getAllByRole('status').find(el => el.getAttribute('data-save-status'))!
    expect(region.getAttribute('aria-live')).toBe('polite')
    expect(region.textContent).toContain('Not saved')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onRetrySave).toHaveBeenCalled()
  })

  it('has one scroll area: the card and the editor body do not scroll on their own', () => {
    const { container } = surface()
    expect(container.querySelector('.doc-editor-scroll')).toBeTruthy()
    expect(container.querySelector('.doc-toolbar-sticky')).toBeTruthy()
    // The toolbar is a direct child of the card, so it can stick to the top of the page's scroll area.
    expect(container.querySelector('.doc-page-surface > .doc-toolbar-sticky')).toBeTruthy()
  })
})

describe('DocumentSurface editor content', () => {
  it('renders the section text, with its formatting and citation, in the editor', () => {
    const { container } = surface({ content: 'Plain **bold** and _italic_ text (Dabone, 2024).' })
    const editor = container.querySelector('.ProseMirror')!
    expect(editor.querySelector('strong')?.textContent).toBe('bold')
    expect(editor.querySelector('em')?.textContent).toBe('italic')
    expect(editor.textContent).toContain('(Dabone, 2024)')
  })
})

describe('two papers by one author in one year (PS-02)', () => {
  it('opens the paper the section\'s reference list names, with no ambiguity warning', async () => {
    const paper = (id: string) => ({ id, title: `Title ${id}`, authors: 'Marc Dabone', year: 2024, doi: `10.1/${id}`,
      harvardCitation: '', apaCitation: '', source: 'OpenAlex', includedByStudent: true, citationCount: 0, citedInSections: [] })
    const { container } = surface({
      literature: [paper('other'), paper('listed')],
      content: "Leadership shapes performance (Dabone, 2024).\n\n### References (1)\n\n1. Dabone, M. (2024) 'Title listed', *J*. Available at: https://doi.org/10.1/listed",
    })
    fireEvent.click(container.querySelector('[data-citation-inner="Dabone, 2024"]')!)
    expect(await screen.findByText('Title listed')).toBeTruthy()
    expect(screen.queryByText('Ambiguous')).toBeNull()
  })
})
