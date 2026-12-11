import { useCallback } from 'react'
import { useConfirm } from '../components/ui/ConfirmDialog'

import { ExportBlockedError, type ExportBlockingIssue } from './exportBlocked'

export const reportAcknowledgePrompt = (count: number) =>
  `${count} ${count === 1 ? 'issue is' : 'issues are'} open in the report. Export anyway? This is recorded.`

export const ISSUES_LISTED = 8

function IssueList({ issues }: { issues: ExportBlockingIssue[] }) {
  const shown = issues.slice(0, ISSUES_LISTED)
  return <div className="space-y-2">
    <p>{reportAcknowledgePrompt(issues.length)}</p>
    {shown.length > 0 && <ul className="list-disc space-y-1 pl-5 text-left" aria-label="Open issues">
      {shown.map((i, n) => <li key={n}>
        {i.sectionTitle ? <span className="font-medium">{i.sectionTitle}: </span> : null}{i.message}
      </li>)}
    </ul>}
    {issues.length > shown.length && <p className="text-xs text-slate-500">and {issues.length - shown.length} more</p>}
    <p className="text-xs text-slate-500">The file is marked as a draft.</p>
  </div>
}

/**
 * Runs `call(false)`; when the server refuses with acknowledgeable issues, lists them in a confirm dialog and, on
 * "Export anyway", runs `call(true)`. Resolves true when a file was exported, false when the student cancelled.
 * Any other error is rethrown. Render `dialog` once in the component.
 */
export function useAcknowledgedExport() {
  const { confirm, dialog } = useConfirm()
  const run = useCallback(async (call: (acknowledgeIssues: boolean) => Promise<void>): Promise<boolean> => {
    try {
      await call(false)
      return true
    } catch (err) {
      if (!(err instanceof ExportBlockedError)) throw err
      const ok = await confirm({
        title: 'Export with open issues?',
        message: <IssueList issues={err.issues} />,
        confirmLabel: 'Export anyway',
        cancelLabel: 'Cancel',
        tone: 'warning',
      })
      if (!ok) return false
      await call(true)
      return true
    }
  }, [confirm])
  return { run, dialog }
}
