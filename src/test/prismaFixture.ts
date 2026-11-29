import type { PrismaBoxData, PrismaFlowData } from '../types/prisma'

// A PRISMA flow shaped exactly like the server's response (Prisma2020.cs), for tests. The numbers are the server's; tests assert the
// UI prints them unchanged and never derives one from another.

const box = (id: string, label: string, count: number | null, breakdown: PrismaBoxData['breakdown'] = [], extra: Partial<PrismaBoxData> = {}): PrismaBoxData => ({
  id, branch: id.startsWith('other') ? 'other' : 'main', phase: 'Screening', sourceStage: 'screening-ta', label, count, breakdown, ...extra,
})

export function prismaFlowFixture(overrides: Partial<PrismaFlowData> = {}, options: { other?: boolean; notReached?: boolean } = {}): PrismaFlowData {
  const reached = (n: number) => (options.notReached ? null : n)
  const main: PrismaBoxData[] = [
    box('identified', 'Records identified from databases and registers', 100,
      [{ key: 'PubMed', label: 'PubMed', count: 61 }, { key: 'OpenAlex', label: 'OpenAlex', count: 39 }, { key: 'Scopus', label: 'Scopus', count: 0 }],
      { phase: 'Identification', sourceStage: 'fetch-papers' }),
    box('removed', 'Records removed before screening', 15, [
      { key: 'duplicate-identifier', label: 'Duplicates (DOI, PubMed or OpenAlex id)', count: 8 },
      { key: 'duplicate-title', label: 'Duplicates (title match)', count: 2 },
      { key: 'automation-date', label: 'Marked ineligible by automation: Date filter', count: 5 },
    ], { phase: 'Identification', sourceStage: 'dedup' }),
    box('screened', 'Records screened', 85, [{ key: 'pending', label: 'Not yet screened', count: 0 }].filter(l => l.count > 0)),
    box('excluded', 'Records excluded', 69),
    box('sought', 'Reports sought for retrieval', 16, [], { sourceStage: 'screening-ft' }),
    box('notRetrieved', 'Reports not retrieved', reached(3), [], { sourceStage: 'screening-ft' }),
    box('assessed', 'Reports assessed for eligibility', reached(13), [], { sourceStage: 'screening-ft' }),
    box('reportsExcluded', 'Reports excluded', reached(8), [
      { key: 'criterion:pop', label: 'Wrong population (Adults)', count: 6 },
      { key: 'wrong-publication-type', label: 'Wrong publication type', count: 2 },
    ], { sourceStage: 'screening-ft' }),
  ]
  const other: PrismaBoxData[] = options.other ? [
    box('otherIdentified', 'Records identified from other methods', 14, [{ key: 'Citation searching', label: 'Citation searching', count: 14 }], { phase: 'Identification', sourceStage: 'fetch-papers' }),
    box('otherRemoved', 'Records removed before screening', 2, [{ key: 'automation-date', label: 'Marked ineligible by automation: Date filter', count: 2 }], { phase: 'Identification', sourceStage: 'dedup' }),
    box('otherScreened', 'Records screened', 12),
    box('otherExcluded', 'Records excluded', 10),
    box('otherSought', 'Reports sought for retrieval', 2, [], { sourceStage: 'screening-ft' }),
    box('otherNotRetrieved', 'Reports not retrieved', 0, [], { sourceStage: 'screening-ft' }),
    box('otherAssessed', 'Reports assessed for eligibility', 2, [], { sourceStage: 'screening-ft' }),
    box('otherReportsExcluded', 'Reports excluded', 0, [], { sourceStage: 'screening-ft' }),
  ] : []
  const included = box('included', 'Studies included in review', reached(options.other ? 7 : 5),
    options.other ? [{ key: 'databases', label: 'From databases and registers', count: 5 }, { key: 'otherMethods', label: 'From other methods', count: 2 }] : [],
    { phase: 'Included', sourceStage: 'screening-ft', studies: options.notReached ? null : options.other ? 6 : 4 })

  return {
    retrieved: 100, retrievedBySource: { PubMed: 61, OpenAlex: 39 }, duplicatesRemovedByDoi: 8, duplicatesRemovedByTitle: 2,
    excludedWithoutAbstract: 0, excludedByPublicationDate: 5, excludedByCitationThreshold: 0, readyForScreening: 85,
    titleAbstractScreened: 85, titleAbstractIncluded: 16, titleAbstractExcluded: 69, titleAbstractNeedsManualReview: 0,
    titleAbstractPending: 0, fullTextAssessed: 16, fullTextIncluded: 5, fullTextExcluded: 8, fullTextNeedsManualReview: 0,
    fullTextPending: 0, fullTextNeedsPdf: 0, fullTextNotRetrieved: 3, includedStudies: 4, countsSource: 'ledger',
    boxes: [...main, ...other, included],
    exclusionReasons: [{ key: 'criterion:pop', label: 'Wrong population (Adults)', count: 6 }, { key: 'wrong-publication-type', label: 'Wrong publication type', count: 2 }],
    searchLog: [
      { source: 'PubMed', method: 'Database', runs: 2, hitsReturned: 70, recordsAdded: 61, capped: false, cap: 150, failedRuns: 0, lastError: null, firstRanAt: null, lastRanAt: '2026-11-20T10:00:00Z' },
      { source: 'Scopus', method: 'Database', runs: 2, hitsReturned: 0, recordsAdded: 0, capped: false, cap: 150, failedRuns: 2, lastError: 'HttpRequestException: 503', firstRanAt: null, lastRanAt: '2026-11-20T10:00:00Z' },
    ],
    issues: [],
    reconciled: true,
    complete: true,
    hasOtherMethods: !!options.other,
    searchLogIncomplete: false,
    computedAt: '2026-11-29T10:00:00Z',
    ...overrides,
  }
}
