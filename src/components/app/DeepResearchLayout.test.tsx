import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { EvidenceSource } from '../../api/deepResearch'
import { DeepResearchResults, SourceDetail } from './DeepResearchResults'
import { SourceList } from './SourceList'
import { CitationMarker, CitationPreview, ClampedTitle, StrengthMeter } from './deepResearchParts'
import { currentSection, dedupeByDoi, findGroup, mergeSourceRows, previewQuote, savableSources, sourceStrength, strengthLevel } from '../../lib/deepResearchView'
import { referenceQuestions, referenceReport, referenceRows, referenceSession } from '../../test/deepResearchReferenceFixture'

const row = (over: Partial<EvidenceSource>): EvidenceSource => ({ ...referenceRows[0], ...over })

describe('the question is shown in full, and only an extreme one is clamped with "show more"', () => {
  const medium = 'Does generative AI tool usage influence academic writing Self-Efficacy among postgraduate students at selected public universities in Gauteng'
  const long = `${medium}, and does that influence differ between full-time and part-time students, between disciplines, and across the first and final years of study?`
  it('shows a normal-length question in full', () => {
    const html = renderToStaticMarkup(<ClampedTitle text={medium} />)
    expect(html).not.toContain('line-clamp-2')
    expect(html).toContain(medium)
  })
  it('clamps an extreme question and offers the rest', () => {
    const html = renderToStaticMarkup(<ClampedTitle text={long} />)
    expect(html).toContain('line-clamp-2')
    expect(html).toContain('Show more')
    expect(html).toContain(long)
  })
  it('leaves a short one alone', () => {
    const html = renderToStaticMarkup(<ClampedTitle text="Does sleep affect exam scores?" />)
    expect(html).not.toContain('line-clamp-2')
    expect(html).not.toContain('Show more')
  })
})

describe('the one source list', () => {
  const groups = dedupeByDoi(mergeSourceRows(referenceRows))
  const numbers = new Map([['c1', 1], ['x1', 2]])
  const list = (variant: 'compact' | 'full', ids: string[], extra = {}) =>
    renderToStaticMarkup(<SourceList items={ids.map(id => findGroup(groups, id)!)} numbers={numbers} variant={variant} idPrefix="t" {...extra} />)

  it('a compact row is the number, title, year and venue, with the quote only when there is one', () => {
    const html = list('compact', ['c1', 'n1'])
    expect(html).toContain('[1]')
    expect(html).toContain('Paper c1')
    expect(html).toContain('2020 · Journal of Tests')
    expect(html).toContain('Quote from c1')
    expect(html.match(/&ldquo;|“/g)).toHaveLength(1)          // n1 has no quote, so it is a single line
  })
  it('shows a label only for an exception, never a green "Supports" on a plain source', () => {
    expect(list('compact', ['c1'])).not.toMatch(/Supports|Contradicts|No effect|Abstract only/)
    expect(list('compact', ['x1'])).toContain('Contradicts')
    expect(list('compact', ['n1'])).toContain('No effect')
    expect(list('compact', ['a1'])).toContain('Abstract only')
  })
  it('a full row adds authors and the DOI link', () => {
    const html = list('full', ['c1'])
    expect(html).toContain('Author, A. (2020)')
    expect(html).toContain('https://doi.org/10.1/c1')
  })
  it('keeps a long quote whole, collapsed to two lines with a way to read the rest', () => {
    const longQuote = 'A very long quotation. '.repeat(20).trim()
    const [g] = mergeSourceRows([row({ id: 'lq', quote: longQuote })])
    const html = renderToStaticMarkup(<SourceList items={[g]} numbers={new Map()} variant="full" idPrefix="t" />)
    expect(html).toContain(longQuote)
    expect(html).toContain('line-clamp-2')
    expect(html).toContain('Show more')
  })
  it('marks the source a citation chip opened', () => {
    expect(list('full', ['c1', 'x1'], { highlightId: 'x1' })).toMatch(/id="t-x1"[^>]*aria-current="true"/)
  })
  it('the drawer’s rows add a Cite button and Details', () => {
    const html = list('full', ['c1'], { actions: { isAdded: () => false, busyId: null, onCite: () => {}, renderDetail: () => null } })
    expect(html).toMatch(/> ?Cite</)
    expect(html).toContain('>Details<')
  })
})

describe('the verification card (opened from a source in the drawer)', () => {
  const [src] = mergeSourceRows([row({ id: 'z', quote: 'A passage.', doi: '10.1/z' })])
  const card = renderToStaticMarkup(<SourceDetail source={src} questions={referenceQuestions} busy={false} added={false} onAdd={() => {}} onUse={() => {}} onExclude={() => {}} onRestore={() => {}} />)
  it('shows the DOI, the record checks (metadata, retraction), the quote and where it is used', () => {
    expect(card).toContain('DOI resolves')
    expect(card).toContain('Metadata matches')
    expect(card).toContain('Not retracted')
    expect(card).toContain('A passage.')
    expect(card).toContain('https://doi.org/10.1/z')
    expect(card).toContain('Why it is here')
    expect(card).toContain('Used for')
  })
  it('is not on the page until something is opened', () => {
    const html = renderToStaticMarkup(
      <DeepResearchResults session={referenceSession()} rows={referenceRows} busyId={null} addedIds={new Set()} onDecide={async () => {}} onAdd={async () => {}} onUse={() => {}}
        onExport={() => {}} exporting={false} onFollowUp={() => {}} onNew={() => {}} report={referenceReport} />,
    )
    expect(html).not.toContain('Why it is here')
    expect(html).not.toContain('Supporting quote')
  })
  it('opens from a citation chip: the chip is a named button with a pressed state', () => {
    const html = renderToStaticMarkup(<CitationMarker n={1} title="Shared source" quote={null} selected={false} onOpen={() => {}} />)
    expect(html).toMatch(/<button[^>]*aria-pressed="false"[^>]*aria-label="Source 1: Shared source\. Open its checks and supporting quote"/)
  })
})

describe('helpers the page still uses', () => {
  it('knows the section a reader is in: the last heading that has reached the reading line', () => {
    const tops = [{ id: 'a', top: -300 }, { id: 'b', top: 40 }, { id: 'c', top: 600 }]
    expect(currentSection(tops, 140)).toBe('b')
    expect(currentSection([{ id: 'a', top: 400 }, { id: 'b', top: 900 }], 140)).toBe('a')
    expect(currentSection([], 140)).toBeNull()
  })
  it('a citation preview shows the title and the quote, or says there is none', () => {
    const p = renderToStaticMarkup(<CitationPreview id="t" title="Shared source" quote="Usability is the ease of use of a system." />)
    expect(p).toContain('role="tooltip"'); expect(p).toContain('Shared source'); expect(p).toContain('Usability is the ease')
    expect(renderToStaticMarkup(<CitationPreview id="t" title="X" quote={null} />)).toContain('No supporting sentence was kept')
    expect(previewQuote(mergeSourceRows(referenceRows)[0])).toContain('Quote from c1')
  })
  it('counts the sources it would save: accepted, verified, not yet saved', () => {
    const groups = dedupeByDoi(mergeSourceRows([row({ id: 'a' }), row({ id: 'u', verification: 'Unverifiable' }), row({ id: 'r', decision: 'Rejected' })]))
    expect(savableSources(groups, new Set()).map(g => g.id)).toEqual(['a'])
    expect(savableSources(groups, new Set(['a']))).toEqual([])
  })
  it('strength levels and the meter', () => {
    expect(['Strong', 'Moderate', 'Weak', 'Insufficient', 'Conflicting', ''].map(x => strengthLevel(x).level)).toEqual([4, 3, 2, 1, 2, 0])
    expect(renderToStaticMarkup(<StrengthMeter strength="Weak" />)).toContain('Limited evidence')
    expect(sourceStrength(mergeSourceRows([row({ id: 'p' })])[0])).toBe('Moderate')
  })
})

describe('text meets WCAG AA contrast', () => {
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
  it.each([
    ['slate-600 on white', '#475569', '#ffffff'], ['purple-deep on purple-tint', '#4c1d95', '#ede9fe'],
    ['white on purple', '#ffffff', '#7c3aed'], ['amber-800 on white', '#92400e', '#ffffff'], ['sky-800 on white', '#075985', '#ffffff'], ['red-800 on white', '#991b1b', '#ffffff'],
  ])('%s is at least 4.5:1', (_n, fg, bg) => expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5))
  it('uses no caption text below 12px and no slate-400 text', () => {
    const html = renderToStaticMarkup(
      <DeepResearchResults session={referenceSession()} rows={referenceRows} busyId={null} addedIds={new Set()} onDecide={async () => {}} onAdd={async () => {}} onUse={() => {}}
        onExport={() => {}} exporting={false} onFollowUp={() => {}} onNew={() => {}} report={referenceReport} initialDrawerOpen />,
    )
    expect(html).not.toContain('text-[11px]')
    expect(html).not.toContain('text-slate-400')
  })
})
