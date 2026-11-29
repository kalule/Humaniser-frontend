import type { ReactNode } from 'react'
import { Info } from 'lucide-react'

/** Inline, non-dismissable notice. Icon plus text so meaning never rests on colour alone. */
export function Notice({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <div
      role="note"
      className="flex gap-2.5 rounded-xl p-3.5"
      style={{ background: 'var(--color-amber-tint)', border: '1px solid var(--color-amber)' }}
    >
      <Info size={15} className="mt-0.5 shrink-0" style={{ color: 'var(--color-amber-text)' }} aria-hidden="true" />
      <div className="text-[12px] leading-relaxed" style={{ color: 'var(--color-amber-text)' }}>
        {title && <p className="font-semibold">{title}</p>}
        {children}
      </div>
    </div>
  )
}
