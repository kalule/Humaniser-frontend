/** Copy a formatted reference as rich text (for Word and Docs) and plain text, falling back to plain text only. */
export async function copyFormatted(text: string, html?: string | null): Promise<void> {
  const Item = (globalThis as { ClipboardItem?: typeof ClipboardItem }).ClipboardItem
  if (html && Item && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([new Item({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([text], { type: 'text/plain' }),
      })])
      return
    } catch { /* fall through to plain text */ }
  }
  await navigator.clipboard.writeText(text)
}
