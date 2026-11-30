const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * "1 Dec 2010" when the day is known, "Dec 2010" for a month, the year alone when that is all there is.
 * Reads the date's own digits, so a time zone can never shift the day.
 */
export function formatPublicationDate(date?: string | null, year?: number | null): string | null {
  const m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/.exec(date?.trim() ?? '')
  if (m) {
    const month = m[2] ? Number(m[2]) : 0
    const day = m[3] ? Number(m[3]) : 0
    if (month >= 1 && month <= 12) return day >= 1 && day <= 31 ? `${day} ${MONTHS[month - 1]} ${m[1]}` : `${MONTHS[month - 1]} ${m[1]}`
    return m[1]
  }
  return year ? String(year) : null
}
