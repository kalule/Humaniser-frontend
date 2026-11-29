interface Props {
  /** e.g. "Setup step 4 of 5". Rendered uppercase. */
  eyebrow: string
  title: string
  subtitle?: string
}

/** The one heading block for a wizard step. Cards below it start with the actual controls. */
export function StepHeader({ eyebrow, title, subtitle }: Props) {
  return (
    <header className="max-w-3xl mx-auto mb-4">
      <p className="text-[11px] uppercase tracking-[0.08em] mb-1" style={{ color: 'var(--text-muted)' }}>{eyebrow}</p>
      <h2 className="text-[18px] font-medium" style={{ color: 'var(--text-primary)' }}>{title}</h2>
      {subtitle && <p className="text-[13px] mt-1" style={{ color: 'var(--text-secondary)' }}>{subtitle}</p>}
    </header>
  )
}
