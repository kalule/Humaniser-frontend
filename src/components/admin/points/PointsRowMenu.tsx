import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { History, Minus, MoreHorizontal, Plus } from 'lucide-react'

/** The ⋯ menu on an admin users-table row: Credit Points, Deduct Points, View Points History. */
export function PointsRowMenu({ userId, email, onCredit, onDeduct }: { userId: string; email: string; onCredit: () => void; onDeduct: () => void }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    // The table scrolls inside an overflow-hidden card, so the menu is fixed to the viewport; close it on scroll/resize.
    const onMove = () => setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', onMove)
    window.addEventListener('scroll', onMove, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onMove)
      window.removeEventListener('scroll', onMove, true)
    }
  }, [open])

  const item = 'flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-200 hover:bg-white/5 focus:bg-white/5 focus:outline-none'
  const choose = (fn: () => void) => () => { setOpen(false); fn() }

  return (
    <div ref={ref} className="relative inline-block">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Points actions for ${email}`}
        ref={buttonRef}
        onClick={() => {
          const r = buttonRef.current?.getBoundingClientRect()
          if (r) setPos({ top: r.bottom + 4, right: Math.max(8, window.innerWidth - r.right) })
          setOpen((v) => !v)
        }}
        className="rounded-md p-1.5 text-slate-400 hover:bg-white/5 hover:text-text-main focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <MoreHorizontal size={16} />
      </button>
      {open && pos && (
        <div role="menu" style={{ top: pos.top, right: pos.right }} className="fixed z-40 w-52 overflow-hidden rounded-md border border-border bg-card shadow-elevated">
          <button role="menuitem" type="button" className={item} onClick={choose(onCredit)}><Plus size={14} /> Credit points</button>
          <button role="menuitem" type="button" className={item} onClick={choose(onDeduct)}><Minus size={14} /> Deduct points</button>
          <button role="menuitem" type="button" className={item} onClick={choose(() => navigate(`/admin/users/${userId}#points`))}>
            <History size={14} /> View points history
          </button>
        </div>
      )}
    </div>
  )
}
