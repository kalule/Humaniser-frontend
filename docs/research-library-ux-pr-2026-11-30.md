# Research Library UX: declutter, provenance, one organisation model

Branch `feat/research-library-ux`. Route `/app/web-library`. Frontend only.

## Step 0: audit

**Files.** `pages/app/WebLibraryPage.tsx` (page, sidebar, row), `components/webLibrary/` (`WebLibraryTabBar`, `SavedPapersToolbar`, `BulkActionBar`, `RowActionBar`, `libraryRowActions`, `SavedPaperPanel`, `LibraryReferenceTable`, `MoveToFolderModal`, `AddToCollectionModal`, `ImportSourcesModal`, `SelectionBar`), `store/webLibraryStore.ts`, `api/webLibrary.ts`, `lib/savedSources.ts`, `lib/savedPaperFilters.ts`. The tab bar is shared with Collections, Collection detail and Evidence packages.

**What the API gives a paper** (`ResearchDocument`): title, authors, docType, year, journal, doi, abstract, tags, folderId (a `__trash__` sentinel is the trash), canonicalWorkId (set only when saved from a search), citationCount, createdAt, isFullText, filePath. **Not present:** origin (session / search / import), read state, retraction flag, collection membership per paper, a reliable full-text flag (`isFullText` is set by the browser at upload; no file reaches the server).

**Where counts and labels were rendered (before).** 483 appeared in: tab pill, "My library · N items", "All files" nav count, toolbar "All files · N", table header "Papers (N)". Names for one thing: files, papers, sources, items, "Saved Sources".

**Important finding about "Save sources".** Deep Research's action calls `addToProject`, so it saves to the *project's references*, not to the Research Library. It cannot be what filled the library with off-topic papers, and there is no endpoint that saves a Deep Research source into the library. The 483 papers came through Literature Search saves (`save-from-search`) or imports.

## What changed

- **One word, one count.** "Papers" everywhere. Tab is "Saved papers" with no count. List header is `Papers · 483` (`Papers · 34 of 483` while a search or filter narrows it). "All papers" carries no count; each folder and Trash do. All numbers come from `libraryCounts` in `lib/libraryView.ts`; the tab bar no longer counts anything.
- **Rows.** Default chips gone. A chip appears only for a non-default type (Preprint, Book Chapter, ...) or "No abstract", and not when it is the same for every paper in the list. Origin is muted text on the meta line (`Deep Research · leadership styles · 30 Nov`, `Literature Search · 12 Oct`, `Imported`); clicking it sets the Origin filter. Unread papers have a dot and a medium-weight title. Text column capped at 900px.
- **Row actions.** Open and Cite on hover/focus on desktop; the ⋮ menu is always visible. On touch, Open and Cite move into the menu. Menu: Move to folder, Add to collection, Mark as read/unread, Download, Details, Move to Trash.
- **Read state.** Opening a paper marks it read. Mark read/unread per row and in bulk. Stored per user in this browser (see gaps). Papers added before the feature's first use count as read, so a library of 483 does not open as 483 unread.
- **View.** `Rows: Compact | With abstracts` in the View menu, remembered per user.
- **Filters.** Origin, Read state, Folder, Collection, then Has an abstract, Has a DOI, Year, Type. Active filters show as removable chips under the toolbar with Clear all. Bottom sheet on phones. The Collection filter asks the server for that collection's papers when chosen.
- **Selection.** Ticking a checkbox only selects (the drawer opens from the row body or Enter). Select-all says `All 36 papers in this search selected`, `... in this filter selected`, or `All 483 papers selected`.
- **Performance.** The list was not virtualised: every row (each with its own cite popover) was drawn at once. It now draws 100 rows and offers "Show 100 more"; select-all still covers the whole filtered list and arrow-key navigation extends the list as needed. Covered by a 250-paper test. **No browser performance profile (long-task) was captured**, so the "no task over 100ms" target is unverified.
- **Collections.** Creating a collection with a name already in use (Add to collection and Save dialogs) picks the existing one instead of making a second; the Collections page already checked names.
- **Organisation.** Left tree titled "Folders" with an info button: "Folders hold papers. Collections group them across folders." The permanent blurb is gone. The Collections tab stays: it has its own view (cards and a detail page), and adding a paper to several collections already works (`AddToCollectionModal`), so many-to-many is the existing behaviour.
- **Dead ends.** "Group library: Not available yet" is behind `GROUP_LIBRARY_ENABLED = false`. The Find Papers tab is gone (Literature Search is in the sidebar; the empty library still has a single "Find papers" button). Folders open in a drawer on phones.
- **Bulk bar.** `N selected` with Cite, Move to folder, Add to collection, Export, Mark read/unread, Move to Trash. When the selection is the whole list it says `All 34 papers in this filter selected` (or `All 483 papers selected` with no filter). Bulk Cite reuses the Literature Search cite dialog (one reference list, copy, .txt, BibTeX, RIS).
- **Duplicates.** A later paper that shares a DOI or normalised title with an earlier one shows "Possible duplicate" with Keep both / Remove this copy.
- **Deep Research.** The More menu now says what it saves: `Save cited papers (12)` and `Save all accepted papers (42)` (the second only when it differs). Both numbers come from `savePlan` in `lib/deepResearchCounts.ts`, the same module as the page's other counts, and they are what the actions actually save (sources already in the references are left out). Toast: `12 saved, 3 already in your references.` It says "references" because that is where the action saves.

## Backend gaps (UI degrades; nothing faked)

1. **Origin on a saved paper** (`origin: { kind, sessionId, sessionTitle, savedAt }`). Typed as optional in `ResearchDocument` and used when present. Until then: canonical work id means "Literature Search", otherwise "Imported", dated by `createdAt`. No "Deep Research" origin will appear until the server sends it.
2. **Saving a Deep Research source into the Research Library**, with the session id/title as origin. Today there is only `add-to-project`.
3. **Read state** is in `localStorage` under `web-library-prefs:<userId>`. It does not follow the user to another browser. Needs a per-user, per-paper read flag.
4. **Retraction flag** on saved papers. The "Retracted" chip is not built.
5. **Reliable full-text flag.** The "Full text" chip and the Full text filter are not built; "No abstract" is shown instead.
6. **Collection membership per paper** on the library list. The Collection filter works by fetching the chosen collection; the Collections cards cannot show origin ("from Deep Research") until origin exists.
7. **Merge for duplicates.** Detection works client-side; there is no merge endpoint, so the actions are Keep both / Remove this copy.
8. **Test data.** Folders "Testing" / "Testing 1" and collections "test" / "unemployemnt" must be deleted from the dev database. Not done here (not a frontend change).

## Not done

- Before/after screenshots at 1440px and 390px: the page needs a signed-in session with data; not captured.
- The Evidence packages tab and group library are untouched (out of scope).

## Tests

New: `lib/libraryView.test.ts` (origin, chips, duplicates, counts, snippet), `pages/app/WebLibraryPage.ux.test.tsx` (default chip hidden, origin text and filter, read toggle persists across a remount, bulk bar and select-all copy, duplicates, With abstracts persisted, one count, no "files", no Group library, no Find Papers tab), and Deep Research save labels, `savePlan` and the toast message. Existing tests updated only where a label changed.
