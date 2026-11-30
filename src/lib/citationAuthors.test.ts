import { describe, expect, it } from 'vitest'
import { parseAuthorName } from './citationImport'

describe('parseAuthorName particles', () => {
  it('keeps particles with the surname without a comma', () => {
    expect(parseAuthorName('Jan van der Berg')).toEqual({ firstName: 'Jan', middleInitial: '', lastName: 'van der Berg' })
    expect(parseAuthorName('Maria de la Cruz')).toMatchObject({ firstName: 'Maria', lastName: 'de la Cruz' })
  })
  it('handles the comma form and plain names', () => {
    expect(parseAuthorName('van der Berg, Jan P.')).toEqual({ firstName: 'Jan', middleInitial: 'P.', lastName: 'van der Berg' })
    expect(parseAuthorName('Jane A. Smith')).toEqual({ firstName: 'Jane', middleInitial: 'A.', lastName: 'Smith' })
  })
})
