import type { Draft } from './citationChecks'

/** One DOI for both the input placeholder and the sample reference, so they can never disagree. */
export const EXAMPLE_DOI = '10.1000/example.2023.001'

export const EXAMPLE_DRAFT: Draft = {
  itemType: 'journal', title: 'Learning analytics and student engagement in higher education', publicationYear: 2023,
  authors: [{ firstName: 'Jane', middleInitial: 'A.', lastName: 'Smith' }, { firstName: 'Thabo', middleInitial: '', lastName: 'Nkosi' }],
  journalName: 'Journal of Educational Research', volume: '12', issue: '3', pages: '45–67', doi: EXAMPLE_DOI, url: null, publisher: null,
}
