import { describe, expect, it } from 'vitest'
import {
  activeFilters, activeSegment, counters, DEFAULT_VIEW, pickSample, SEGMENTS, segmentCount, exclusionsCsv, filterKey, isFiltered, orderExcludeReasons, rangeBetween, readView, toQuery, writeView,
} from './literatureReviewScreening'

describe('screening view in the URL', () => {
  it('round-trips every filter and keeps the other keys of the page', () => {
    const view = { ...DEFAULT_VIEW, state: 'Included' as const, search: 'citation', yearFrom: 2019, yearTo: 2024, database: 'openalex', hasAbstract: false, verdict: 'Uncertain' as const, sort: 'citations' as const, page: 3 }
    const params = writeView(new URLSearchParams('step=screen'), view)
    expect(params.get('step')).toBe('screen')
    expect(readView(params)).toEqual(view)
  })

  it('leaves defaults out, so a plain link stays plain', () => {
    expect(writeView(new URLSearchParams('step=screen&q=old&page=4'), DEFAULT_VIEW).toString()).toBe('step=screen')
  })

  it('falls back to the default for malformed or unknown values', () => {
    expect(readView(new URLSearchParams('state=Bogus&sort=newest&verdict=Maybe&from=20&to=abcd&page=-2&abstract=perhaps'))).toEqual(DEFAULT_VIEW)
  })

  it('stores the trimmed search', () => {
    expect(writeView(new URLSearchParams(), { ...DEFAULT_VIEW, search: '  ai  ' }).get('q')).toBe('ai')
  })
})

describe('the server query', () => {
  it('sends only what narrows the list', () => {
    expect(toQuery(DEFAULT_VIEW, 25)).toEqual({ page: 1, pageSize: 25 })
    expect(toQuery({ ...DEFAULT_VIEW, search: ' x ', hasAbstract: false, sort: 'year' }, 25)).toEqual({ page: 1, pageSize: 25, search: 'x', hasAbstract: false, sort: 'year' })
  })

  it('treats sort and page as not filtering, and keys selection on the filters and tab only', () => {
    expect(isFiltered({ ...DEFAULT_VIEW, sort: 'title', page: 5 })).toBe(false)
    expect(isFiltered({ ...DEFAULT_VIEW, hasAbstract: false })).toBe(true)
    expect(filterKey({ ...DEFAULT_VIEW, page: 2, sort: 'year' })).toBe(filterKey(DEFAULT_VIEW))
    expect(filterKey({ ...DEFAULT_VIEW, search: 'AI ' })).toBe(filterKey({ ...DEFAULT_VIEW, search: 'ai' }))
    expect(filterKey({ ...DEFAULT_VIEW, state: 'Included' })).not.toBe(filterKey(DEFAULT_VIEW))
  })
})

describe('shift-click ranges', () => {
  const order = ['a', 'b', 'c', 'd', 'e']
  it('covers both ends in either direction', () => {
    expect(rangeBetween(order, 'b', 'd')).toEqual(['b', 'c', 'd'])
    expect(rangeBetween(order, 'd', 'b')).toEqual(['b', 'c', 'd'])
    expect(rangeBetween(order, 'c', 'c')).toEqual(['c'])
  })
  it('is empty when the anchor is not on this page', () => {
    expect(rangeBetween(order, 'z', 'b')).toEqual([])
  })
})

describe('decision counters', () => {
  it('group the states the way the reviewer reads them', () => {
    expect(counters({ Included: 5, AwaitingFullText: 2, Excluded: 3, NotRelevant: 4, PotentiallyRelevant: 1, UnableToAssess: 6, NotScreened: 7, Suggested: 9 }))
      .toEqual({ included: 5, needsFullText: 2, excluded: 7, undecided: 7, notScreened: 7, suggested: 9 })
    expect(counters({})).toEqual({ included: 0, needsFullText: 0, excluded: 0, undecided: 0, notScreened: 0, suggested: 0 })
  })
})

describe('excluded records CSV', () => {
  it('quotes every field, escapes quotes and neutralises spreadsheet formulas', () => {
    const csv = exclusionsCsv([
      { candidateId: '1', title: 'A "quoted", title', year: '2020', doi: '10.1/x', reasonCode: 'TOPIC', reason: 'Not about the topic', decidedBy: 'Student' },
      { candidateId: '2', title: '=HYPERLINK("http://x")', year: '', doi: '', reasonCode: null, reason: 'Off topic.', decidedBy: 'AI' },
    ])
    const lines = csv.replace('﻿', '').trim().split('\r\n')
    expect(csv.startsWith('﻿')).toBe(true)
    expect(lines[0]).toBe('"Title","Year","DOI","Reason","Decided by"')
    expect(lines[1]).toBe('"A ""quoted"", title","2020","10.1/x","Not about the topic","Reviewer"')
    expect(lines[2]).toBe('"\'=HYPERLINK(""http://x"")","","","Off topic.","AI screening"')
  })
})

describe('exclude reasons', () => {
  it('offer the common reasons first, Other last, and never "need the full text"', () => {
    const reasons = ['OTHER', 'LANGUAGE', 'NEEDS_FULLTEXT', 'DUPLICATE', 'TOPIC', 'OPINION'].map(code => ({ code, label: code }))
    expect(orderExcludeReasons(reasons).map(r => r.code)).toEqual(['TOPIC', 'OPINION', 'DUPLICATE', 'LANGUAGE', 'OTHER'])
  })
})

describe('status segments', () => {
  const counts = { Included: 61, AwaitingFullText: 2, Excluded: 4, NotRelevant: 310, PotentiallyRelevant: 18, UnableToAssess: 4, NotScreened: 0, Suggested: 5 }
  it('cover every state exactly once, so they add up to the whole review', () => {
    expect(SEGMENTS.flatMap(s => s.states).sort()).toEqual(Object.keys(counts).sort())
    expect(SEGMENTS.reduce((n, s) => n + segmentCount(counts, s), 0)).toBe(404)
  })
  it('group needs-decision and excluded across two states each', () => {
    expect(segmentCount(counts, SEGMENTS.find(s => s.key === 'decision')!)).toBe(22)
    expect(segmentCount(counts, SEGMENTS.find(s => s.key === 'excluded')!)).toBe(314)
  })
  it('round-trip through the URL, and a made-up list of states is ignored', () => {
    const seg = SEGMENTS.find(s => s.key === 'excluded')!
    const view = { ...DEFAULT_VIEW, state: 'Excluded,NotRelevant' }
    expect(readView(writeView(new URLSearchParams(), view)).state).toBe('Excluded,NotRelevant')
    expect(activeSegment(view)).toBe(seg)
    expect(readView(new URLSearchParams('state=Excluded,Bogus')).state).toBe('')
    expect(toQuery(view, 25).state).toBe('Excluded,NotRelevant')
  })
})

describe('active filters as chips', () => {
  it('lists what narrows the list, each with the patch that takes it off', () => {
    const chips = activeFilters({ ...DEFAULT_VIEW, yearFrom: 2020, hasAbstract: true, verdict: 'Excluded', search: ' ai ' })
    expect(chips.map(c => c.label)).toEqual(['Search: “ai”', 'From 2020', 'Has an abstract', 'AI verdict: Not relevant'])
    expect(chips.find(c => c.key === 'from')!.clear).toEqual({ yearFrom: null })
    expect(activeFilters(DEFAULT_VIEW)).toEqual([])
  })
})

describe('pickSample', () => {
  const items = Array.from({ length: 335 }, (_, i) => i)
  it('takes n distinct items, or all of them when there are fewer', () => {
    const picked = pickSample(items, 20)
    expect(picked).toHaveLength(20)
    expect(new Set(picked).size).toBe(20)
    expect(pickSample([1, 2, 3], 20).sort()).toEqual([1, 2, 3])
    expect(pickSample([], 20)).toEqual([])
  })
  it('does not change its input, and reaches the end of the list', () => {
    const copy = [...items]
    pickSample(items, 20)
    expect(items).toEqual(copy)
    expect(pickSample(items, 1, () => 0.999999)[0]).toBe(334)   // an item from the last page is reachable
  })
})

describe('match strength in the URL', () => {
  it('round-trips, goes to the server, counts as a filter, and shows as a removable chip', () => {
    const view = { ...DEFAULT_VIEW, state: 'Included,AwaitingFullText', strength: 'Partial' as const }
    expect(readView(writeView(new URLSearchParams('step=screen'), view))).toEqual(view)
    expect(toQuery(view, 25)).toMatchObject({ state: 'Included,AwaitingFullText', strength: 'Partial' })
    expect(isFiltered({ ...DEFAULT_VIEW, strength: 'Strong' })).toBe(true)
    expect(filterKey({ ...DEFAULT_VIEW, strength: 'Partial' })).not.toBe(filterKey(DEFAULT_VIEW))
    expect(activeFilters(view).map(c => c.label)).toEqual(['Match: partial'])
    expect(activeFilters(view)[0].clear).toEqual({ strength: '' })
  })
  it('ignores a made-up strength', () => {
    expect(readView(new URLSearchParams('strength=Mighty')).strength).toBe('')
  })
})
