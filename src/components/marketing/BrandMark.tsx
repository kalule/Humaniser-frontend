import { Sparkles } from 'lucide-react'
import { BRAND_NAME } from '../../content/home/site'

/** The existing logo (gradient tile + sparkles, as in the public Navbar) with the marketing brand name. */
export function BrandMark() {
  return (
    <span className="flex items-center gap-2">
      <span className="flex h-8 w-8 items-center justify-center rounded-md bg-gradient-to-br from-indigo-500 to-purple-600" aria-hidden>
        <Sparkles size={16} className="text-white" />
      </span>
      <span className="text-lg font-bold text-brand-navy">{BRAND_NAME}</span>
    </span>
  )
}
