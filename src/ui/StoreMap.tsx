import { useEffect, useState } from 'react'
import { NODES } from '../core/world.ts'
import type { NodeId } from '../core/world.ts'
import { TALL, WIDE } from './geometry.ts'

export type Lamp = 'unknown' | 'fine' | 'trouble'
interface Props {
  lamps: Partial<Record<NodeId, Lamp>>
  suspicion?: Partial<Record<NodeId, number>>
  agentAt?: NodeId | null
  selected?: NodeId | null
  blamed?: NodeId | null
  flag?: { node: NodeId; text: string } | null
  onPick: (id: NodeId) => void
  hint: string
}
const LAMP_TEXT: Record<Lamp, string> = { unknown: 'not checked yet', fine: 'looks fine', trouble: 'has trouble' }
function useNarrow() {
  const q = '(max-width: 720px)'
  const [narrow, set] = useState(() => matchMedia(q).matches)
  useEffect(() => { const m = matchMedia(q), f = () => set(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [])
  return narrow
}
export function StoreMap({ lamps, suspicion = {}, agentAt, selected, blamed, flag, onPick, hint }: Props) {
  const g = useNarrow() ? TALL : WIDE
  const { w, h } = g
  return (
    <svg className="map" viewBox={g.box} role="group" aria-label={`Map of the store's services. ${hint}`}>
      {g.tracks.map((t) => (
        <polyline key={t.from + t.to} className={`track ${lamps[t.from] === 'trouble' && lamps[t.to] === 'trouble' ? 'bad' : ''}`} points={t.d.map((p) => p.join()).join(' ')} />
      ))}
      {NODES.map((n) => {
        const [x, y] = g.at[n.id], lamp = lamps[n.id] ?? 'unknown', isBlamed = blamed === n.id
        const doubt = suspicion[n.id] ?? 0
        return (
          <g key={n.id} className={`plate ${lamp} ${isBlamed ? 'blamed' : ''} ${selected === n.id ? 'selected' : ''} ${n.external ? 'external' : ''}`} transform={`translate(${x - w / 2} ${y - h / 2})`}
            role="button" tabIndex={0} aria-label={`${n.label}: ${n.what}. ${LAMP_TEXT[lamp]}`} aria-pressed={selected === n.id}
            onClick={() => onPick(n.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(n.id) } }}>
            <rect className="face" width={w} height={h} rx={3} />
            <rect className="doubt" x={0} y={h - 4} width={w * doubt} height={4} />
            <circle className="lamp" cx={w > 100 ? 17 : 11} cy={h / 2} r={w > 100 ? 6 : 4.5} />
            <text x={w > 100 ? 31 : 20} y={h / 2} dy=".34em" fontSize={g.font - (n.label.length > 10 ? (w > 100 ? 1 : 2.4) : 0)}>{n.label}</text>
          </g>
        )
      })}
      {agentAt && <rect className="agent" x={-w / 2 - 6} y={-h / 2 - 6} width={w + 12} height={h + 12} rx={7} style={{ transform: `translate(${g.at[agentAt][0]}px, ${g.at[agentAt][1]}px)` }} />}
      {flag && (() => {
        const [x, y] = g.at[flag.node], fw = flag.text.length * g.font * 0.47 + 14, fx = Math.min(Math.max(x - w / 2, 2), +g.box.split(' ')[2] - fw - 2)
        return <g className="flag" transform={`translate(${fx} ${y + h / 2 + 3})`}><rect width={fw} height={g.font + 7} rx={2} /><text x={7} y={(g.font + 7) / 2} dy=".34em" fontSize={g.font - 2.5}>{flag.text}</text></g>
      })()}
    </svg>
  )
}
