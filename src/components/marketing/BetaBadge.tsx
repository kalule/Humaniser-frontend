/** The in-app badge (TOOLS[id].badge), styled for the homepage: navy text on a pale gold tint, used sparingly. */
export function BetaBadge({ label }: { label?: string }) {
  if (!label) return null
  return <span className="shrink-0 rounded-full border border-brand-gold bg-[color-mix(in_srgb,var(--brand-gold)_18%,white)] px-2 py-0.5 text-[11px] font-semibold text-brand-navy">{label}</span>
}
