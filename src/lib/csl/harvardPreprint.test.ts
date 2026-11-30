import { describe, expect, it } from 'vitest'
import { citationRecordReference, type CitationMetadata } from './citationRecord'

const base: CitationMetadata = {
  title: 'A Performance Management System', authors: [{ firstName: 'Godfrey', middleInitial: '', lastName: 'Maake' }],
  itemType: 'journal', publicationYear: 2023, journalName: 'Southern African Business Review', publisher: 'UNISA Press',
  doi: '10.25159/1998-8125/13795', url: null, volume: null, issue: null, pages: null,
}

describe('Harvard [Preprint] label', () => {
  it('does not label a journal article that lacks volume and pages', () => {
    expect(citationRecordReference(base, 'harvard')).not.toContain('[Preprint]')
  })
  it('labels the same record once its Type is changed to Preprint', () => {
    expect(citationRecordReference({ ...base, itemType: 'preprint' }, 'harvard')).toContain('[Preprint]')
  })
  it('depends only on the current values: switching back removes the label', () => {
    const p = citationRecordReference({ ...base, itemType: 'preprint' }, 'harvard')
    expect(p).toContain('[Preprint]')
    expect(citationRecordReference({ ...base, itemType: 'journal' }, 'harvard')).not.toContain('[Preprint]')
  })
})

describe('HTML reference', () => {
  it('italicises the journal title', async () => {
    const { citationRecordReferenceHtml } = await import('./citationRecord')
    expect(citationRecordReferenceHtml(base, 'harvard')).toContain('<i>Southern African Business Review</i>')
  })
})
