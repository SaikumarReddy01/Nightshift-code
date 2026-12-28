import experience from '../generated/experience.json'
import lines from '../generated/lines.json'
import results from '../generated/results.json'
import { SUSPECTS, buildBrain, causeText } from '../core/agent.ts'
import type { Experience, Suspect } from '../core/agent.ts'
import { nodeOf } from '../core/world.ts'
import type { NodeId } from '../core/world.ts'
import type { Score } from '../core/evals.ts'
import type { LogLine } from '../core/sim.ts'

export const brain = buildBrain(experience as unknown as Experience)
const known = lines as Record<string, number[]>
/** The demo's log lines were read by the transformer when the site was built. */
export const read = (l: LogLine) => known[l.key]
export interface Results {
  builtAt: string; practice: number; test: number
  reader: { taught: number; unread: number; transformer: number; wordCount: number; transformerPractice: number; wordCountPractice: number }
  strategies: Record<'nightshift' | 'chase' | 'runbook' | 'random', Score>
  wordCountReader: Score; noisy: Score; unseen: Score
}
export const RESULTS = results as unknown as Results

export const pct = (x: number) => (x > 0.99 && x < 1 ? '99%' : x > 0 && x < 0.01 ? '<1%' : `${Math.round(x * 100)}%`)
export const clock = (s: number) => { const m = Math.floor(s / 60), r = Math.round(s % 60); return m ? `${m} min${r ? ` ${r} s` : ''}` : `${r} s` }
export const name = (id: NodeId) => nodeOf(id).label
export const capital = (s: string) => s[0].toUpperCase() + s.slice(1)
export const suspectText = (s: Suspect) => capital(causeText(s).replace(/^an? /, ''))
export function ranked(belief: Float64Array, n: number) {
  return [...belief.keys()].sort((a, b) => belief[b] - belief[a]).slice(0, n).map((i) => ({ suspect: SUSPECTS[i], p: belief[i] }))
}
export function suspicion(belief: Float64Array): Partial<Record<NodeId, number>> {
  const out: Partial<Record<NodeId, number>> = {}
  SUSPECTS.forEach((s, i) => { out[s.node] = (out[s.node] ?? 0) + belief[i] })
  return out
}
