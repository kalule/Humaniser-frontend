import { EDITED_AFTER_APPROVAL_KEY, readEditedAfterApproval, serializeCodes } from './designContract'

type ContentMap = Record<string, string> | undefined | null

/** Entries to write to the project's sectionContent to mark `code` as edited after approval; null when already marked. */
export function markEditedEntries(content: ContentMap, code: string): Record<string, string> | null {
  const edited = readEditedAfterApproval(content)
  if (edited.includes(code)) return null
  return { [EDITED_AFTER_APPROVAL_KEY]: serializeCodes([...edited, code]) }
}

/** Entries to write to clear the mark (the student approved again); null when there is none. */
export function clearEditedEntries(content: ContentMap, code: string): Record<string, string> | null {
  const edited = readEditedAfterApproval(content)
  if (!edited.includes(code)) return null
  return { [EDITED_AFTER_APPROVAL_KEY]: serializeCodes(edited.filter(c => c !== code)) }
}

export const isMarkedEdited = (content: ContentMap, code: string) => readEditedAfterApproval(content).includes(code)
