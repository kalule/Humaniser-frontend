// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { FORMAT_STYLES } from '../../types/citation'
import { citationRecordInText, citationRecordReference, citationRecordReferenceHtml, type CitationMetadata } from './citationRecord'
import { HARVARD_VARIANTS } from './variants'

const rec: CitationMetadata = {
  title: 'Learning analytics & practice', authors: [{ firstName: 'Jane', middleInitial: 'A.', lastName: 'Smith' }, { firstName: 'Jan', middleInitial: '', lastName: 'van der Berg' }],
  itemType: 'journal', publicationYear: 2023, journalName: 'Journal of Testing', publisher: 'Example Press', doi: '10.1016/j.x.2023.001', url: null, volume: '12', issue: '3', pages: '45-67',
}
const textOf = (html: string) => new DOMParser().parseFromString(html, 'text/html').body.textContent!.replace(/\s+/g, ' ').trim()

// The first call per style loads its CSL processor, which outlasts the 5 s default in a full parallel run.
vi.setConfig({ testTimeout: 30000 })

describe('reference HTML', () => {
  it.each(FORMAT_STYLES)('%s: the rich form reads exactly like the plain form', style => {
    const html = citationRecordReferenceHtml(rec, style)!
    expect(html).toBeTruthy()
    expect(textOf(html)).toBe(citationRecordReference(rec, style)!.replace(/\s+/g, ' ').trim())
  })

  it('numbered styles keep the number and a space before the entry', () => {
    expect(textOf(citationRecordReferenceHtml(rec, 'ieee')!)).toMatch(/^\[1\] J\. A\. Smith/)
  })

  it('typed markup in a title is shown as text and never becomes an element', () => {
    const html = citationRecordReferenceHtml({ ...rec, title: 'Hello <img src=x onerror=alert(1)> <i onclick=bad()>world</i><script>alert(1)</script>' }, 'apa7')!
    const doc = new DOMParser().parseFromString(html, 'text/html')
    expect(doc.querySelectorAll('img, script').length).toBe(0)
    expect(Array.from(doc.body.querySelectorAll('*')).every(el => el.attributes.length === 0)).toBe(true)
    expect(textOf(html)).toContain('world') // typed markup shows as text, it is not interpreted
  })
})

describe('Harvard versions', () => {
  it.each(HARVARD_VARIANTS.map(v => v.id))('%s renders a reference and in-text citations for a journal article, a book and a web page', id => {
    const kinds: CitationMetadata[] = [rec, { ...rec, itemType: 'book', journalName: null, volume: null, issue: null, pages: null },
      { ...rec, itemType: 'website', journalName: null, volume: null, issue: null, pages: null, url: 'https://example.org/a', doi: null }]
    for (const k of kinds) {
      expect(citationRecordReference(k, 'harvard', id)).toContain('Smith')
      expect(citationRecordInText(k, 'harvard', id).parenthetical).toMatch(/Smith/)
    }
  })
  it('the versions differ from one another, and the default is Cite Them Right', () => {
    const outputs = new Set(HARVARD_VARIANTS.map(v => citationRecordReference(rec, 'harvard', v.id)))
    expect(outputs.size).toBeGreaterThan(3)
    expect(citationRecordReference(rec, 'harvard')).toBe(citationRecordReference(rec, 'harvard', 'cite-them-right'))
  })
  it('other styles ignore the Harvard version', () => {
    expect(citationRecordReference(rec, 'apa7', 'unisa')).toBe(citationRecordReference(rec, 'apa7'))
  })
})
