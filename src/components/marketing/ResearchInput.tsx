import { useId, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useAuthStore } from '../../store/authStore'
import { useIsToolEnabled } from '../../config/features'
import {
  availableResearchStartOptions, researchStartPath, validateTopic, TOPIC_MAX_LENGTH, type ResearchStartKind,
} from '../../lib/researchStart'
import { savePendingIntent } from '../../lib/pendingIntent'
import { track } from '../../lib/analytics'
import { AUTH_LINKS, FREE_START_NOTE } from '../../content/home/site'
import { ctaClass } from './styles'

/**
 * The hero's topic box. Signed in: opens the chosen tool with the topic. Signed out: keeps the intent for this
 * tab and goes to register; GuestRoute brings them to the tool once their account exists (or they log in).
 */
export function ResearchInput() {
  const navigate = useNavigate()
  const isAuthenticated = useAuthStore(s => s.isAuthenticated)
  const isEnabled = useIsToolEnabled()
  const options = useMemo(() => availableResearchStartOptions(isEnabled), [isEnabled])
  const [topic, setTopic] = useState('')
  const [kind, setKind] = useState<ResearchStartKind>(options[0]?.kind ?? 'sources')
  const [error, setError] = useState<string | null>(null)
  const ids = { topic: useId(), kind: useId(), error: useId(), outcome: useId() }

  if (options.length === 0) return null
  const selected = options.find(o => o.kind === kind) ?? options[0]

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    track({ name: 'hero_cta_click', signedIn: isAuthenticated, kind: selected.kind })
    const problem = validateTopic(topic)
    if (problem) { setError(problem); document.getElementById(ids.topic)?.focus(); return }
    const path = researchStartPath(selected.kind, topic)
    track({ name: 'topic_submit', kind: selected.kind, signedIn: isAuthenticated })
    if (isAuthenticated) { navigate(path); return }
    savePendingIntent(path)
    navigate(AUTH_LINKS.register, { state: { from: path } })
  }

  return (
    <form onSubmit={submit} noValidate aria-label="Start your research" className="rounded-xl border border-brand-grey bg-white p-4 shadow-elevated sm:p-5">
      <label htmlFor={ids.topic} className="block text-[15px] font-semibold text-brand-navy">Your research topic or question</label>
      <textarea
        id={ids.topic}
        rows={2}
        value={topic}
        maxLength={TOPIC_MAX_LENGTH + 50}
        onChange={e => { setTopic(e.target.value); if (error) setError(null) }}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit() } }}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? ids.error : ids.outcome}
        placeholder="For example: how does remote work affect employee wellbeing in small firms?"
        className="mt-2 block w-full resize-none rounded-lg border border-brand-border-input bg-white px-3 py-2.5 text-[15px] text-brand-slate placeholder:text-brand-slate-muted focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-brand-teal-tint"
      />
      {error ? <p id={ids.error} role="alert" className="mt-1.5 text-[14px] font-medium text-red-text">{error}</p> : null}

      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="sm:flex-1">
          <label htmlFor={ids.kind} className="block text-[14px] font-medium text-brand-slate">What do you want to do?</label>
          <select
            id={ids.kind}
            value={selected.kind}
            onChange={e => setKind(e.target.value as ResearchStartKind)}
            className="mt-1 block min-h-[44px] w-full rounded-lg border border-brand-border-input bg-white px-3 text-[15px] text-brand-slate focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-brand-teal-tint"
          >
            {options.map(o => <option key={o.kind} value={o.kind}>{o.label}</option>)}
          </select>
        </div>
        <button type="submit" className={ctaClass}>
          {isAuthenticated ? 'Continue' : 'Start free'} <ArrowRight size={16} aria-hidden />
        </button>
      </div>

      <p id={ids.outcome} className="mt-3 text-[14px] text-brand-slate-muted">
        {selected.outcome}{' '}
        {isAuthenticated ? 'Nothing runs until you choose to start.' : `${FREE_START_NOTE} Create your account and we bring your topic with you.`}
      </p>
    </form>
  )
}
