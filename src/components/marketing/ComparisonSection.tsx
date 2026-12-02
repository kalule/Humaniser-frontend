import { Check, Minus } from 'lucide-react'
import { COMPARISON } from '../../content/home/sections'
import { BRAND_NAME } from '../../content/home/site'
import { Section } from './Section'

/** One workspace against a general chatbot plus separate tools. No competitor names or logos. */
export function ComparisonSection() {
  return (
    <Section id="compare" eyebrow="Not another chatbot" title="One workspace, not a pile of tabs"
      intro="A general chatbot can write fluent text. Academic work also needs real sources, checked citations and a record of how you got there.">
      {/* Visual: many scattered tabs versus one connected workspace (drawn in CSS, decorative). */}
      <div aria-hidden className="mb-10 grid gap-4 sm:grid-cols-2">
        <div className="relative h-40 overflow-hidden rounded-xl border border-dashed border-brand-border-input bg-white">
          {['Chatbot', 'Search engine', 'Reference manager', 'Grammar tool', 'Notes', 'Email from supervisor'].map((t, i) => (
            <span key={t} className="absolute rounded-md border border-brand-grey bg-brand-page px-2.5 py-1 text-[12px] text-brand-slate-muted shadow-sm"
              style={{ left: `${8 + (i % 3) * 30}%`, top: `${14 + Math.floor(i / 3) * 42 + (i % 2) * 8}%`, transform: `rotate(${(i % 3) * 3 - 3}deg)` }}>{t}</span>
          ))}
        </div>
        <div className="flex h-40 items-center justify-center rounded-xl border border-brand-teal bg-brand-teal-tint">
          <div className="flex items-center gap-2 text-[13px] font-medium text-brand-navy">
            {['Find', 'Write', 'Improve', 'Verify'].map((t, i) => (
              <span key={t} className="flex items-center gap-2">
                <span className="rounded-md bg-white px-2.5 py-1 shadow-sm">{t}</span>
                {i < 3 ? <span className="h-0.5 w-4 bg-brand-teal" /> : null}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-brand-grey bg-white">
        <table className="w-full border-collapse text-left text-[15px]">
          <caption className="sr-only">{BRAND_NAME} compared with a general chatbot plus separate tools</caption>
          <thead className="bg-brand-page text-[14px]">
            <tr>
              <th scope="col" className="hidden p-4 font-semibold text-brand-navy md:table-cell md:w-1/4"><span className="sr-only">Topic</span></th>
              <th scope="col" className="p-4 font-semibold text-brand-teal">{BRAND_NAME}</th>
              <th scope="col" className="p-4 font-semibold text-brand-slate-muted">General chatbot + separate tools</th>
            </tr>
          </thead>
          <tbody>
            {COMPARISON.map(r => (
              <tr key={r.topic} className="border-t border-brand-grey align-top">
                <th scope="row" className="hidden p-4 font-semibold text-brand-navy md:table-cell">{r.topic}</th>
                <td className="p-4 text-brand-slate">
                  <span className="mb-1 block text-[13px] font-semibold text-brand-navy md:hidden">{r.topic}</span>
                  <span className="flex gap-2"><Check size={18} className="mt-0.5 shrink-0 text-brand-teal" aria-hidden />{r.workspace}</span>
                </td>
                <td className="p-4 text-brand-slate-muted">
                  <span className="mb-1 block text-[13px] md:hidden">&nbsp;</span>
                  <span className="flex gap-2"><Minus size={18} className="mt-0.5 shrink-0" aria-hidden />{r.fragmented}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  )
}
