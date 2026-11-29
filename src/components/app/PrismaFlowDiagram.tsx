import { useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import { useSystematicReviewStore } from '../../store/systematicReviewStore'
import PrismaView from '../prisma/PrismaView'

// The figure itself lives with the rest of the PRISMA view; re-exported for existing imports.
export { PrismaFlowSvg } from '../prisma/PrismaFlowSvg'

interface PrismaFlowDiagramProps {
  reviewId: string
  onClose:  () => void
}

/**
 * The PRISMA 2020 view, opened over the workspace (from the header's "PRISMA diagram" action). It covers the step canvas rather
 * than sitting in a small modal, so the diagram, its records, the table, the checklist and the search log have room. The page's
 * current step (?step=) is highlighted in the diagram.
 */
export default function PrismaFlowDiagram({ reviewId, onClose }: PrismaFlowDiagramProps) {
  const detail = useSystematicReviewStore(s => s.details[reviewId])
  const title = (detail as { title?: string | null } | undefined)?.title || detail?.researchQuestion || 'Systematic review'
  const restoreFocus = useRef<HTMLElement | null>(null)

  useEffect(() => {
    restoreFocus.current = document.activeElement as HTMLElement | null
    return () => restoreFocus.current?.focus?.()
  }, [])

  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-slate-900/40 p-0 sm:p-3" role="presentation">
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="prisma-view-title"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="relative flex h-full w-full max-w-[1500px] flex-col overflow-hidden bg-white shadow-2xl sm:rounded-2xl sm:border sm:border-slate-200"
      >
        <PrismaView reviewId={reviewId} reviewTitle={title} onClose={onClose} />
      </motion.div>
    </div>
  )
}
