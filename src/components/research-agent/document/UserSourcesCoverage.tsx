import { useEffect, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { researchApi } from '../../../api/research'
import type { UserSourceCoverage } from '../../../types/research'

/** "Mokoena (2021)" or the title when there is no author. */
export function sourceLabel(s: { title: string; authors: string | null; year: number | null }): string {
  const first = s.authors?.split(/[,;]/)[0]?.trim()
  if (!first) return s.title
  return `${first}${s.year ? ` (${s.year})` : ''}`
}

/**
 * Addendum R3, R15: the student's own sources (saved sources, matrix, CSV import, library), each with the sections that
 * cite it or why none does. A warning, not a block: shown when the run is not drafting. Collapsed unless a source is
 * uncited.
 */
export function UserSourcesCoverage({ projectId, onJump, refreshKey }: {
  projectId: string; onJump: (code: string) => void; refreshKey?: string
}) {
  const [coverage, setCoverage] = useState<UserSourceCoverage | undefined>()
  useEffect(() => {
    let live = true
    // Read-only and optional: a failure leaves the card hidden.
    researchApi.getUserSourceCoverage(projectId).then(c => { if (live) setCoverage(c) }, () => {})
    return () => { live = false }
  }, [projectId, refreshKey])
  const uncited = coverage ? coverage.supplied - coverage.cited : 0
  const [openOverride, setOpen] = useState<boolean | null>(null)
  if (!coverage || coverage.supplied === 0) return null
  const open = openOverride ?? uncited > 0

  return (
    <div>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="user-sources"
        className="dm-action inline-flex items-center gap-1 text-[11px] font-semibold tracking-[0.08em]" style={{ color: 'var(--text-secondary)' }}>
        {open ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" />}
        YOUR SOURCES{' '}
        <span className="font-normal tracking-normal" style={{ color: uncited > 0 ? 'var(--color-amber)' : 'var(--text-muted)' }}>
          · {coverage.cited} of {coverage.supplied} cited
        </span>
      </button>
      {open && (
        <ul id="user-sources" className="list-none m-0 mt-2 p-0 flex flex-col gap-2 text-[12px] leading-[1.4]" style={{ color: 'var(--text-secondary)' }}>
          {coverage.sources.map(s => (
            <li key={s.literatureId}>
              <div title={s.title} style={{ color: 'var(--text-primary)' }}>{sourceLabel(s)}</div>
              {s.citedIn.length > 0 ? (
                <div className="flex flex-wrap gap-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Cited in
                  {s.citedIn.map(code => (
                    <button key={code} type="button" onClick={() => onJump(code)} className="dm-action underline" style={{ color: 'var(--text-secondary)' }}>
                      {code}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>{s.reason} · {s.origin}</div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
