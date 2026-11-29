import { Info } from 'lucide-react'

export interface NoticeSection {
  code: string
  label: string
  status: string
}

interface Props {
  /** Chapter sections this setting feeds (any status). The notice appears only if one is Approved. */
  sections: NoticeSection[]
  /** Sections that would be marked Review needed. Defaults to the approved ones in `sections`. */
  affected?: NoticeSection[]
}

/** Shown on a setup step when changing it would reach into a proposal that already has approved chapters. */
export function FinishedProposalNotice({ sections, affected }: Props) {
  if (!sections.some(s => s.status === 'Approved')) return null
  const list = affected ?? sections.filter(s => s.status === 'Approved')
  const n = list.length
  return (
    <div role="note" className="flex gap-2.5 rounded-xl p-3.5" style={{ background: 'var(--color-amber-tint)', border: '1px solid var(--color-amber)' }}>
      <Info size={15} className="mt-0.5 shrink-0" style={{ color: 'var(--color-amber-text)' }} aria-hidden="true" />
      <div className="text-[13px] leading-relaxed" style={{ color: 'var(--color-amber-text)' }}>
        <p>
          Your proposal is complete. Changing this marks {n} {n === 1 ? 'section' : 'sections'} as Review needed.
          Nothing is rewritten automatically.
        </p>
        {n > 0 && <p className="mt-1 text-[12px]">Affected: {list.map(s => s.label).join(', ')}.</p>}
      </div>
    </div>
  )
}
