import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { track } from '../lib/analytics'
import { SEO } from '../content/home/seo'
import { PricingSection } from '../components/marketing/PricingSection'
import { MarketingNavbar } from '../components/marketing/MarketingNavbar'
import { HeroSection } from '../components/marketing/HeroSection'
import { TrustIndicators } from '../components/marketing/TrustIndicators'
import { ProductShowcase } from '../components/marketing/ProductShowcase'
import { WorkflowSection } from '../components/marketing/WorkflowSection'
import { FeatureGrid } from '../components/marketing/FeatureGrid'
import { AcademicIntegrity } from '../components/marketing/AcademicIntegrity'
import { StudentUseCases } from '../components/marketing/StudentUseCases'
import { ComparisonSection } from '../components/marketing/ComparisonSection'
import { FaqSection } from '../components/marketing/FaqSection'
import { FinalCTA } from '../components/marketing/FinalCTA'
import { MarketingFooter } from '../components/marketing/MarketingFooter'

// The public homepage. Signed-in visitors are not redirected (unchanged behaviour): CTAs switch to
// "Open workspace" / "Continue" instead.
export default function HomePage() {
  // Arriving with an anchor (/#tools from the old /features address, or a shared link): show that section.
  const { hash } = useLocation()
  useEffect(() => {
    if (!hash) return
    const id = requestAnimationFrame(() => document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView())
    return () => cancelAnimationFrame(id)
  }, [hash])

  useEffect(() => {
    track({ name: 'homepage_view' })
    document.title = SEO.title // after in-app navigation from a page that set its own title
  }, [])
  return (
    <div className="min-h-screen bg-brand-page text-brand-slate">
      <a href="#main" className="skip-to-content">Skip to content</a>
      <MarketingNavbar />
      <main id="main">
        <HeroSection />
        <TrustIndicators />
        <ProductShowcase />
        <WorkflowSection />
        <FeatureGrid />
        <AcademicIntegrity />
        <StudentUseCases />
        <ComparisonSection />
        <PricingSection />
        <FaqSection />
        <FinalCTA />
      </main>
      <MarketingFooter />
    </div>
  )
}
