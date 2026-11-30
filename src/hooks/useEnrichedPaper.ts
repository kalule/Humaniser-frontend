import { useEffect, useMemo, useState } from 'react'
import { citationApi } from '../api/citation'
import { researchLibraryApi } from '../api/researchLibrary'
import {
  enrichPaperMetadata, mapPaperType, namesFromStrings, normalisePaper, normaliseDoi, paperFromCitation, paperFromDetails,
  type EnrichmentSources, type Paper,
} from '../lib/paper/canonicalPaper'

/** What a card or row already knows about a paper. Anything extra (volume, issue, pages) is used when present. */
export interface CitablePaper {
  title: string
  authors: string[]
  year?: number
  journal?: string
  doi?: string
  workType?: string
  volume?: string
  issue?: string
  pages?: string
  publisher?: string
  url?: string
}

export function paperFromCitable(c: CitablePaper): Paper {
  const type = c.workType ? mapPaperType(c.workType) : c.journal ? 'journal-article' : 'other'
  return normalisePaper({
    title: c.title, authors: namesFromStrings(c.authors), year: c.year, type, containerTitle: c.journal, doi: normaliseDoi(c.doi),
    volume: c.volume, issue: c.issue, pages: c.pages, publisher: c.publisher, url: c.url,
  })
}

/** Crossref through the citation resolver, and the library's canonical record. Both are optional: a failed lookup adds nothing. */
export const liveSources: EnrichmentSources = {
  resolveDoi: async doi => paperFromCitation(await citationApi.resolve('doi', doi)),
  loadDetails: async workId => paperFromDetails(await researchLibraryApi.getPaper(workId)),
}

/**
 * The paper as cited: what the card knows, filled in from Crossref and the library record once `active`
 * (so a list of results costs nothing until someone opens Cite). `loading` is true while that lookup runs.
 */
export function useEnrichedPaper(citable: CitablePaper, workId: string | undefined, active: boolean, sources: EnrichmentSources = liveSources) {
  // Keyed on content, not identity, so a caller that builds the object inline cannot trigger a lookup loop.
  const key = JSON.stringify([citable.title, citable.authors, citable.year, citable.journal, citable.doi, citable.workType, citable.volume, citable.issue, citable.pages, citable.publisher, citable.url])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const base = useMemo(() => paperFromCitable(citable), [key])
  const [enriched, setEnriched] = useState<{ base: Paper; paper: Paper } | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!active || (!base.doi && !workId)) return
    let live = true
    setLoading(true)
    enrichPaperMetadata(base, sources, workId)
      .then(paper => { if (live) setEnriched({ base, paper }) })
      .catch(() => undefined)
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [active, base, workId, sources])

  return { paper: enriched?.base === base ? enriched.paper : base, loading }
}
