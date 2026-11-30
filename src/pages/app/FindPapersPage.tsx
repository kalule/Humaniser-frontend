import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, X, Loader2, Bookmark, BookMarked } from 'lucide-react'
import { cautionText } from '../../lib/paperSearchLabels'
import { activeFilterLabels, emptyStateChips, withoutFilter } from '../../lib/findPapersChips'
import { cn } from '../../lib/utils'
import { useWebLibraryStore } from '../../store/webLibraryStore'
import { PaperSearchResultCard } from '../../components/webLibrary/PaperSearchResultCard'
import { SelectionBar } from '../../components/webLibrary/SelectionBar'
import { ModeControl, HowResultsAreFound } from '../../components/webLibrary/SearchModeControl'
import { SaveToLibraryModal } from '../../components/webLibrary/SaveToLibraryModal'
import { SearchFiltersPopover } from '../../components/webLibrary/SearchFiltersPopover'
import { Skeleton } from '../../components/ui/Skeleton'
import type { PaperSearchMode, PaperSearchResult, PaperSearchSort } from '../../types/webLibrary'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { PaperDetailsDrawer } from '../../components/webLibrary/PaperDetailsDrawer'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import type { PaperDetails } from '../../types/researchLibrary'
import { UI_MODES, extractDoi, displayRecent, type SearchUiMode } from '../../lib/findPapersInput'
import { clearRecentSearches, loadRecentSearches, removeRecentSearch, saveRecentSearch, writeRecentSearches } from '../../lib/recentSearches'

// Best-effort only: normalises a title for a loose match against the
// currently loaded library (DOI match is the real identity check).
function normaliseTitle(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

// One width for the search bar, filter chips, results and empty state, so they line up.
const COLUMN = 'w-full max-w-5xl'


const SORTS: { value: PaperSearchSort; label: string }[] = [
  { value: 'relevance', label: 'Most relevant' },
  { value: 'cited',     label: 'Most cited' },
  { value: 'newest',    label: 'Newest' },
  { value: 'oldest',    label: 'Oldest' },
  { value: 'open-access', label: 'Open access first' },
]

const MODE_LABEL: Record<PaperSearchMode | 'doi', string> = { topic: '', title: 'in titles ', author: 'by author ', doi: 'by DOI ' }

const RECENT_FROM = new Date().getFullYear() - 4

function QuickChip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button" onClick={onClick} aria-pressed={active}
      className={cn(
        'min-h-[28px] rounded-full border px-3 py-1 text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40',
        active ? 'border-purple-accent bg-purple-tint/60 font-medium text-purple-text' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50',
      )}
    >
      {label}
    </button>
  )
}

function Chip({ label, onClick, onRemove }: { label: string; onClick: () => void; onRemove?: () => void }) {
  const main = 'text-[12.5px] text-slate-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40'
  if (!onRemove) {
    return <button onClick={onClick} className={`${main} min-h-[28px] rounded-full border border-slate-200 bg-white px-3 py-1.5 hover:border-purple-accent/40 hover:bg-purple-tint/50`}>{label}</button>
  }
  return (
    <span className="inline-flex items-center rounded-full border border-slate-200 bg-white hover:border-purple-accent/40">
      <button onClick={onClick} className={`${main} min-h-[28px] rounded-l-full py-1.5 pl-3 pr-1.5 hover:bg-purple-tint/50`}>{label}</button>
      <button onClick={onRemove} aria-label={`Remove ${label} from recent searches`} title="Remove"
        className="mr-0.5 flex h-6 w-6 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40"><X size={12} /></button>
    </span>
  )
}

export default function FindPapersPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const {
    searchQuery, searchResults, isSearching, searchError, searchPapers, clearSearch,
    searchTotal, isLoadingMore, loadMoreResults, searchFilters, setSearchFilters,
    searchMode, setSearchMode, searchSort, setSearchSort, searchResolvedMode,
  } = useWebLibraryStore()
  const documents = useWebLibraryStore(s => s.documents)
  const [input, setInput] = useState(searchQuery)
  const [saveModalFor, setSaveModalFor] = useState<PaperSearchResult | null>(null)
  // Selected results, by canonical id, for saving several at once. Cleared by a new search.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkOpen, setBulkOpen] = useState(false)
  const [recentSearches, setRecentSearches] = useState<string[]>(() => loadRecentSearches())
  const ranInitialQuery = useRef(false)
  const inputRef = useRef<HTMLInputElement>(null)

  // The segmented control. DOI is only a way of typing: the server looks a pasted DOI up exactly in any mode.
  const [uiMode, setUiMode] = useState<SearchUiMode>(searchMode)
  const modeBeforeAuto = useRef<SearchUiMode | null>(null)
  const [doiHint, setDoiHint] = useState(false)
  const [clearedRecent, setClearedRecent] = useState<string[] | null>(null)
  const undoTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(undoTimer.current), [])

  // Clear all can be undone for a few seconds, so one stray click does not lose the list.
  const clearRecent = () => {
    const before = loadRecentSearches()
    clearRecentSearches(); setRecentSearches([]); setClearedRecent(before)
    clearTimeout(undoTimer.current); undoTimer.current = setTimeout(() => setClearedRecent(null), 8000)
  }
  const undoClearRecent = () => {
    if (!clearedRecent) return
    writeRecentSearches(clearedRecent); setRecentSearches(loadRecentSearches()); setClearedRecent(null); clearTimeout(undoTimer.current)
  }

  const chooseMode = (mode: SearchUiMode) => {
    modeBeforeAuto.current = null; setDoiHint(false); setUiMode(mode)
    if (mode !== 'doi') setSearchMode(mode)
    inputRef.current?.focus()
  }
  // Pasting a DOI switches to DOI mode for you, and typing something else puts the mode back.
  const changeInput = (value: string) => {
    setInput(value); setDoiHint(false)
    if (extractDoi(value)) {
      if (uiMode !== 'doi') { modeBeforeAuto.current = uiMode; setUiMode('doi') }
    } else if (modeBeforeAuto.current) { setUiMode(modeBeforeAuto.current); modeBeforeAuto.current = null }
  }

  const handleSubmit = (query?: string) => {
    let trimmed = (query ?? input).trim()
    if (!trimmed || isSearching) return
    const doi = extractDoi(trimmed)
    if (uiMode === 'doi' && !doi) { setDoiHint(true); return }
    if (doi) trimmed = doi
    setInput(trimmed)
    saveRecentSearch(trimmed)
    setRecentSearches(loadRecentSearches())
    setSelectedIds(new Set())
    void searchPapers(trimmed)
  }

  const toggleSelected = (canonicalId: string) =>
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(canonicalId)) next.delete(canonicalId)
      else next.add(canonicalId)
      return next
    })

  const handleClear = () => {
    setInput('')
    setSelectedIds(new Set())
    clearSearch()
    inputRef.current?.focus()
  }

  // `?q=` prefill — additive, doesn't touch any other page (e.g. Proposal
  // Studio's own, separate "Find similar papers" modal is untouched).
  useEffect(() => {
    if (ranInitialQuery.current) return
    const q = params.get('q')
    if (!q) return
    ranInitialQuery.current = true
    setInput(q)
    handleSubmit(q)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params])

  // Best-effort client-side duplicate check — DOI first, then a normalised
  // title — over whatever's currently loaded in My Library.
  const libraryKeys = useMemo(() => ({
    dois: new Set(documents.map(d => d.doi).filter((d): d is string => !!d)),
    titles: new Set(documents.map(d => normaliseTitle(d.title))),
  }), [documents])

  const isDuplicate = (result: PaperSearchResult) =>
    (result.doi != null && libraryKeys.dois.has(result.doi)) || libraryKeys.titles.has(normaliseTitle(result.title))

  // "Has PDF link" narrows what is already loaded; the providers have no such filter to send.
  const [onlyPdf, setOnlyPdf] = useState(false)
  const shownResults = useMemo(() => onlyPdf ? searchResults.filter(r => r.contentLevel === 'pdf') : searchResults, [onlyPdf, searchResults])
  const openPaperId = params.get('paper')
  // The drawer can also open from a shared ?paper= link with no search loaded; then there is no
  // result to save from, so it shows details only.
  const openResult = openPaperId ? searchResults.find(r => r.canonicalId === openPaperId) ?? null : null
  // From 1280px the details sit beside the list so the list stays usable; narrower, they cover it.
  const wide = useMediaQuery('(min-width: 1280px)')
  const titleButton = (id: string) => Array.from(document.querySelectorAll<HTMLElement>('[data-paper-title]')).find(el => el.dataset.paperTitle === id)
  const closeDetails = (restoreFocus = true) => {
    const id = openPaperId
    const next = new URLSearchParams(params); next.delete('paper'); setParams(next, { replace: true })
    // Esc or Close puts the reader back on the title they opened, after the panel has gone.
    if (id && restoreFocus) requestAnimationFrame(() => titleButton(id)?.focus())
  }
  const detailsHref = (id: string) => { const next = new URLSearchParams(params); next.set('paper', id); return `?${next.toString()}` }
  const openDetails = (id: string) => { const next = new URLSearchParams(params); next.set('paper', id); setParams(next, { replace: true }) }
  // ← → move through the results without closing the panel; the ?paper= link follows, and the list keeps its scroll position.
  const openIndex = openPaperId ? shownResults.findIndex(r => r.canonicalId === openPaperId) : -1
  const navigation = openIndex >= 0 && shownResults.length > 1 ? {
    index: openIndex, total: shownResults.length,
    onPrev: () => openDetails(shownResults[(openIndex - 1 + shownResults.length) % shownResults.length].canonicalId),
    onNext: () => openDetails(shownResults[(openIndex + 1) % shownResults.length].canonicalId),
  } : undefined
  useEffect(() => {
    if (openPaperId) titleButton(openPaperId)?.closest('article')?.scrollIntoView?.({ block: 'nearest' })
  }, [openPaperId])

  const selectedResults = searchResults.filter(r => selectedIds.has(r.canonicalId))
  const unsavedShown = shownResults.filter(r => !r.isSaved && !isDuplicate(r))
  const allUnsavedSelected = unsavedShown.length > 0 && unsavedShown.every(r => selectedIds.has(r.canonicalId))
  const modeDef = UI_MODES.find(m => m.value === uiMode) ?? UI_MODES[0]
  const modeLabel = MODE_LABEL[searchResolvedMode] ?? ''

  const chips = emptyStateChips(recentSearches)
  const filterChips = activeFilterLabels(searchFilters)
  const canSearch = input.trim().length > 0

  return (
    <div className="flex flex-col h-full overflow-hidden bg-white">
      <div className="border-b border-slate-100 px-5 py-4 shrink-0">
        <form
          role="search"
          onSubmit={e => { e.preventDefault(); handleSubmit() }}
          className={cn(COLUMN, 'flex flex-wrap sm:flex-nowrap items-center gap-2')}
        >
          <ModeControl value={uiMode} onChange={chooseMode} />
          <div className="relative flex-1 min-w-[14rem]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden />
            <input
              ref={inputRef}
              value={input}
              onChange={e => changeInput(e.target.value)}
              aria-label="Search scholarly literature"
              aria-describedby={doiHint ? 'doi-hint' : undefined}
              aria-invalid={doiHint || undefined}
              placeholder={modeDef.placeholder}
              className="w-full pl-9 pr-9 py-2.5 rounded-lg border border-slate-200 text-[14px] text-slate-800 placeholder-slate-500 outline-none focus:border-purple-accent focus:ring-2 focus:ring-purple-accent/20 transition-colors"
            />
            {input && (
              <button type="button" onClick={handleClear} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:text-slate-800 transition-colors">
                <X size={14} />
              </button>
            )}
          </div>
          <SearchFiltersPopover value={searchFilters} onApply={setSearchFilters} />
          <button
            type="submit"
            disabled={!canSearch}
            aria-busy={isSearching}
            title={canSearch ? undefined : 'Type something to search'}
            className={cn(
              'flex items-center gap-2 px-5 py-2.5 rounded-lg text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40 focus-visible:ring-offset-2',
              // Disabled reads as disabled: flat grey with dark-enough text, not a faded copy of the live button.
              canSearch ? 'bg-purple-accent text-white shadow-sm hover:bg-purple-deep' : 'cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-600',
            )}
          >
            {isSearching ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
            Search
          </button>
        </form>
        {doiHint && <p id="doi-hint" role="alert" className={cn(COLUMN, 'mt-2 text-[12.5px] text-red-700')}>That does not look like a DOI. A DOI starts with 10. and a slash, for example 10.1111/j.1813-6982.2010.01250.x. To search by words, choose Topic or Title.</p>}

        {filterChips.length > 0 && (
          <div className={cn(COLUMN, 'mt-2.5 flex flex-wrap items-center gap-1.5')}>
            {filterChips.map(c => (
              <span key={c.key} className="inline-flex items-center gap-1 rounded-full bg-purple-tint/60 px-2.5 py-1 text-[12px] text-purple-text">
                {c.label}
                <button onClick={() => setSearchFilters(withoutFilter(searchFilters, c.key))} aria-label={`Remove filter: ${c.label}`} className="rounded-full p-0.5 hover:bg-purple-tint">
                  <X size={11} />
                </button>
              </span>
            ))}
            <button onClick={() => setSearchFilters({})} className="ml-1 text-[12px] font-medium text-slate-600 hover:text-slate-900">Clear filters</button>
          </div>
        )}

        {searchQuery && !isSearching && !searchError && (
          <div className={cn(COLUMN, 'mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2')}>
            <p className="text-[12px] text-slate-600" aria-live="polite">
              {searchResults.length > 0
                ? `Showing ${shownResults.length}${onlyPdf ? ' with a PDF link' : ''} of ${Math.max(searchTotal, searchResults.length)} results ${modeLabel}for "${searchQuery}"`
                : `No results ${modeLabel}for "${searchQuery}"`}
            </p>
            {searchResults.length > 0 && (
              <div role="group" aria-label="Quick filters" className="flex flex-wrap items-center gap-1.5">
                <QuickChip label="Open access" active={!!searchFilters.openAccess} onClick={() => setSearchFilters(searchFilters.openAccess ? withoutFilter(searchFilters, 'openAccess') : { ...searchFilters, openAccess: true })} />
                <QuickChip label="Last 5 years" active={searchFilters.yearFrom === RECENT_FROM && searchFilters.yearTo == null}
                  onClick={() => setSearchFilters(searchFilters.yearFrom === RECENT_FROM && searchFilters.yearTo == null ? withoutFilter(searchFilters, 'years') : { ...withoutFilter(searchFilters, 'years'), yearFrom: RECENT_FROM })} />
                <QuickChip label="Has PDF link" active={onlyPdf} onClick={() => setOnlyPdf(v => !v)} />
              </div>
            )}
            {searchResults.length > 1 && (
              <div className="flex items-center gap-3">
                {unsavedShown.length > 0 && (
                  <label className="flex items-center gap-1.5 text-[12px] text-slate-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={allUnsavedSelected}
                      onChange={() => setSelectedIds(allUnsavedSelected ? new Set() : new Set(unsavedShown.map(r => r.canonicalId)))}
                      className="h-3.5 w-3.5 accent-purple-accent"
                    />
                    Select all unsaved
                  </label>
                )}
                <label className="flex items-center gap-1.5 text-[12px] text-slate-600">
                  Sort
                  <select
                    value={searchSort}
                    onChange={e => setSearchSort(e.target.value as PaperSearchSort)}
                    className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[12px] text-slate-700 outline-none focus:border-purple-accent"
                  >
                    {SORTS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </label>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
      <div className="min-w-0 flex-1 overflow-y-auto px-5 py-4">
        {isSearching && (
          <div className={cn(COLUMN, 'space-y-3')} aria-label="Loading results">
            {[0, 1, 2, 3].map(i => (
              <Skeleton key={i} variant="card" tone="light" />
            ))}
          </div>
        )}

        {!isSearching && searchError && (
          <div className={cn(COLUMN, 'py-12')} role="alert">
            <p className="text-slate-800 font-medium text-[14px]">Search failed</p>
            <p className="text-slate-600 text-[13px] mt-1">{searchError}</p>
            <button onClick={() => handleSubmit(searchQuery)} className="mt-3 text-[13px] font-medium text-purple-accent hover:text-purple-deep transition-colors">
              Try again
            </button>
          </div>
        )}

        {!isSearching && !searchError && !searchQuery && (
          <div className={cn(COLUMN, 'py-8')}>
            <p className="flex flex-wrap items-center gap-x-2 text-[14px] text-slate-700">
              Find peer-reviewed papers by topic, title, author or DOI, then save, cite and use them in your projects.
              <HowResultsAreFound />
            </p>

            {chips.recent.length > 0 && (
              <section className="mt-6" aria-labelledby="recent-searches-heading">
                <div className="flex items-center gap-3 mb-2">
                  <h3 id="recent-searches-heading" className="text-[11px] font-semibold uppercase tracking-widest text-slate-600">Recent searches</h3>
                  <button
                    onClick={clearRecent}
                    className="min-h-[24px] text-[12px] text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40 rounded"
                  >
                    Clear all
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {chips.recent.map(q => <Chip key={q} label={displayRecent(q)} onClick={() => handleSubmit(q)} onRemove={() => setRecentSearches(removeRecentSearch(q))} />)}
                </div>
              </section>
            )}

            {clearedRecent && (
              <p role="status" className="mt-6 flex items-center gap-3 text-[13px] text-slate-700">
                Recent searches cleared.
                <button onClick={undoClearRecent} className="font-medium text-purple-accent underline-offset-2 hover:text-purple-deep hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40 rounded">Undo</button>
              </p>
            )}

            {chips.examples.length > 0 && (
              <section className="mt-6" aria-labelledby="examples-heading">
                <h3 id="examples-heading" className="text-[11px] font-semibold uppercase tracking-widest text-slate-600 mb-2">Try an example</h3>
                <div className="flex flex-wrap gap-2">
                  {chips.examples.map(q => <Chip key={q} label={q} onClick={() => handleSubmit(q)} />)}
                </div>
              </section>
            )}

            <p className="mt-8 text-[12.5px] text-slate-600">Saved papers go to your <Link to="/app/web-library" className="text-purple-accent hover:underline">Research Library</Link>.</p>
          </div>
        )}

        {!isSearching && !searchError && searchQuery && searchResults.length === 0 && (
          <div className={cn(COLUMN, 'py-12')}>
            <p className="text-slate-800 font-medium text-[14px]">No papers found for "{searchQuery}"</p>
            <p className="text-slate-600 text-[13px] mt-1">
              {filterChips.length > 0 ? 'Your filters may be too narrow. ' : ''}
              {searchResolvedMode === 'doi' ? 'OpenAlex has no record of this DOI. Check it for typos, or search by title.'
                : searchResolvedMode === 'author' ? 'Try the name as it appears on papers, e.g. "Jane Smith" or "J. Smith".'
                : 'Try broader keywords or a different phrasing.'}
            </p>
            {filterChips.length > 0 && (
              <button onClick={() => setSearchFilters({})} className="mt-3 text-[13px] font-medium text-purple-accent hover:text-purple-deep">Clear filters</button>
            )}
          </div>
        )}

        {!isSearching && searchResults.length > 0 && (
          <div className={COLUMN}>
            {shownResults.length === 0 && (
              <p role="status" className="py-8 text-[13px] text-slate-700">None of the {searchResults.length} loaded results lists a PDF link. <button onClick={() => setOnlyPdf(false)} className="font-medium text-purple-accent hover:text-purple-deep">Show all results</button></p>
            )}
            <div className="divide-y divide-slate-100">
              {shownResults.map(result => {
                const saved = result.isSaved || isDuplicate(result)
                return (
                  <div key={result.canonicalId} className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(result.canonicalId)}
                      onChange={() => toggleSelected(result.canonicalId)}
                      disabled={saved}
                      aria-label={saved ? `${result.title} is already in your library` : `Select ${result.title}`}
                      title={saved ? 'Already saved' : 'Select to save, cite or export with others'}
                      className="mt-[1.35rem] h-4 w-4 shrink-0 accent-purple-accent disabled:cursor-not-allowed disabled:opacity-60"
                    />
                    <div className="min-w-0 flex-1">
                      <PaperSearchResultCard
                        result={result}
                        alreadyInLibrary={isDuplicate(result)}
                        onSave={() => setSaveModalFor(result)}
                        selected={result.canonicalId === openPaperId}
                        detailsHref={detailsHref(result.canonicalId)}
                        openAccess={result.isOpenAccess ?? (searchFilters.openAccess ? true : undefined)}
                        onDetails={() => openDetails(result.canonicalId)}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
            <div className="border-t border-slate-100 py-5 text-center">
              {searchResults.length < searchTotal ? (
                <button
                  onClick={() => void loadMoreResults()}
                  disabled={isLoadingMore}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-[13px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  {isLoadingMore && <Loader2 size={14} className="animate-spin" />}
                  {isLoadingMore ? 'Loading…' : 'Load more results'}
                </button>
              ) : (
                <p className="text-[12px] text-slate-500">End of results. Try different keywords to find more.</p>
              )}
            </div>
          </div>
        )}
      </div>
      <PaperDetailsDrawer
        workId={openPaperId}
        onClose={closeDetails}
        variant={wide ? 'inline' : 'overlay'}
        navigation={navigation}
        keysEnabled={saveModalFor === null && !bulkOpen}
        inLibrary={openResult ? openResult.isSaved || isDuplicate(openResult) : undefined}
        onOpenPdf={(paper: PaperDetails) => navigate(`/app/web-library/papers/${paper.id}/pdf`)}
        caution={openResult ? cautionText(openResult.caution) : null}
        actions={openResult && (
          // Overlay: closes the panel first, as the save modal and the panel would both claim Escape and focus.
          // Side panel: it stays open beside the modal, which holds the keyboard while it is up.
          <button
            onClick={() => { if (!wide) closeDetails(false); setSaveModalFor(openResult) }}
            className={cn(
              'flex min-h-[36px] items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors',
              openResult.isSaved || isDuplicate(openResult)
                ? 'bg-green-tint text-green-text hover:opacity-80'
                : 'border border-purple-accent text-purple-accent hover:bg-purple-tint',
            )}
          >
            {openResult.isSaved || isDuplicate(openResult) ? <><BookMarked size={15} />Saved · manage collections</> : <><Bookmark size={15} />Save to library</>}
          </button>
        )}
      />
      </div>

      <SelectionBar results={selectedResults} onClear={() => setSelectedIds(new Set())} onSave={() => setBulkOpen(true)} />

      <SaveToLibraryModal
        open={saveModalFor !== null}
        result={saveModalFor}
        onManage={id => setSaveModalFor(searchResults.find(r => r.canonicalId === id) ?? null)}
        onClose={() => setSaveModalFor(null)}
      />
      <SaveToLibraryModal
        open={bulkOpen}
        result={null}
        results={selectedResults}
        onClose={() => setBulkOpen(false)}
        onSaved={() => setSelectedIds(new Set())}
      />
    </div>
  )
}
