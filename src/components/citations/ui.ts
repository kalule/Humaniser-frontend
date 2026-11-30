import type { CitationSource } from '../../types/citation'

const ring = 'outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/60 focus-visible:ring-offset-1'

// Disabled states use slate-200 / slate-600 (about 5:1) instead of a pale tint, so they stay readable (WCAG AA).
export const cls = {
  primary: `inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-purple-accent px-4 text-[13px] font-medium text-white hover:bg-purple-deep disabled:cursor-not-allowed disabled:bg-purple-tint disabled:text-purple-deep ${ring}`,
  // Explicit state classes (not just CSS variants) so each state is visible in the markup and testable.
  primaryDisabled: `inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-purple-tint px-4 text-[13px] font-medium text-purple-deep cursor-not-allowed ${ring}`,
  primaryLoading: `inline-flex h-9 cursor-wait items-center justify-center gap-2 rounded-lg bg-purple-accent px-4 text-[13px] font-medium text-white ${ring}`,
  secondary: `inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-[12px] font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 aria-disabled:cursor-not-allowed aria-disabled:text-slate-500 ${ring}`,
  ghost: `inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] font-medium text-purple-deep hover:bg-purple-tint disabled:text-slate-500 ${ring}`,
  input: `w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[13px] text-slate-900 placeholder:text-slate-500 focus:border-purple-accent focus:ring-2 focus:ring-purple-accent/30 outline-none`,
  label: 'text-[12px] font-medium text-slate-700',
  section: 'text-[12px] font-semibold uppercase tracking-wide text-slate-600',
  focus: ring,
}

export const SOURCE_LABEL: Record<CitationSource, string> = {
  crossref: 'Crossref',
  'page-metadata': 'Page metadata',
  'parsed-text': 'Parsed from text',
}
