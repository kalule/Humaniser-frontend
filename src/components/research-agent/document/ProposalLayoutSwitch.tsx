import { useState } from 'react'
import { useResearchStore } from '../../../store/researchStore'
import { parseProposalLayout, type ProposalLayout } from '../../../lib/proposalLayout'

const OPTIONS: { value: ProposalLayout; label: string; help: string }[] = [
  { value: 'Compact',  label: 'Compact',  help: 'About ten headings, like a short proposal. The exported file uses the same headings.' },
  { value: 'Detailed', label: 'Detailed', help: 'One numbered heading for every section. The exported file uses the same headings.' },
]

/**
 * Compact or Detailed layout for the proposal (2026-12-14). Changes only how the sections are headed, here and in the
 * exported file; nothing is redrafted.
 */
export function ProposalLayoutSwitch({ projectId, layout }: { projectId: string; layout?: string | null }) {
  const current = parseProposalLayout(layout)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const setProposalLayout = useResearchStore(s => s.setProposalLayout)

  const change = async (next: ProposalLayout) => {
    if (next === current || saving) return
    setSaving(true); setError(null)
    try { await setProposalLayout(projectId, next) }
    catch { setError('Could not change the layout. Try again.') }
    finally { setSaving(false) }
  }

  const help = OPTIONS.find(o => o.value === current)!.help
  return (
    <div className="max-w-[760px] mx-auto mt-4 px-4 sm:px-0 flex items-center gap-3 flex-wrap">
      <span id="proposal-layout-label" className="text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>Layout</span>
      <div role="radiogroup" aria-labelledby="proposal-layout-label" aria-describedby="proposal-layout-help"
        className="inline-flex rounded-md overflow-hidden" style={{ border: '0.5px solid var(--border-strong)' }}>
        {OPTIONS.map(o => (
          <button key={o.value} type="button" role="radio" aria-checked={current === o.value} disabled={saving}
            onClick={() => void change(o.value)}
            className="dm-action text-[12px] px-3 py-1 disabled:cursor-not-allowed"
            style={current === o.value
              ? { background: 'var(--text-primary)', color: 'white' }
              : { background: 'white', color: 'var(--text-secondary)' }}>
            {o.label}
          </button>
        ))}
      </div>
      <p id="proposal-layout-help" className="m-0 text-[11px] leading-[1.45]" style={{ color: 'var(--text-muted)' }}>{help}</p>
      {error && <p className="m-0 text-[11px] w-full" role="alert" style={{ color: 'var(--color-red)' }}>{error}</p>}
    </div>
  )
}
