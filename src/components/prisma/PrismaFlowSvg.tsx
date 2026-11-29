import type React from 'react'
import { neighbourBox, type PrismaLayout } from '../../lib/prismaLayout'
import { SVG_FONT_FAMILY } from '../../lib/svgText'

const INK = '#1f2937'
const MUTED = '#475569'
const BOX_STROKE = '#334155'
const PHASE_FILL = '#c6dbef'
const PHASE_INK = '#08306b'
const NOT_REACHED_FILL = '#f1f5f9'
const ISSUE = '#b45309'
const FOCUS = '#7c3aed'

const LINE_FILL: Record<string, string> = { heading: INK, count: INK, detail: '#374151', muted: MUTED }

export interface PrismaSvgInteraction {
  focusedId:   string | null
  /** Boxes the counts check flags. Marked with an icon and the word "Check", never by colour alone. */
  flaggedIds:  Set<string>
  /** Boxes produced by the workspace's current step. */
  currentIds:  Set<string>
  onFocusBox:  (id: string) => void
  onOpenBox:   (id: string) => void
}

/**
 * The PRISMA 2020 flow as a standalone SVG: inline presentation attributes only (no CSS classes), so the serialised file and the PNG
 * render exactly like the on-screen figure. With `interaction`, each box is a focusable button (arrow keys move between boxes,
 * Enter or Space opens the records behind it); without it, the same figure is drawn for export.
 */
export function PrismaFlowSvg({ layout, svgRef, interaction, scale = 1 }: {
  layout: PrismaLayout
  svgRef?: React.Ref<SVGSVGElement>
  interaction?: PrismaSvgInteraction
  scale?: number
}) {
  const onKey = (e: React.KeyboardEvent, id: string) => {
    if (!interaction) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      interaction.onOpenBox(id)
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      const next = neighbourBox(layout, id, e.key)
      if (next) {
        interaction.onFocusBox(next)
        const el = ((e.currentTarget as SVGGraphicsElement).ownerSVGElement ?? e.currentTarget.parentElement)?.querySelector<SVGGElement>(`[data-box="${next}"]`)
        el?.focus()
      }
    }
  }

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      width={interaction ? layout.width * scale : '100%'}
      height={interaction ? layout.height * scale : undefined}
      role={interaction ? 'group' : 'img'}
      aria-label="PRISMA 2020 flow diagram"
      fontFamily={SVG_FONT_FAMILY}
      style={interaction ? { display: 'block' } : { maxWidth: layout.width, height: 'auto', display: 'block' }}
    >
      <title>PRISMA 2020 flow diagram</title>
      <defs>
        <marker id="prisma-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill={BOX_STROKE} />
        </marker>
      </defs>
      <rect x={0} y={0} width={layout.width} height={layout.height} fill="#ffffff" />

      {layout.phases.map(p => (
        <g key={p.label}>
          <rect x={p.x} y={p.y} width={p.width} height={p.height} rx={8} fill={PHASE_FILL} />
          <text
            x={p.x + p.width / 2}
            y={p.y + p.height / 2}
            transform={`rotate(-90 ${p.x + p.width / 2} ${p.y + p.height / 2})`}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={13}
            fontWeight={700}
            fill={PHASE_INK}
          >
            {p.label}
          </text>
        </g>
      ))}

      {layout.arrows.map((a, i) => (
        <polyline
          key={i}
          points={a.points.map(([x, y]) => `${x},${y}`).join(' ')}
          fill="none"
          stroke={BOX_STROKE}
          strokeWidth={1.5}
          markerEnd="url(#prisma-arrow)"
        />
      ))}

      {layout.boxes.map(b => {
        const flagged = interaction?.flaggedIds.has(b.id) ?? false
        const current = interaction?.currentIds.has(b.id) ?? false
        const focused = interaction?.focusedId === b.id
        const label = `${b.label}${flagged ? '. Counts check: needs attention' : ''}${current ? '. Current step' : ''}`
        return (
          <g
            key={b.id}
            data-box={b.id}
            {...(interaction ? {
              role: 'button',
              tabIndex: 0,
              'aria-label': label,
              onClick: () => { interaction.onFocusBox(b.id); interaction.onOpenBox(b.id) },
              onFocus: () => interaction.onFocusBox(b.id),
              onKeyDown: (e: React.KeyboardEvent) => onKey(e, b.id),
              style: { cursor: 'pointer', outline: 'none' },
            } : {})}
          >
            <rect
              x={b.x} y={b.y} width={b.width} height={b.height}
              fill={b.reached ? '#ffffff' : NOT_REACHED_FILL}
              stroke={flagged ? ISSUE : BOX_STROKE}
              strokeWidth={flagged ? 2 : 1.2}
              strokeDasharray={b.reached ? undefined : '5 4'}
            />
            {current && <rect x={b.x} y={b.y} width={5} height={b.height} fill={FOCUS} />}
            {focused && (
              <rect x={b.x - 4} y={b.y - 4} width={b.width + 8} height={b.height + 8} rx={4} fill="none" stroke={FOCUS} strokeWidth={2.5} />
            )}
            {flagged && (
              <g>
                <rect x={b.x + b.width - 64} y={b.y - 9} width={60} height={18} rx={9} fill="#fffbeb" stroke={ISSUE} strokeWidth={1} />
                <text x={b.x + b.width - 34} y={b.y + 4} textAnchor="middle" fontSize={11} fontWeight={700} fill={ISSUE}>⚠ Check</text>
              </g>
            )}
            {b.lines.map((l, i) => (
              <text
                key={i}
                x={l.x}
                y={l.y}
                textAnchor={l.anchor}
                fontSize={l.fontSize}
                fontWeight={l.bold ? 700 : 400}
                fontStyle={l.kind === 'muted' ? 'italic' : 'normal'}
                fill={b.reached ? LINE_FILL[l.kind] : MUTED}
              >
                {l.text}
              </text>
            ))}
          </g>
        )
      })}

      {layout.notes.map((l, i) => (
        <text key={i} x={l.x} y={l.y} fontSize={l.fontSize} fontStyle="italic" fill={MUTED}>{l.text}</text>
      ))}
    </svg>
  )
}
