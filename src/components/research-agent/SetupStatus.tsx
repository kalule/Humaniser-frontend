import { AlertTriangle, Check, CircleDashed, Clock } from 'lucide-react'
import { STEP_STATUS_TEXT, type StepStatus } from '../../lib/setupStepStatus'

const STYLE: Record<StepStatus, { color: string; Icon: typeof Check }> = {
  'prefilled-review': { color: 'var(--color-purple-text)', Icon: CircleDashed },
  confirmed:          { color: 'var(--color-green-text)',  Icon: Check },
  'needs-attention':  { color: 'var(--color-amber-text)',  Icon: AlertTriangle },
  'out-of-date':      { color: 'var(--color-coral-text)',  Icon: Clock },
}

/** Icon plus text, so a status is never carried by colour alone. */
export function StepStatusLabel({ status, className }: { status: StepStatus; className?: string }) {
  const { color, Icon } = STYLE[status]
  return (
    <span className={className} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10, color }}>
      <Icon size={10} aria-hidden="true" />
      {STEP_STATUS_TEXT[status]}
    </span>
  )
}

function Meter({ label, value, max, name, complete }: { label: string; value: number; max: number; name: string; complete?: boolean }) {
  return (
    <div>
      <p style={{ fontSize: 11, color: 'var(--text-secondary)', marginBottom: 3 }}>{label}</p>
      <div
        className="rounded-full overflow-hidden"
        style={{ height: 4, background: 'var(--border-hairline)' }}
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-label={name}
        aria-valuetext={label}
      >
        <div
          className="h-full rounded-full"
          style={{ width: `${max > 0 ? (value / max) * 100 : 0}%`, background: complete ? 'var(--color-green)' : 'var(--color-purple)', transition: 'width 300ms ease' }}
        />
      </div>
    </div>
  )
}

export function ProgressMeters({ confirmed, setupTotal, pct, approved, total, allApproved }: {
  confirmed: number; setupTotal: number; pct: number; approved: number; total: number; allApproved: boolean
}) {
  return (
    <div className="space-y-2">
      <Meter name="Setup steps confirmed" value={confirmed} max={setupTotal} label={`Setup: ${confirmed} of ${setupTotal} confirmed`} />
      <Meter
        name="Proposal chapters approved" value={pct} max={100}
        complete={allApproved}
        label={allApproved ? `Proposal: ${pct}%, all chapters approved` : `Proposal: ${pct}%, ${approved} of ${total} chapters approved`}
      />
    </div>
  )
}
