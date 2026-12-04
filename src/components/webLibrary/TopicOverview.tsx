import { Layers } from 'lucide-react'
import type { SearchTopic } from '../../api/webLibrary'
import { cn } from '../../lib/utils'

/**
 * How a search's results split across OpenAlex topics ("Artificial intelligence in education · 34"), each one a button that narrows the
 * results to that topic; pressed again, it shows them all. The counts come from the server before any topic filter, so every topic stays
 * visible while one is picked. Hidden when the results fall under fewer than two topics and none is picked: a single topic says nothing.
 */
export function TopicOverview({ topics, active, onPick }: { topics: SearchTopic[]; active?: string; onPick: (topic: string | undefined) => void }) {
  if (topics.length < 2 && !active) return null
  return (
    <div role="group" aria-label="Topics in these results" className="flex w-full flex-wrap items-center gap-1.5 text-[12px] text-slate-600">
      <Layers size={13} className="text-slate-500" aria-hidden />
      <span>Topics in these results:</span>
      {topics.map(t => {
        const pressed = active?.toLowerCase() === t.name.toLowerCase()
        return (
          <button
            key={t.name}
            type="button"
            aria-pressed={pressed}
            title={t.field ? `${t.name} (${t.field})` : t.name}
            onClick={() => onPick(pressed ? undefined : t.name)}
            className={cn(
              'min-h-[26px] rounded-full border px-2.5 text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-accent/40',
              pressed ? 'border-purple-accent bg-purple-tint/50 font-medium text-purple-deep' : 'border-slate-200 text-slate-700 hover:bg-slate-50',
            )}
          >
            {t.name} <span className="text-slate-500">· {t.count}</span>
          </button>
        )
      })}
    </div>
  )
}
