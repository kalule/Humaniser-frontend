export interface ExportSummaryInput {
  thesis:         boolean
  setupConfirmed: number
  setupTotal:     number
  chaptersApproved: number
  chaptersTotal:    number
}

export interface ExportSummary {
  /** True when setup is confirmed and every chapter is approved: the whole document exists. */
  complete: boolean
  label:    string
  /** What will be exported, for the button's popover. Null when the document is complete. */
  note:     string | null
}

/**
 * The Export button says what it exports. "Export .docx" is only honest once the whole document exists; before that
 * it is a draft of what has been written so far.
 */
export function exportSummary(s: ExportSummaryInput): ExportSummary {
  const complete = s.setupConfirmed >= s.setupTotal && s.chaptersTotal > 0 && s.chaptersApproved >= s.chaptersTotal
  const noun = s.thesis ? 'thesis' : '.docx'
  if (complete) return { complete, label: s.thesis ? 'Export thesis' : 'Export .docx', note: null }
  const setup = s.setupConfirmed >= s.setupTotal
    ? 'Setup is complete.'
    : `Setup: ${s.setupConfirmed} of ${s.setupTotal} steps confirmed.`
  return {
    complete,
    label: s.thesis ? 'Export draft thesis' : 'Export draft .docx',
    note: `Exports your ${noun === '.docx' ? 'document' : 'thesis'} as it stands. ${s.chaptersApproved} of ${s.chaptersTotal} chapters are approved. ${setup} Sections that are not written yet will be missing.`,
  }
}
