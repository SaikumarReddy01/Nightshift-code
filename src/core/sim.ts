// Breaks the store in a chosen way and works out what every check would show.
import { BOTTOM_UP, CALLS, FAULT_IDS, FAULTS, LOG_CLASSES, NODES, NODE_IDS, UNSEEN, UNSEEN_IDS, faultOf, nodeOf } from './world.ts'
import type { AnyFault, LogClass, NodeId } from './world.ts'
import { CORPUS, UNSEEN_LOGS } from './logs.ts'
import { between, pick, rng } from './rng.ts'
import type { Rng } from './rng.ts'

export type ToolId = 'signals' | 'resources' | 'logs' | 'changes' | 'trace'
export interface Tool { id: ToolId; label: string; verb: string; seconds: number }
/** Seconds are assumptions about how long each check takes a person. */
export const TOOLS: Record<ToolId, Tool> = {
  signals: { id: 'signals', label: 'Speed and errors', verb: 'Check speed and errors on', seconds: 20 },
  resources: { id: 'resources', label: 'CPU, memory, disk', verb: 'Check CPU, memory and disk on', seconds: 20 },
  logs: { id: 'logs', label: 'Read logs', verb: 'Read the logs of', seconds: 60 },
  changes: { id: 'changes', label: 'Recent changes', verb: 'Look for recent changes to', seconds: 15 },
  trace: { id: 'trace', label: 'Follow a request', verb: 'Follow one request through', seconds: 45 },
}
export interface Action { id: string; tool: ToolId; node: NodeId }
export const TRACEABLE: NodeId[] = ['search', 'catalog', 'cart', 'checkout']
export const ACTIONS: Action[] = NODES.flatMap((n) => {
  const tools: ToolId[] = n.external ? ['signals'] : ['signals', 'resources', 'logs', 'changes']
  if (TRACEABLE.includes(n.id)) tools.push('trace')
  return tools.map((tool) => ({ id: `${tool}:${n.id}`, tool, node: n.id }))
})
export const actionById = new Map(ACTIONS.map((a) => [a.id, a]))

/** Each check answers a few yes/no/which questions. Their combined answer is one outcome number. */
export const FEATURES: Record<ToolId, string[][]> = {
  signals: [['ok', 'slow'], ['ok', 'errors'], ['low', 'normal', 'high']],
  resources: [['ok', 'cpu'], ['ok', 'memory'], ['ok', 'connections'], ['ok', 'disk']],
  logs: [[...LOG_CLASSES, 'unclear']],
  changes: [['none', 'deploy', 'config']],
  trace: [[...NODE_IDS, 'clean']],
}
export const encode = (tool: ToolId, values: number[]) => values.reduce((acc, v, i) => acc * FEATURES[tool][i].length + v, 0)
export function decode(tool: ToolId, outcome: number): number[] {
  const f = FEATURES[tool], out: number[] = []
  for (let i = f.length - 1; i >= 0; i--) { out[i] = outcome % f[i].length; outcome = Math.floor(outcome / f[i].length) }
  return out
}
export const outcomeCount = (tool: ToolId) => FEATURES[tool].reduce((a, f) => a * f.length, 1)

export const ALERT_NODES: NodeId[] = ['search', 'catalog', 'cart', 'checkout', 'notify', 'gateway']
export interface Health { slow: boolean; errors: boolean; traffic: 0 | 1 | 2; cpu: boolean; memory: boolean; connections: boolean; disk: boolean; change: 0 | 1 | 2 }
export interface LogLine { key: string; text: string }
export interface Incident {
  seed: number; fault: AnyFault; root: NodeId; alert: NodeId
  health: Record<NodeId, Health>
  logs: Record<NodeId, LogLine[]>
  /** What a followed request blames, for each place one can start. */
  trace: Partial<Record<NodeId, number>>
}
/** 'past' draws on every line the reader was taught with. 'test' lines are new to it. */
export type Phrasing = 'past' | 'test'
/** noise 1 is normal. 2 doubles every false alarm, red herring and missing symptom. */
export interface SimOptions { phrasing?: Phrasing; noise?: number }

export const linesOf = (cls: LogClass, set: Phrasing) => (set === 'test' ? CORPUS[cls].test : [...CORPUS[cls].fit, ...CORPUS[cls].past])
const line = (cls: LogClass, set: Phrasing, r: Rng): LogLine => {
  const lines = linesOf(cls, set), i = Math.floor(r() * lines.length)
  return { key: `${set}:${cls}:${i}`, text: lines[i] }
}

function attempt(fault: AnyFault, root: NodeId, seed: number, o: Required<SimOptions>): Incident | null {
  const r = rng(seed), f = faultOf(fault), n = o.noise
  const show = (p: number) => r() < 1 - (1 - p) * n
  const stray = (p: number) => r() < p * n
  const health = {} as Record<NodeId, Health>
  // What is truly wrong. Health is what monitoring shows, which adds false readings that do not spread.
  const real = {} as Record<NodeId, { slow: boolean; errors: boolean }>
  const logs = {} as Record<NodeId, LogLine[]>
  const spike = fault === 'traffic_spike'

  for (const id of BOTTOM_UP) {
    const self = id === root
    const deps = CALLS[id].map((c) => real[c])
    let slow = deps.some((d) => (d.slow && r() < 0.72) || (d.errors && r() < 0.35))
    let errors = deps.some((d) => (d.errors && r() < 0.7) || (d.slow && r() < 0.18))
    if (self) { slow = show(f.latency); errors = show(f.errors) }
    // A stuck reader shows up in the queue it should be emptying.
    if (fault === 'stuck_consumer' && id === 'queue') slow = r() < 0.75
    if (spike && !self) slow = slow || r() < 0.3
    real[id] = { slow, errors }
    health[id] = {
      slow: slow || stray(0.03), errors: errors || stray(0.03),
      traffic: spike ? (self ? show(0.97) : r() < 0.8) ? 2 : 1 : stray(0.04) ? 2 : 1,
      cpu: (self && show(f.cpu ?? 0)) || (spike && r() < 0.35) || stray(0.05),
      memory: (self && show(f.memory ?? 0)) || stray(0.05),
      connections: (self && show(f.connections ?? 0)) || (slow && r() < 0.12) || stray(0.03),
      disk: (self && show(f.disk ?? 0)) || stray(0.02),
      change: self && f.change && show(0.95) ? (f.change === 'deploy' ? 1 : 2) : stray(0.1) ? 1 : stray(0.05) ? 2 : 0,
    }
  }
  // When a service returns errors, shoppers give up and traffic below it drops.
  if (!spike && real[root].errors) for (const c of CALLS[root]) if (r() < 0.35) health[c].traffic = 0

  const unseen = fault in UNSEEN
  const rootLine = () => {
    if (!unseen) return line(f.log, o.phrasing, r)
    const set = UNSEEN_LOGS[fault as keyof typeof UNSEEN_LOGS], i = Math.floor(r() * set.length)
    return { key: `unseen:${fault}:${i}`, text: set[i] }
  }
  for (const id of NODE_IDS) {
    const out: LogLine[] = [line('routine', o.phrasing, r)]
    if (id === root && show(0.93)) out.push(rootLine(), rootLine())
    if (CALLS[id].includes(root)) {
      // An outside company's problem, or a refused certificate, is written down by whoever called it.
      if ((nodeOf(root).external || fault === 'expired_cert') && show(0.85)) out.push(rootLine())
      if (r() < 0.75) out.push(line('upstream_timeout', o.phrasing, r))
    } else if (id !== root && CALLS[id].some((c) => real[c].errors) && r() < 0.5) out.push(line('upstream_timeout', o.phrasing, r))
    if (fault === 'stuck_consumer' && id === 'queue' && r() < 0.8) out.push(rootLine())
    if (stray(0.07)) out.push(line(pick(r, LOG_CLASSES), o.phrasing, r))
    out.push(line('routine', o.phrasing, r))
    const seen = new Set<string>()
    logs[id] = out.filter((l) => !seen.has(l.key) && seen.add(l.key)).map((l) => ({ l, k: r() })).sort((a, b) => a.k - b.k).map((x) => x.l)
  }

  const trace: Incident['trace'] = {}
  for (const start of TRACEABLE) {
    let at: NodeId = start
    const bad = (id: NodeId) => real[id].slow || real[id].errors
    if (!bad(at)) { trace[at] = NODE_IDS.length; continue }
    for (;;) {
      const next: NodeId[] = CALLS[at].filter(bad)
      if (!next.length || stray(0.12)) break
      at = next.includes(root) ? root : pick(r, next)
      if (at === root) break
    }
    trace[start] = NODE_IDS.indexOf(at)
  }

  const upset = ALERT_NODES.filter((id) => real[id].slow || real[id].errors)
  if (!upset.length) return null
  const specific = upset.filter((id) => id !== 'gateway')
  const alert = root === 'gateway' || !specific.length ? 'gateway' : pick(r, specific)
  return { seed, fault, root, alert, health, logs, trace }
}

export function makeIncident(fault: AnyFault, root: NodeId, seed: number, options: SimOptions = {}): Incident {
  const o = { phrasing: options.phrasing ?? 'test', noise: options.noise ?? 1 } as const
  // Nobody is paged for a fault with no symptoms, so try again until something visible breaks.
  for (let i = 0; i < 200; i++) {
    const inc = attempt(fault, root, (seed + i * 7919) >>> 0, o)
    if (inc) return { ...inc, seed }
  }
  throw new Error(`No visible symptoms for ${fault} at ${root}`)
}
export const PLACES = FAULT_IDS.flatMap((fault) => FAULTS[fault].nodes.map((node) => ({ fault, node })))
export const UNSEEN_PLACES = UNSEEN_IDS.flatMap((fault) => UNSEEN[fault].nodes.map((node) => ({ fault, node })))
export function randomIncident(seed: number, options: SimOptions & { unseen?: boolean } = {}): Incident {
  const r = rng(seed ^ 0x5bd1e995)
  // Pick the kind of fault first, so a fault that can hit seven services is not seven times as common.
  if (options.unseen) { const p = pick(r, UNSEEN_PLACES); return makeIncident(p.fault, p.node, seed, options) }
  const fault = pick(r, FAULT_IDS)
  return makeIncident(fault, pick(r, FAULTS[fault].nodes), seed, options)
}

/** Reads a log line and returns how likely it is to belong to each class, in LOG_CLASSES order. */
export type ReadLine = (l: LogLine) => ArrayLike<number>
const ROUTINE = LOG_CLASSES.indexOf('routine')
export function logVerdict(lines: LogLine[], read: ReadLine): number {
  const total = new Array(LOG_CLASSES.length).fill(0)
  for (const l of lines) { const p = read(l); for (let c = 0; c < total.length; c++) total[c] += p[c] }
  let best = ROUTINE, score = 0.5
  // Trouble with someone else is the weakest clue, so a specific cause wins when both are present.
  const waiting = LOG_CLASSES.indexOf('upstream_timeout')
  for (let c = 0; c < total.length; c++) if (c !== ROUTINE && c !== waiting && total[c] > score) { best = c; score = total[c] }
  if (best !== ROUTINE) return best
  if (total[waiting] > 0.5) return waiting
  // Something in there does not look routine, but the reader cannot say what it is.
  return lines.length - total[ROUTINE] > 1.2 ? LOG_CLASSES.length : ROUTINE
}
export function observe(inc: Incident, a: Action, read: ReadLine): number {
  const h = inc.health[a.node]
  switch (a.tool) {
    case 'signals': return encode('signals', [+h.slow, +h.errors, h.traffic])
    case 'resources': return encode('resources', [+h.cpu, +h.memory, +h.connections, +h.disk])
    case 'changes': return h.change
    case 'logs': return logVerdict(inc.logs[a.node], read)
    case 'trace': return inc.trace[a.node]!
  }
}

/** The numbers a person would see for a check. Always the same for the same incident. */
export function describe(inc: Incident, a: Action): { label: string; value: string; bad: boolean }[] {
  const h = inc.health[a.node]
  const r = rng((inc.seed * 31 + ACTIONS.findIndex((x) => x.id === a.id) * 977) >>> 0)
  switch (a.tool) {
    case 'signals': return [
      { label: 'Response time', value: h.slow ? `${between(r, 1.4, 6.5).toFixed(1)} s` : `${Math.round(between(r, 30, 180))} ms`, bad: h.slow },
      { label: 'Errors', value: h.errors ? `${between(r, 6, 48).toFixed(0)}%` : `${between(r, 0, 0.6).toFixed(1)}%`, bad: h.errors },
      { label: 'Traffic', value: h.traffic === 2 ? `${between(r, 3, 9).toFixed(1)}x normal` : h.traffic === 0 ? `${between(r, 0.2, 0.6).toFixed(1)}x normal` : 'normal', bad: h.traffic !== 1 },
    ]
    case 'resources': return [
      { label: 'CPU', value: `${Math.round(h.cpu ? between(r, 91, 100) : between(r, 12, 58))}%`, bad: h.cpu },
      { label: 'Memory', value: h.memory ? `${Math.round(between(r, 92, 99))}%, rising` : `${Math.round(between(r, 30, 66))}%`, bad: h.memory },
      { label: 'Connections', value: h.connections ? '100 of 100' : `${Math.round(between(r, 8, 45))} of 100`, bad: h.connections },
      { label: 'Disk', value: `${h.disk ? 100 : Math.round(between(r, 20, 64))}%`, bad: h.disk },
    ]
    case 'changes': return [{ label: 'Last hour', value: h.change === 0 ? 'nothing changed' : `${h.change === 1 ? 'new release' : 'settings changed'} ${Math.round(between(r, 4, 55))} min ago`, bad: h.change !== 0 }]
    case 'trace': {
      const at = inc.trace[a.node]!
      return [{ label: 'Request stopped at', value: at === NODE_IDS.length ? 'nowhere, it was fine' : NODES[at].label, bad: at !== NODE_IDS.length }]
    }
    case 'logs': return []
  }
}
