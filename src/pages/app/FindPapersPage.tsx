import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent } from 'react'
import { Search, X, Loader2, Bookmark, BookMarked } from 'lucide-react'
import { cautionText } from '../../lib/paperSearchLabels'
import { activeFilterLabels, recentForDisplay, withoutFilter } from '../../lib/findPapersChips'
import { cn } from '../../lib/utils'
import { useWebLibraryStore } from '../../store/webLibraryStore'
import { PaperSearchResultCard } from '../../components/webLibrary/PaperSearchResultCard'
import { SelectionBar } from '../../components/webLibrary/SelectionBar'
import { ModeControl } from '../../components/webLibrary/SearchModeControl'
import { SaveToLibraryModal } from '../../components/webLibrary/SaveToLibraryModal'
import { SearchFiltersPopover } from '../../components/webLibrary/SearchFiltersPopover'
import { RegionNote } from '../../components/webLibrary/RegionNote'
import { TopicOverview } from '../../components/webLibrary/TopicOverview'
import { Skeleton } from '../../components/ui/Skeleton'
import type { PaperSearchMode, PaperSearchResult, PaperSearchSort } from '../../types/webLibrary'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Pill } from '../../components/ui/Pill'
import { EmptyStateGroups } from '../../components/webLibrary/EmptyStateGroups'
import { PaperDetailsDrawer } from '../../components/webLibrary/PaperDetailsDrawer'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import type { PaperDetails } from '../../types/researchLibrary'
import { UI_MODES, EXAMPLES, displayRecent, SPLIT_VIEW_MIN_WIDTH, extractDoi, stripUtm, type SearchUiMode } from '../../lib/findPapersInput'
import { clearRecentSearches, loadRecentSearches, removeRecentSearch, saveRecentSearch, writeRecentSearches } from '../../lib/recentSearches'

// Best-effort only: normalises a title for a loose match against the
// currently loaded library (DOI match is the real identity check).
function normaliseTitle(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

// One width for the results list, so the search bar, chips and results line up (left-aligned). The empty state has its own centred column.
// One centred column for the search bar and the results, in every state, so the bar never changes width or jumps sideways.
const COLUMN = 'mx-auto w-full max-w-[900px]'

const prefersReducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches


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

export default function FindPapersPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const {
    searchQuery, searchResults, isSearching, searchError, searchPapers, clearSearch,
    searchTotal, isLoadingMore, loadMoreResults, searchFilters, setSearchFilters,
    searchMode, setSearchMode, searchSort, setSearchSort, searchResolvedMode, searchRegions, setSearchExpandRegions, searchTopics,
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
  const formRef = useRef<HTMLFormElement>(null)
  const mainRef = useRef<HTMLDivElement>(null)
  const lastFormTop = useRef<number | null>(null)
  const wasEmpty = useRef(true)
  // Spoken to screen readers when something is removed; the visible chip has gone by then.
  const [announcement, setAnnouncement] = useState('')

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

  const handleSubmit = (query?: string, mode: SearchUiMode = uiMode) => {
    let trimmed = (query ?? input).trim()
    if (!trimmed) return
    const doi = extractDoi(trimmed)
    if (mode === 'doi' && !doi) { setDoiHint(true); return }
    if (doi) trimmed = doi
    // A new search replaces the running one (the store drops the older answer); only the same one is not sent twice.
    if (isSearching && trimmed === searchQuery) return
    setInput(trimmed)
    saveRecentSearch(trimmed)
    setRecentSearches(loadRecentSearches())
    setSelectedIds(new Set())
    void searchPapers(trimmed)
  }

  // An example fills the box, switches to the mode it needs and searches.
  const runExample = (ex: (typeof EXAMPLES)[number]) => {
    modeBeforeAuto.current = null; setDoiHint(false); setUiMode(ex.mode)
    if (ex.mode !== 'doi') setSearchMode(ex.mode)
    setInput(ex.query)
    handleSubmit(ex.query, ex.mode)
  }

  // A pasted link loses its utm_* tracking parameters before it reaches the box.
  const pasteInput = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text')
    const cleaned = stripUtm(text)
    if (cleaned === text) return
    e.preventDefault()
    const { selectionStart, selectionEnd } = e.currentTarget
    changeInput(input.slice(0, selectionStart ?? input.length) + cleaned + input.slice(selectionEnd ?? input.length))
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
  const wide = useMediaQuery(`(min-width: ${SPLIT_VIEW_MIN_WIDTH}px)`)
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

  const recent = recentForDisplay(recentSearches)
  const filterChips = activeFilterLabels(searchFilters)
  const canSearch = input.trim().length > 0
  // Empty state: nothing submitted yet. Anything else (searching, error, results) is the pinned results layout.
  const showEmpty = !searchQuery && !isSearching && !searchError
  const split = wide && !!openPaperId

  // Typing starts at once, unless a shared paper link opened the panel (the overlay owns focus then).
  useEffect(() => { if (!new URLSearchParams(window.location.search).has('paper') && !params.get('paper')) inputRef.current?.focus() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // First search: the search bar glides up to its pinned place instead of jumping, and the list fades in.
  useEffect(() => { lastFormTop.current = formRef.current?.getBoundingClientRect().top ?? null })
  useLayoutEffect(() => {
    const form = formRef.current
    const leftEmpty = wasEmpty.current && !showEmpty
    wasEmpty.current = showEmpty
    if (!form || prefersReducedMotion() || typeof form.animate !== 'function') return
    const prev = lastFormTop.current
    const top = form.getBoundingClientRect().top
    if (prev != null && prev !== top) form.animate([{ transform: `translateY(${prev - top}px)` }, { transform: 'none' }], { duration: 180, easing: 'ease-out' })
    if (leftEmpty) mainRef.current?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' })
  }, [showEmpty])

  const removeFilter = (c: { key: Parameters<typeof withoutFilter>[1]; label: string }) => {
    setSearchFilters(withoutFilter(searchFilters, c.key)); setAnnouncement(`Removed filter ${c.label.replace(': ', ' ')}`)
  }
  const clearFilters = () => { setSearchFilters({}); setAnnouncement('Cleared all filters') }

  return (
    // One grid for every state. Empty: the search column spans both rows and centres in the width left after the
    // drawer. Results: the search header is a full-width row above the list and the drawer.
    <div className="grid h-full grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden bg-white">
      <div className={cn(
        'col-start-1 row-start-1 min-w-0',
        showEmpty ? 'row-span-2 flex overflow-y-auto px-4 sm:px-5' : cn(!split && 'col-span-2', 'shrink-0 border-b border-slate-100 px-5 py-4'),
      )}>
        <div className={cn('flex flex-col', showEmpty ? cn(COLUMN, 'my-auto gap-6 py-8 pb-[10vh]') : cn(COLUMN, 'gap-2.5'))}>
        {showEmpty && <h1 className="text-center text-[22px] font-semibold text-slate-900">What are you researching?</h1>}
        {/* The mode tabs sit above the bar, not in it: on one row they took a third of the width and left the input the
            smallest control on the page, with its placeholder cut off. */}
        <div className="self-start"><ModeControl value={uiMode} onChange={chooseMode} /></div>
        <form
          ref={formRef}
          role="search"
          onSubmit={e => { e.preventDefault(); handleSubmit() }}
          className="flex w-full flex-wrap items-stretch gap-2 sm:flex-nowrap"
        >
          <div className="relative flex-1 min-w-[14rem]">
            <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden />
            <input
              ref={inputRef}
              value={input}
              onChange={e => changeInput(e.target.value)}
              onPaste={pasteInput}
              aria-label="Search scholarly literature"
              aria-describedby={doiHint ? 'doi-hint' : undefined}
              aria-invalid={doiHint || undefined}
              placeholder={modeDef.placeholder}
              className="h-12 w-full pl-10 pr-10 rounded-xl border border-slate-300 bg-white text-[15px] text-slate-800 shadow-sm placeholder-slate-500 outline-none focus:border-purple-accent focus:ring-2 focus:ring-purple-accent/20 transition-colors"
            />
            {input && (
              <button type="button" onClick={handleClear} aria-label="Clear search" className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-slate-500 hover:text-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">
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
              'flex h-12 items-center justify-center gap-2 px-6 rounded-xl text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40 focus-visible:ring-offset-2',
              // Still the primary action when there is nothing to search yet: purple at reduced strength, not a grey
              // button that reads as a secondary one. White on 75% purple is 3.6:1 (disabled controls are exempt from 4.5:1, 60% was 2.7:1).
              canSearch ? 'bg-purple-accent text-white shadow-sm hover:bg-purple-deep' : 'cursor-not-allowed bg-purple-accent/75 text-white',
            )}
          >
            {isSearching ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
            Search
          </button>
        </form>
        {doiHint && <p id="doi-hint" role="alert" className={cn('w-full text-[12.5px] text-red-700', showEmpty && 'text-center')}>That does not look like a DOI. A DOI starts with 10. and a slash, for example 10.1016/j.jbi.2022.104222. To search by words, choose Topic or Title.</p>}

        {filterChips.length > 0 && (
          <div role="group" aria-label="Active filters" className={cn('flex w-full flex-wrap items-center gap-2', showEmpty && 'justify-center')}>
            {filterChips.map(c => (
              <Pill key={c.key} tone="accent" label={c.label} onRemove={() => removeFilter(c)} removeLabel={`Remove filter ${c.label.replace(': ', ' ')}`} />
            ))}
            <button type="button" onClick={clearFilters} className="min-h-[24px] rounded px-1 text-[12.5px] font-medium text-slate-700 underline-offset-2 hover:text-slate-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40">Clear all</button>
          </div>
        )}

        {showEmpty && (
          <EmptyStateGroups
            recent={recent}
            undoable={clearedRecent !== null}
            onExample={runExample}
            onRecent={q => handleSubmit(q)}
            onRemoveRecent={q => { setRecentSearches(removeRecentSearch(q)); setAnnouncement(`Removed recent search ${displayRecent(q)}`) }}
            onClearRecent={clearRecent}
            onUndoClear={undoClearRecent}
          />
        )}

        {searchQuery && !isSearching && !searchError && (
          <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2">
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
        {/* Shown with no results too: searching the region word alone can be what emptied the list. */}
        {searchQuery && !isSearching && !searchError && <RegionNote regions={searchRegions} onToggle={setSearchExpandRegions} />}
        {searchQuery && !isSearching && !searchError && (
          <TopicOverview topics={searchTopics} active={searchFilters.topic}
            onPick={topic => setSearchFilters(topic ? { ...searchFilters, topic } : withoutFilter(searchFilters, 'topic'))} />
        )}
        </div>
      </div>

      {!showEmpty && (
      <div ref={mainRef} className="col-start-1 row-start-2 min-h-0 min-w-0 overflow-y-auto px-5 py-4">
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
      )}
      {/* Beside the page from 1280px (a grid column of its own, so the empty state centres in what is left); below that it is a fixed overlay. */}
      <div className={split ? 'col-start-2 row-span-2 row-start-1 flex min-h-0' : 'contents'}>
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

      <div aria-live="polite" className="sr-only">{announcement}</div>
      <SelectionBar className="col-span-2 col-start-1 row-start-3 sticky bottom-0 z-20 shrink-0 border-t border-slate-200 bg-white px-5 py-3 shadow-[0_-4px_12px_rgba(15,23,42,0.06)]" results={selectedResults} onClear={() => setSelectedIds(new Set())} onSave={() => setBulkOpen(true)} />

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
