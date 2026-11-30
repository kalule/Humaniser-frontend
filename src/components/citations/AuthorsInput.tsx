import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react'
import type { CitationAuthor } from '../../types/citation'
import { cls } from './ui'

interface Row { key: number; family: string; given: string }

const given = (a: CitationAuthor) => [a.firstName, a.middleInitial].filter(Boolean).join(' ')
/** First word is the first name; the rest are middle names or initials. Same split the importers use. */
const toAuthor = (r: Row): CitationAuthor => {
  const [firstName = '', ...rest] = r.given.split(' ').filter(Boolean)
  return { firstName, middleInitial: rest.join(' '), lastName: r.family.trim() }
}
const same = (a: CitationAuthor[], b: CitationAuthor[]) => JSON.stringify(a) === JSON.stringify(b)

interface Props { id: string; authors: CitationAuthor[]; onChange: (a: CitationAuthor[]) => void }

/** One row per author (Surname, Given) with add, remove and reorder. Edits the same CitationAuthor[] model. */
export function AuthorsInput({ id, authors, onChange }: Props) {
  const next = useRef(0)
  const mk = (a?: CitationAuthor): Row => ({ key: next.current++, family: a?.lastName ?? '', given: a ? given(a) : '' })
  const [rows, setRows] = useState<Row[]>(() => authors.map(a => mk(a)))
  const focusLast = useRef(false)
  const list = useRef<HTMLDivElement>(null)

  // Resync when the authors change from outside (a lookup, a one-click fix); keep half-typed rows otherwise.
  useEffect(() => {
    const mine = rows.map(toAuthor).filter(a => a.lastName)
    if (!same(mine, authors)) setRows(authors.map(a => mk(a)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authors])
  useEffect(() => {
    if (focusLast.current) { focusLast.current = false; list.current?.querySelectorAll<HTMLInputElement>('input[data-family]')?.item(rows.length - 1)?.focus() }
  }, [rows.length])

  const commit = (r: Row[]) => { setRows(r); onChange(r.map(toAuthor).filter(a => a.lastName)) }
  const edit = (key: number, patch: Partial<Row>) => commit(rows.map(r => (r.key === key ? { ...r, ...patch } : r)))
  const move = (i: number, d: -1 | 1) => { const r = [...rows]; [r[i], r[i + d]] = [r[i + d], r[i]]; commit(r) }
  const btn = `inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 disabled:text-slate-400 disabled:hover:bg-transparent ${cls.focus}`

  return (
    <div ref={list} role="group" aria-labelledby={`${id}-label`} className="space-y-2">
      {rows.map((r, i) => (
        <div key={r.key} className="flex items-center gap-2">
          <input data-family className={cls.input} aria-label={`Author ${i + 1} surname`} placeholder="Surname" value={r.family}
            id={i === 0 ? id : undefined} onChange={e => edit(r.key, { family: e.target.value })} />
          <input className={cls.input} aria-label={`Author ${i + 1} given names`} placeholder="Given names" value={r.given}
            onChange={e => edit(r.key, { given: e.target.value })} />
          <button type="button" className={btn} aria-label={`Move author ${i + 1} up`} title="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={13} aria-hidden /></button>
          <button type="button" className={btn} aria-label={`Move author ${i + 1} down`} title="Move down" disabled={i === rows.length - 1} onClick={() => move(i, 1)}><ArrowDown size={13} aria-hidden /></button>
          <button type="button" className={btn} aria-label={`Remove author ${i + 1}`} title="Remove" onClick={() => commit(rows.filter(x => x.key !== r.key))}><X size={13} aria-hidden /></button>
        </div>
      ))}
      <button type="button" className={cls.ghost} onClick={() => { focusLast.current = true; commit([...rows, mk()]) }}><Plus size={13} aria-hidden /> Add author</button>
    </div>
  )
}
