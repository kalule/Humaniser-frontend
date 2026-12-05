import { useEffect, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

/**
 * The plain centred card used by the pages people reach from an email link (verify, unsubscribe, shared
 * document). Same surface tokens as the auth pages. Asks search engines not to index the page: these URLs
 * carry a personal token.
 */
export function PublicNoticeFrame({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex, nofollow'
    document.head.appendChild(meta)
    const previous = document.title
    document.title = `${title} · Humaniser`
    return () => {
      document.head.removeChild(meta)
      document.title = previous
    }
  }, [title])

  return (
    <div className="min-h-screen bg-surface-page flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#0F766E] text-white mb-4" aria-hidden>
            {icon}
          </div>
          <h1 className="text-2xl font-bold text-text-pri">{title}</h1>
        </div>
        <div className="bg-surface-card border border-border-h rounded-2xl p-7 shadow-elevated text-sm text-text-sec space-y-4">
          {children}
        </div>
        <p className="text-center text-xs text-text-sec mt-6">
          <Link to="/" className="hover:underline">Humaniser</Link>
          {' · '}
          <Link to="/privacy" className="hover:underline">Privacy</Link>
        </p>
      </div>
    </div>
  )
}
