import { useEffect, lazy, Suspense, Component } from 'react'
import type { ReactNode, ErrorInfo } from 'react'
import { BrowserRouter, StaticRouter, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'react-hot-toast'
import { useAuthStore } from './store/authStore'
import { useLibraryStore, migrateLocalLibraryIfPresent } from './store/libraryStore'
import { useWebLibraryStore, migrateLocalWebLibraryIfPresent } from './store/webLibraryStore'
import { useStudioStore, migrateLocalStudioIfPresent } from './store/studioStore'
import { useWorkbenchStore, migrateLocalPinnedChartsIfPresent } from './store/workbenchStore'
import { AppShell } from './components/layout/AppShell'
import { ScrollToTop } from './components/layout/ScrollToTop'

import { ToolGate } from './components/app/ToolGate'
import { DEEP_RESEARCH_PROJECTS } from './config/features'
import { GuestRoute } from './components/auth/GuestRoute'
// The previous landing page (src/pages/LandingPage.tsx) is no longer routed; kept until its removal is approved.
// Imported eagerly: '/' is prerendered (home.html), and a lazy chunk would swap that content for a spinner on load.
import HomePage from './pages/HomePage'
const PricingPage = lazy(() => import('./pages/PricingPage'))
const LoginPage = lazy(() => import('./pages/auth/LoginPage'))
const RegisterPage = lazy(() => import('./pages/auth/RegisterPage'))
const ForgotPasswordPage = lazy(() => import('./pages/auth/ForgotPasswordPage'))
const ResetPasswordPage = lazy(() => import('./pages/auth/ResetPasswordPage'))
const VerifyEmailPage = lazy(() => import('./pages/auth/VerifyEmailPage'))
const UnsubscribePage = lazy(() => import('./pages/UnsubscribePage'))
const SharedDocumentPage = lazy(() => import('./pages/SharedDocumentPage'))
const AdminCommunicationsPage = lazy(() => import('./pages/admin/AdminCommunicationsPage'))
const HumaniserPage = lazy(() => import('./pages/app/HumaniserPage'))
const HistoryPage = lazy(() => import('./pages/app/HistoryPage'))
const AccountPage = lazy(() => import('./pages/app/AccountPage'))
const BillingPage = lazy(() => import('./pages/app/BillingPage'))
const MockCheckoutPage = lazy(() => import('./pages/app/MockCheckoutPage'))
const AdminOverviewPage = lazy(() => import('./pages/admin/AdminOverviewPage'))
const AdminUsersPage = lazy(() => import('./pages/admin/AdminUsersPage'))
const AdminUserDetailPage = lazy(() => import('./pages/admin/AdminUserDetailPage'))
const AdminSubscriptionsPage = lazy(() => import('./pages/admin/AdminSubscriptionsPage'))
const AdminPaymentsPage = lazy(() => import('./pages/admin/AdminPaymentsPage'))
const AdminPlansPage = lazy(() => import('./pages/admin/AdminPlansPage'))
const AdminAuditLogPage = lazy(() => import('./pages/admin/AdminAuditLogPage'))
const AdminPointsPage = lazy(() => import('./pages/admin/AdminPointsPage'))
const DetectorPage = lazy(() => import('./pages/DetectorPage'))
const DetectorHistoryPage = lazy(() => import('./pages/DetectorHistoryPage'))
const ContactPage = lazy(() => import('./pages/ContactPage'))
const AboutPage = lazy(() => import('./pages/AboutPage'))
const BlogPage = lazy(() => import('./pages/BlogPage'))
const CareersPage = lazy(() => import('./pages/CareersPage'))
const FeedbackPage = lazy(() => import('./pages/FeedbackPage'))
const PrivacyPolicyPage = lazy(() => import('./pages/PrivacyPolicyPage'))
const TermsPage = lazy(() => import('./pages/TermsPage'))
const PopiaPage = lazy(() => import('./pages/PopiaPage'))
const CookiePolicyPage = lazy(() => import('./pages/CookiePolicyPage'))
const ParaphrasePage = lazy(() => import('./pages/app/ParaphrasePage'))
const GrammarPage    = lazy(() => import('./pages/app/GrammarPage'))
const PlagiarismPage  = lazy(() => import('./pages/app/PlagiarismPage'))
const SummarisePage   = lazy(() => import('./pages/app/SummarisePage'))
const AnalystPage     = lazy(() => import('./pages/app/AnalystPage'))
const WorkbenchPage   = lazy(() => import('./pages/app/WorkbenchPage'))
const DocumentChatPage = lazy(() => import('./pages/app/DocumentChatPage'))
const CitationPage     = lazy(() => import('./pages/app/CitationPage'))
const FlashcardPage    = lazy(() => import('./pages/app/FlashcardPage'))
const LecturePage      = lazy(() => import('./pages/app/LecturePage'))
const LibraryPage      = lazy(() => import('./pages/app/LibraryPage'))
const DocumentEditorPage = lazy(() => import('./pages/app/DocumentEditorRoute'))
const WebLibraryPage      = lazy(() => import('./pages/app/WebLibraryPage'))
const FindPapersPage      = lazy(() => import('./pages/app/FindPapersPage'))
const DeepResearchPage    = lazy(() => import('./pages/app/DeepResearchPage'))

// With Deep Research projects switched on, the tool opens on the new projects page. The earlier page still
// opens for any link that carries a query (a saved session, a topic handed over by another tool, ?earlier=1).
function DeepResearchEntry() {
  const { search } = useLocation()
  return search ? <DeepResearchPage /> : <Navigate to="/app/deep-research/projects" replace />
}
const DeepResearchProjectPage = lazy(() => import('./pages/app/DeepResearchProjectPage'))
const StudyDesignPage     = lazy(() => import('./pages/app/StudyDesignPage'))
const QualitativeAnalysisPage = lazy(() => import('./pages/app/QualitativeAnalysisPage'))
const FeedbackTrackerPage = lazy(() => import('./pages/app/FeedbackTrackerPage'))
const AuthorshipEvidencePage = lazy(() => import('./pages/app/AuthorshipEvidencePage'))
const LiteratureMatrixPage = lazy(() => import('./pages/app/LiteratureMatrixPage'))
const CollectionsPage     = lazy(() => import('./pages/app/CollectionsPage'))
const EvidencePackagesPage = lazy(() => import('./pages/app/EvidencePackagesPage'))
const CollectionDetailPage = lazy(() => import('./pages/app/CollectionDetailPage'))
const WebLibraryPdfViewerPage = lazy(() => import('./pages/app/WebLibraryPdfViewerPage'))
const ProposalStudioPage  = lazy(() => import('./pages/app/ProposalStudioPage'))
const ThesisStudioPage    = lazy(() => import('./pages/app/ThesisStudioPage'))
const ResearchAgentPage   = lazy(() => import('./pages/app/ResearchAgentPage'))
const DocumentViewPage    = lazy(() => import('./pages/app/DocumentViewPage'))
const ResearchDashboardPage = lazy(() => import('./pages/app/ResearchDashboardPage'))
const ProposalWorkflowPage = lazy(() => import('./pages/app/ProposalWorkflowPage'))
const SystematicReviewPage          = lazy(() => import('./pages/app/SystematicReviewPage'))
const SystematicReviewWorkspacePage = lazy(() => import('./pages/app/SystematicReviewWorkspacePage'))
const SharedScreeningPage = lazy(() => import('./pages/app/SharedScreeningPage'))
const LiteratureReviewStudioPage    = lazy(() => import('./pages/app/LiteratureReviewStudioPage'))
const ResearchPaperStudioPage      = lazy(() => import('./pages/app/ResearchPaperStudioPage'))
const LiteratureDiscoveryProgressPage = lazy(() => import('./pages/app/LiteratureDiscoveryProgressPage'))
const ReviewerPage                  = lazy(() => import('./pages/app/ReviewerPage'))
const ReviewerWorkspacePage         = lazy(() => import('./pages/app/ReviewerWorkspacePage'))
const CitationIntegrityPage         = lazy(() => import('./pages/app/CitationIntegrityPage'))
const CitationCheckPage             = lazy(() => import('./pages/app/CitationCheckPage'))

// Catches every render error below it, not only failed chunk loads, so only call it a network problem when it is one.
function isChunkLoadError(error: Error | null): boolean {
  const text = `${error?.name ?? ''} ${error?.message ?? ''}`
  return /ChunkLoadError|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(text)
}

class ChunkErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; error: Error | null }> {
  state = { hasError: false, error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { hasError: true, error } }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error(isChunkLoadError(error) ? 'Chunk load error:' : 'Page render error:', error, info) }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--surface-page)' }}>
          <div className="flex flex-col items-center gap-4 text-center">
            <p className="text-base" style={{ color: 'var(--text-secondary)' }}>
              {isChunkLoadError(this.state.error)
                ? 'A page failed to load — this is usually a network blip.'
                : 'This page hit an error and could not be shown.'}
            </p>
            {this.state.error && !isChunkLoadError(this.state.error) && (
              <p className="max-w-md text-xs font-mono break-words" style={{ color: 'var(--text-secondary)' }}>
                {this.state.error.message}
              </p>
            )}
            <button
              onClick={() => window.location.reload()}
              className="px-5 py-2 text-white rounded-lg text-sm font-medium transition-colors"
              style={{ background: 'var(--color-purple)' }}
            >
              Reload page
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60,
      retry: 1,
    },
  },
})

function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--surface-page)' }}>
      <div className="flex flex-col items-center gap-4">
        <div className="w-10 h-10 border-2 border-t-transparent rounded-full animate-spin" style={{ borderColor: 'var(--border-strong)', borderTopColor: 'var(--color-purple)' }} />
        <p className="text-sm" style={{ color: 'var(--text-muted)' }}>Loading...</p>
      </div>
    </div>
  )
}

function ProtectedRoute() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const location = useLocation()
  if (!isAuthenticated) {
    const from = `${location.pathname}${location.search}${location.hash}`
    return <Navigate to="/login" replace state={{ from }} />
  }
  return <Outlet />
}

function AdminRoute() {
  const user = useAuthStore((s) => s.user)
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  if (!isAuthenticated) return <Navigate to="/login" replace />
  if (user?.role !== 'Admin') return <Navigate to="/app" replace />
  return <Outlet />
}

// The Research Library's old Find Papers address, kept so bookmarks and shared ?q=/?paper= links still open the search.
function FindPapersRedirect() {
  const { search } = useLocation()
  return <Navigate to={`/app/literature-search${search}`} replace />
}


function AppInner() {
  const initialize = useAuthStore((s) => s.initialize)
  const isLoading = useAuthStore((s) => s.isLoading)
  const userId = useAuthStore((s) => s.user?.id ?? null)
  const { pathname } = useLocation()

  useEffect(() => {
    void initialize()
  }, [initialize])

  // Documents are API-backed now, scoped server-side by the authenticated user —
  // load this account's library on login/switch, and drop it from memory on logout
  // so a shared browser never shows a signed-out state with stale data lingering.
  useEffect(() => {
    if (userId) {
      void (async () => {
        await migrateLocalLibraryIfPresent(userId)
        await useLibraryStore.getState().loadDocuments()
      })()
      void (async () => {
        await migrateLocalWebLibraryIfPresent(userId)
        await useWebLibraryStore.getState().loadDocuments()
      })()
      void (async () => {
        await migrateLocalStudioIfPresent(userId)
        await useStudioStore.getState().loadDocuments()
      })()
      void (async () => {
        await migrateLocalPinnedChartsIfPresent(userId)
        await useWorkbenchStore.getState().loadPinnedCharts()
      })()
    } else {
      useLibraryStore.getState().clear()
      useWebLibraryStore.getState().clear()
      useStudioStore.getState().clear()
      useWorkbenchStore.getState().clearPinnedCharts()
    }
  }, [userId])

  // Show loader while the silent refresh is in flight so protected routes
  // don't flash the login page before the cookie exchange completes.
  // The homepage renders straight away (it is prerendered, and its buttons follow the sign-in state when it
  // arrives); every other route waits for the session check so protected pages never flash the login screen.
  if (isLoading && pathname !== '/') return <PageLoader />

  // The homepage route is eager and never suspends. It renders outside Suspense so its prerendered markup
  // hydrates in one pass: an update (the session check finishing) landing on a still-dehydrated Suspense
  // boundary makes React discard that markup and render it again (React error 421).
  const routes = (
        <Routes>
          {/* Public */}
          <Route path="/" element={<HomePage />} />
          <Route path="/pricing" element={<PricingPage />} />
          {/* The old five-tool Features and FAQ pages are superseded by the homepage's sections; the addresses stay. */}
          <Route path="/features" element={<Navigate to="/#tools" replace />} />
          <Route path="/faq" element={<Navigate to="/#faq" replace />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/blog" element={<BlogPage />} />
          <Route path="/careers" element={<CareersPage />} />
          <Route path="/feedback" element={<FeedbackPage />} />
          <Route path="/privacy" element={<PrivacyPolicyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/popia" element={<PopiaPage />} />
          <Route path="/cookies" element={<CookiePolicyPage />} />

          {/* Reached from email links: work signed in or out */}
          <Route path="/verify-email/:token" element={<VerifyEmailPage />} />
          <Route path="/unsubscribe" element={<UnsubscribePage />} />
          <Route path="/shared/:token" element={<SharedDocumentPage />} />

          {/* Guest only */}
          <Route element={<GuestRoute />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password/:token" element={<ResetPasswordPage />} />
          </Route>

          {/* Protected app routes — all share AppShell (sidebar + navbar) */}
          <Route element={<ProtectedRoute />}>
            <Route path="/app" element={<AppShell />}>
              <Route index element={<Navigate to="/app/humaniser" replace />} />
              <Route element={<ToolGate tool="humanise" />}>
                <Route path="humaniser" element={<HumaniserPage />} />
              </Route>
              <Route element={<ToolGate tool="paraphraser" />}>
                <Route path="paraphrase" element={<ParaphrasePage />} />
              </Route>
              <Route element={<ToolGate tool="grammar" />}>
                <Route path="grammar"    element={<GrammarPage />} />
              </Route>
              <Route element={<ToolGate tool="similarity-check" />}>
                <Route path="plagiarism" element={<PlagiarismPage />} />
              </Route>
              <Route element={<ToolGate tool="summariser" />}>
                <Route path="summarise"  element={<SummarisePage />} />
              </Route>
              <Route element={<ToolGate tool="ai-content-check" />}>
                <Route path="detector" element={<DetectorPage />} />
                <Route path="detector/history" element={<DetectorHistoryPage />} />
              </Route>
              <Route path="history" element={<HistoryPage />} />
              <Route path="account" element={<AccountPage />} />
              <Route path="billing" element={<BillingPage />} />
              <Route path="upgrade" element={<PricingPage />} />
              <Route path="checkout/mock/:sessionId" element={<MockCheckoutPage />} />
              <Route element={<ToolGate tool="data-analyst" />}>
                <Route path="analyst"       element={<AnalystPage />} />
              </Route>
              <Route element={<ToolGate tool="study-design" />}>
                <Route path="study-design"  element={<StudyDesignPage />} />
              </Route>
              <Route element={<ToolGate tool="qualitative-analysis" />}>
                <Route path="qualitative-analysis"                                      element={<QualitativeAnalysisPage />} />
                <Route path="qualitative-analysis/:studyId"                             element={<QualitativeAnalysisPage />} />
                <Route path="qualitative-analysis/:studyId/transcripts/:transcriptId"   element={<QualitativeAnalysisPage />} />
              </Route>
              <Route element={<ToolGate tool="feedback-tracker" />}>
                <Route path="feedback-tracker"      element={<FeedbackTrackerPage />} />
                <Route path="feedback-tracker/:id"  element={<FeedbackTrackerPage />} />
              </Route>
              <Route element={<ToolGate tool="authorship-evidence" />}>
                <Route path="authorship-evidence"              element={<AuthorshipEvidencePage />} />
                <Route path="authorship-evidence/:documentId"  element={<AuthorshipEvidencePage />} />
              </Route>
              <Route element={<ToolGate tool="literature-matrix" />}>
                <Route path="literature-matrix"      element={<LiteratureMatrixPage />} />
                <Route path="literature-matrix/:id"  element={<LiteratureMatrixPage />} />
              </Route>
              <Route element={<ToolGate tool="document-chat" />}>
                <Route path="document-chat" element={<DocumentChatPage />} />
              </Route>
              <Route element={<ToolGate tool="citation-generator" />}>
                <Route path="citations"     element={<CitationPage />} />
              </Route>
              <Route element={<ToolGate tool="flashcards" />}>
                <Route path="flashcards"    element={<FlashcardPage />} />
              </Route>
              <Route element={<ToolGate tool="lecture-notes" />}>
                <Route path="lecture"       element={<LecturePage />} />
              </Route>
              <Route element={<ToolGate tool="data-analyst" />}>
                <Route path="workbench"     element={<WorkbenchPage />} />
              </Route>
              <Route element={<ToolGate tool="documents" />}>
                <Route path="library"       element={<LibraryPage />} />
              </Route>
              <Route element={<ToolGate tool="editor" />}>
                <Route path="editor/new"              element={<DocumentEditorPage />} />
                <Route path="editor/:documentId"      element={<DocumentEditorPage />} />
              </Route>
              <Route element={<ToolGate tool="saved-sources" />}>
                <Route path="web-library"             element={<WebLibraryPage />} />
                <Route path="web-library/find"        element={<FindPapersRedirect />} />
                <Route path="web-library/collections" element={<CollectionsPage />} />
                <Route path="web-library/packages" element={<EvidencePackagesPage />} />
                <Route path="web-library/collections/:collectionId" element={<CollectionDetailPage />} />
                <Route path="web-library/papers/:workId/pdf" element={<WebLibraryPdfViewerPage />} />
              </Route>
              <Route element={<ToolGate tool="literature-search" />}>
                <Route path="literature-search"       element={<FindPapersPage />} />
              </Route>
              <Route element={<ToolGate tool="deep-research" />}>
                <Route path="deep-research"           element={DEEP_RESEARCH_PROJECTS ? <DeepResearchEntry /> : <DeepResearchPage />} />
                {DEEP_RESEARCH_PROJECTS && <>
                  <Route path="deep-research/projects"     element={<DeepResearchProjectPage />} />
                  <Route path="deep-research/projects/:id" element={<DeepResearchProjectPage />} />
                </>}
              </Route>
              <Route element={<ToolGate tool="proposal-studio" />}>
                <Route path="proposal-studio"           element={<ProposalStudioPage />} />
              </Route>
              <Route element={<ToolGate tool="thesis-studio" />}>
                <Route path="thesis-studio"             element={<ThesisStudioPage />} />
              </Route>
              <Route element={<ToolGate tool="research-agent" />}>
                <Route path="research-agent/:projectId" element={<ResearchAgentPage />} />
                <Route path="research-agent/:projectId/document" element={<DocumentViewPage />} />
                <Route path="research-agent/:projectId/dashboard" element={<ResearchDashboardPage />} />
                <Route path="research-agent/:projectId/proposal-workflow" element={<ProposalWorkflowPage />} />
              </Route>
              <Route element={<ToolGate tool="systematic-review" />}>
                <Route path="systematic-review"     element={<SystematicReviewPage />} />
                <Route path="systematic-review/:id" element={<SystematicReviewWorkspacePage />} />
                <Route path="systematic-review/:id/screen" element={<SharedScreeningPage />} />
              </Route>
              <Route element={<ToolGate tool="literature-review" />}>
                <Route path="literature-review"     element={<LiteratureReviewStudioPage />} />
                <Route path="literature-review/:id" element={<LiteratureReviewStudioPage />} />
              </Route>
              <Route element={<ToolGate tool="research-paper" />}>
                <Route path="research-paper"     element={<ResearchPaperStudioPage />} />
                <Route path="research-paper/:id" element={<ResearchPaperStudioPage />} />
              </Route>
              <Route element={<ToolGate tool="research-agent" />}>
                <Route path="literature-review/discovery" element={<LiteratureDiscoveryProgressPage />} />
              </Route>
              <Route element={<ToolGate tool="reviewer" />}>
                <Route path="reviewer"     element={<ReviewerPage />} />
                <Route path="reviewer/:id" element={<ReviewerWorkspacePage />} />
              </Route>
              <Route element={<ToolGate tool="verify-citations" />}>
                <Route path="citation-integrity" element={<CitationIntegrityPage />} />
                <Route path="citation-check" element={<CitationCheckPage />} />
              </Route>
            </Route>
          </Route>

          {/* Admin routes */}
          <Route element={<AdminRoute />}>
            <Route path="/admin" element={<AdminOverviewPage />} />
            <Route path="/admin/users" element={<AdminUsersPage />} />
            <Route path="/admin/users/:id" element={<AdminUserDetailPage />} />
            <Route path="/admin/points" element={<AdminPointsPage />} />
            <Route path="/admin/subscriptions" element={<AdminSubscriptionsPage />} />
            <Route path="/admin/payments" element={<AdminPaymentsPage />} />
            <Route path="/admin/plans" element={<AdminPlansPage />} />
            <Route path="/admin/audit-log" element={<AdminAuditLogPage />} />
              <Route path="/admin/communications/:section?" element={<AdminCommunicationsPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
  )

  return (
    <ChunkErrorBoundary>
    <ScrollToTop />
    {pathname === '/' ? routes : <Suspense fallback={<PageLoader />}>{routes}</Suspense>}
    </ChunkErrorBoundary>
  )
}

/**
 * `location` is set only by the build-time prerender (src/prerender/home.tsx), which renders this same tree with a
 * static router so the browser can hydrate the markup instead of replacing it.
 */
function AppRouter({ location, children }: { location?: string; children: ReactNode }) {
  return location !== undefined
    ? <StaticRouter location={location}>{children}</StaticRouter>
    : <BrowserRouter>{children}</BrowserRouter>
}

export default function App({ location }: { location?: string } = {}) {
  return (
      <QueryClientProvider client={queryClient}>
        <AppRouter location={location}>
          <AppInner />
          <Toaster
            position="top-right"
            containerStyle={{ top: 80 }}
            toastOptions={{
              duration: 4000,
              style: {
                background: '#ffffff',
                color: '#1a1a18',
                border: '0.5px solid #e0e0da',
                borderRadius: '10px',
                fontSize: '13px',
                boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
              },
              success: {
                iconTheme: { primary: '#10b981', secondary: '#ffffff' },
              },
              error: {
                iconTheme: { primary: '#ef4444', secondary: '#ffffff' },
              },
            }}
          />
        </AppRouter>
      </QueryClientProvider>
  )
}
