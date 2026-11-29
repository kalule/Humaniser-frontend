export type SaveStatusKind = 'saving' | 'saved' | 'failed'

/**
 * The editor's save status. `failed` wins (the student must act), then anything not yet on the server counts as
 * saving: an edit waiting for its autosave debounce is still on its way.
 */
export function deriveSaveStatus(s: { isSaving: boolean; isDirty: boolean; failed: boolean }): SaveStatusKind {
  if (s.failed) return 'failed'
  if (s.isSaving || s.isDirty) return 'saving'
  return 'saved'
}

export const SAVE_STATUS_TEXT: Record<SaveStatusKind, string> = {
  saving: 'Saving…',
  saved:  'Saved',
  failed: 'Not saved',
}
