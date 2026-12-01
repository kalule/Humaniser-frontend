import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Menu, X } from 'lucide-react'
import { useAuthStore } from '../../store/authStore'
import { AUTH_LINKS, BRAND_NAME, CTA, NAV_LINKS } from '../../content/home/site'
import { BrandMark } from './BrandMark'
import { ctaClass, secondaryLinkClass } from './styles'

export function MarketingNavbar() {
  const isAuthenticated = useAuthStore(s => s.isAuthenticated)
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const toggleRef = useRef<HTMLButtonElement>(null)

  // Escape closes the mobile menu and returns focus to its button.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); toggleRef.current?.focus() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const close = () => setOpen(false)

  const actions = isAuthenticated ? (
    <Link to={AUTH_LINKS.workspace} className={ctaClass} onClick={close}>{CTA.openWorkspace}</Link>
  ) : (
    <>
      <Link to={AUTH_LINKS.login} className={secondaryLinkClass} onClick={close}>{CTA.login}</Link>
      <Link to={AUTH_LINKS.register} className={ctaClass} onClick={close}>{CTA.startFree}</Link>
    </>
  )

  return (
    <header className="sticky top-0 z-40 border-b border-brand-grey bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link to="/" aria-label={`${BRAND_NAME} home`} className="shrink-0 rounded-md">
          <BrandMark />
        </Link>

        <nav aria-label="Main" className="hidden md:block">
          <ul className="flex items-center gap-1">
            {NAV_LINKS.map(l => (
              <li key={l.to}><NavLink to={l.to} className={secondaryLinkClass}>{l.label}</NavLink></li>
            ))}
          </ul>
        </nav>

        <div className="hidden items-center gap-2 md:flex">{actions}</div>

        <button
          ref={toggleRef}
          type="button"
          className="inline-flex h-11 w-11 items-center justify-center rounded-md text-brand-navy hover:bg-brand-grey md:hidden"
          aria-expanded={open}
          aria-controls={menuId}
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen(o => !o)}
        >
          {open ? <X size={22} aria-hidden /> : <Menu size={22} aria-hidden />}
        </button>
      </div>

      <div id={menuId} hidden={!open} className="border-t border-brand-grey bg-white md:hidden">
        <nav aria-label="Main" className="mx-auto max-w-7xl px-4 py-3 sm:px-6">
          <ul className="flex flex-col">
            {NAV_LINKS.map(l => (
              <li key={l.to}>
                <NavLink to={l.to} onClick={close} className="block rounded-md px-3 py-3 text-[15px] font-medium text-brand-slate hover:bg-brand-page">{l.label}</NavLink>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-col gap-2 border-t border-brand-grey pt-3 [&>a]:justify-center">{actions}</div>
        </nav>
      </div>
    </header>
  )
}

/** On-page sections (#id) are plain anchors so the browser scrolls to them; other paths use the router. */
function NavLink({ to, className, onClick, children }: { to: string; className: string; onClick?: () => void; children: React.ReactNode }) {
  return to.startsWith('#')
    ? <a href={to} className={className} onClick={onClick}>{children}</a>
    : <Link to={to} className={className} onClick={onClick}>{children}</Link>
}
