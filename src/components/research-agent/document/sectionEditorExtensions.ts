import StarterKit from '@tiptap/starter-kit'
import TextAlign from '@tiptap/extension-text-align'
import TiptapImage from '@tiptap/extension-image'
import { TableKit } from '@tiptap/extension-table'
import { Markdown } from 'tiptap-markdown'

/**
 * The content-shaping extensions of Guided's editor (DocumentSurface), so a section edited in
 * Document mode is stored as exactly the same markdown. Keep in step with DocumentSurface's
 * useEditor: base64 images must survive the markdown re-parse, GFM tables need TableKit, and
 * markdown is serialised with html: false and breaks: true.
 */
export function sectionEditorExtensions() {
  return [
    StarterKit,
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    TiptapImage.configure({ allowBase64: true }),
    TableKit.configure({ table: { resizable: false } }),
    Markdown.configure({ html: false, breaks: true, transformCopiedText: false }),
  ]
}

/**
 * Guided drops leading heading lines before loading a section (the section heading is shown by
 * the page, not stored as body text). Same rule, so both editors start from the same body.
 */
export function stripLeadingHeadingLines(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  let i = 0
  while (i < lines.length) {
    if (lines[i].trimStart().startsWith('#')) {
      i++
      while (i < lines.length && lines[i].trim() === '') i++
    } else break
  }
  return lines.slice(i).join('\n').replace(/^\n+/, '')
}

/**
 * A proposal section often opens with its own title as a plain line ("5.5 Sample Size", "**1.2 Background**"). The page
 * already heads the section, so the line repeats it, and in the compact layout brings the number back. Same rule as the
 * backend's ProposalLayouts.StripTitleLine: a first line that is a sentence is kept.
 */
export function isTitleLine(line: string, code: string, title: string): boolean {
  let text = line.trim().replace(/^#+/, '').trim()
  text = text.replace(/^(\*\*|__)(.*)\1$/, '$2').trim().replace(/:+$/, '').trim()
  if (!text || text.length > 90 || text.endsWith('.')) return false
  if (text.toLowerCase() === title.trim().toLowerCase()) return true
  if (!text.toLowerCase().startsWith(`${code.toLowerCase()} `)) return false
  return text.slice(code.length + 1).split(' ').filter(Boolean).length <= 10
}

export function stripTitleLine(text: string, code: string, title: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  let i = 0
  while (i < lines.length && lines[i].trim() === '') i++
  if (i === lines.length || !isTitleLine(lines[i], code, title)) return text
  i++
  while (i < lines.length && lines[i].trim() === '') i++
  return lines.slice(i).join('\n')
}
