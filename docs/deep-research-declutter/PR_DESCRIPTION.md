# Declutter the Deep Research results page (answer-first, one column)

Branch `feat/deep-research-results-declutter`. Frontend only: no backend change, and `DeepResearchReport` / `DeepResearchCounts` are untouched. Completed state only; the running view is unchanged.

Screenshots (reference-shaped fixture, see below) are in this folder: `before-1440.png`, `after-1440.png`, `before-390.png`, `after-390.png`, plus `after-*-drawer.png`.

## Step 0: audit (what was on the page before)

**Components rendered on the completed page**

| Component | File | Role |
|---|---|---|
| `DeepResearchResults` | `components/app/DeepResearchResults.tsx` | the page; 7xl grid, centre column + 380px panel |
| `ClampedTitle`, `ProgressSteps`, `CountsLine`, `CitationMarker`, `StanceMarker`, `DisagreesBadge`, `ReportUnavailable` | `components/app/deepResearchParts.tsx` | title, the question chip row, the counts line, chips, per-source badges |
| `DeepResearchReportView` (parts: findings, references, followup) | `components/app/DeepResearchReportView.tsx` | key findings, orange "Contradicting" card, blue "No effect" card, References, follow-up box |
| `QuestionsSection` | `components/app/QuestionsSection.tsx` | "Evidence by question" card grid |
| `ResultsPanel` (tabs Sources / Outline / Activity) | `components/app/ResultsPanel.tsx` | persistent right panel |
| `SourceRow`, `SourceDetail`, `SearchLog` | `components/app/resultsBlocks.tsx` | source cards, verification card, raw search log |
| `CaveatLine` | `components/app/CaveatLine.tsx` | amber "Weak support" tag, per-claim caveats |
| `AcademicReportCard` | `components/app/AcademicReportCard.tsx` | always-visible "Full academic report" card |
| sticky `action-bar` | inline in `DeepResearchResults` | 4 buttons overlaying the page |

**Every place a count was shown (and what was behind it)**

| Where | Expression |
|---|---|
| "Sources (N)" mobile button | `result.counts.found ?? groups.length` |
| Panel chips Cited / Contradicts / No effect / Off-topic / Left out / All | server `counts.*` each, falling back to `filterSources(...).length`; **All = `counts.found`** |
| `CountsLine` under the question chips | server `counts.*` |
| "Save sources (N)" | `savableSources(groups, addedIds).length` = accepted, verified, not yet saved (not a server count) |
| "Find gaps (N)" | questions whose verdict is not `Answered` |
| "Research remaining N" | `followUpQuote.unansweredQuestions`, else the same unanswered count |
| "N sources accepted" per question | `q.acceptedSources ?? used.length` |
| "N questions not researched" | questions without accepted evidence |
| Credits | `session.creditsUsed` |

**Every place a source list was rendered:** the panel's Sources tab (`ResultsPanel`), the "Evidence by question" card grid (`QuestionsSection` using `SourceRow`), and References (`DeepResearchReportView`).

**Why the numbers disagreed (problem 4).** The chips overlap by design: `cited`, `contradicts` and `noEffect` are subsets of `accepted`, so they cannot be added up; the server's identity is `found = accepted + offTopic + leftOut`. "All" was `counts.found`. And "Save sources (34)" is accepted + verified + not yet in the references, a fourth number that no label explained.

Reality matched the problem list. Two differences: the answer sentence was repeated because the same claim is both `bottomLine[0]` and the first claim of the first section; and the "Keep in mind" repeats came from limitation lines and per-claim caveats being rendered one by one.

## What changed

* **One column** (max 760px) with a slim sticky table of contents beside it from `xl`, and a "Jump to" menu below that. Right panel, Activity tab, question chip row, tinted cards and the sticky bar are gone.
* **Header:** question, one meta line (`Deep · 28 Nov 2026 · 12 sources cited · 5 credits used`), ONE status label (`Complete`, `Partly answered`, `Stopped early: budget reached`, `Failed`, `Cancelled`), evidence strength as plain text beside it, ONE filled button (`Research remaining N questions` when the run can be continued, else `Export report`; `Retry search · free` for an off-topic run), then `Sources (N)` and `More` (Export, Find gaps, Save accepted sources, Download evidence package, Start new research from this, Edit question, New research, Full academic report). A stopped/failed/cancelled run gets a one-line banner above the answer.
* **Answer block:** Bottom line with chips; "Keep in mind" deduplicated with counts (three lines max, the rest behind Details; the abstract-only note is plain text); Key findings grouped by question, chips on every sentence, the bottom-line sentence not repeated, first five shown with "Show N more".
* **Evidence against, merged:** one collapsed section with the count in its header and the first item as a preview. Text labels "Contradicts" / "No effect" instead of coloured cards. A no-effect item with no statement of its own shows title + year + chip, never "Found no effect on: <question>". A sentence already quoted in Key findings is shown as its chip only.
* **Evidence by question:** accordion (buttons, `aria-expanded`), compact single-line rows, quote only when one exists, labels only for exceptions (Contradicts, No effect, Abstract only). Unresearched questions are one muted line each in one block.
* **Sources:** one component, `SourceList`, used by the drawer, the accordion rows and References. The drawer (right, full-screen sheet below 768px, Esc closes, focus returns) opens from any chip, row or reference (scrolled to and marking that source) or from `Sources (N)`. Rows keep Details (the existing verification card with exclude / restore / use as evidence) and get a `Cite` button (adds to references).
* **Gaps** (`What this does not cover`), **How this was researched** (funnel, queries; provider diagnostics behind "Technical details"; the evidence package is fetched on first open).
* **Full academic report:** only from More. When the validator's code dump comes back it shows one line, "The report didn't pass automatic checks and wasn't saved.", with Try again, and the codes in a collapsed "Technical details". A plain-words failure reason (for example "needs at least 3 verified sources") is still shown as written. Nothing is logged.
* **Counts:** `lib/deepResearchCounts.ts` (`useDeepResearchCounts`, `partitionSources`) is the only place numbers come from; no component counts anything.

## Decisions to review

1. **Drawer chips are a partition, so "Cited" can be smaller than the header's "N sources cited".** The server's counts overlap, and the chips must sum to the total. Each source is filed once, with counter-evidence first: a cited source that contradicts the question is listed under Contradicts, never under Cited. The drawer says so when it applies ("6 cited sources are listed under Contradicts or No effect"). Header and funnel use the server's `cited`. Easy to flip if you would rather file by Cited first.
2. **`Save accepted sources (N)`** keeps the existing set (accepted, verified, not already in references) and is labelled for what it is. It is not reconciled with the counts hook; there is a `TODO(backend)` at the menu item. No number was invented.
3. **"screened" is not in the funnel.** The server gives found / relevant / accepted / cited; I show Found, Off-topic, Left out, Accepted, Cited, Contradict, No effect, the fixed labels from the brief.
4. **"Abstract only" is shown literally per the brief** on any accepted source whose full text was not read. On older sessions that is most rows; if it reads as noise, drop it from the compact rows and keep it in the drawer.
5. **Evidence strength** is the server's value as one text line next to the status; it is omitted when the server sent none.
6. **Follow-up box** ("Ask a follow-up") is kept at the bottom as a plain section; the brief did not mention it.
7. **Search counts in the "How this was researched" header** show `searchesRun` from the session until the evidence package loads, then "3 searches · 5 AI calls · 64 seconds". Those figures come from the evidence package's `usage`, not from the session.

## Removed

`ResultsPanel`, `QuestionsSection`, `DeepResearchReportView` (and its test), `CaveatLine`, `SourceRow`, `SearchLog`, `ProgressSteps`, `CountsLine`, `StanceMarker`, `DisagreesBadge`. Pure helpers in `lib/deepResearchView.ts` that nothing on this page uses any more (`filterSources`, `outlineItems`, ...) were left in place with their tests.

## Tests

* New: `deepResearchCounts.test.ts` (reference fixture: chips 6 + 2 + 4 + 19 + 82 + 30 = 143), `deepResearchResultsView.test.ts` (notice dedupe: three identical notices become one line with 3; status mapping; finding / evidence-against rules), `DeepResearchResults.interaction.test.tsx` (accordion toggle, chip opens the drawer at the right source, Esc, More menu actions, evidence-against expand, Outline jumps open a collapsed section, header / drawer / method numbers agree, report-failure state), and a rewritten `DeepResearchResults.test.tsx` / `DeepResearchLayout.test.tsx` (one filled button, no sticky bar, no right panel, empty sections omitted, stopped-early banner).
* The 17 Deep Research test files pass (269 tests). The frontend `tsc` check is clean for these files. Full-suite run not done in this session.
* Fixture: `src/test/deepResearchReferenceFixture.ts`, shaped like session `8e02eff4-…` (143 / 42 / 12 / 2 / 4 / 19 / 82, 2 of 6 questions not researched). The real session was not opened: it needs the backend, so the screenshots are of this fixture.

## Backend follow-ups (not in this PR)

* "Unknown authors" on reference [8]: author metadata is missing for that record (the page shows what the record has).
* The bottom line is weaker than the evidence beneath it (a systematic review, [12], found no effect, yet the answer reads "some sources indicate…"): report-restructure work in `DeepResearchReport.cs`.
* No-effect items with no statement of their own: the backend should supply the source's statement or quote.
* Why "Save sources" was 34 while 42 are accepted and 12 cited: it is accepted + verified + not yet saved; the server could return that number.
