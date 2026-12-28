// The agent. It keeps a probability for every possible cause, picks the check that should teach
// it the most per second, updates the probabilities with what it sees, and repeats.
import { FAULTS, FAULT_IDS, NODE_IDS, RELATIONS, faultOf, relation } from './world.ts'
import type { FaultId, NodeId, Relation } from './world.ts'
import { ACTIONS, ALERT_NODES, FEATURES, PLACES, TOOLS, decode, observe, outcomeCount } from './sim.ts'
import type { Action, Incident, ReadLine, ToolId } from './sim.ts'
import { rng } from './rng.ts'

/** "Something else" is a real option, so the agent has a way to say it does not know. */
export type Cause = FaultId | 'something_else'
export interface Suspect { fault: Cause; node: NodeId }
const SOMEWHERE: NodeId[] = ['search', 'catalog', 'cart', 'checkout', 'payments', 'inventory', 'notify', 'products-db', 'orders-db', 'cache', 'queue', 'gateway', 'card-network']
export const SUSPECTS: Suspect[] = [...PLACES, ...SOMEWHERE.map((node) => ({ fault: 'something_else' as const, node }))]

// ---------------------------------------------------------------- learning from past incidents
/** counts[fault][relation][tool][feature][value], from incidents whose cause is already known. */
export type Counts = Record<string, Record<Relation, Record<ToolId, number[][]>>>
export interface Experience { incidents: number; counts: Counts; alerts: Record<string, Record<Relation, number>> }
const blank = () => Object.fromEntries(RELATIONS.map((rel) => [rel, Object.fromEntries(
  (Object.keys(FEATURES) as ToolId[]).map((t) => [t, t === 'trace' ? [new Array(RELATIONS.length + 1).fill(0)] : FEATURES[t].map((f) => new Array(f.length).fill(0))]))]))

/** For traces, what matters is where the blamed service sits relative to the real cause. */
const traceBucket = (blamed: number, root: NodeId) => (blamed === NODE_IDS.length ? RELATIONS.length : RELATIONS.indexOf(relation(NODE_IDS[blamed], root)))

export function learn(history: Incident[], read: ReadLine): Experience {
  const counts = Object.fromEntries(FAULT_IDS.map((f) => [f, blank()])) as Counts
  const alerts = Object.fromEntries(FAULT_IDS.map((f) => [f, Object.fromEntries(RELATIONS.map((r) => [r, 0]))])) as Experience['alerts']
  for (const inc of history) {
    alerts[inc.fault][relation(inc.alert, inc.root)]++
    for (const a of ACTIONS) {
      const cell = counts[inc.fault][relation(a.node, inc.root)][a.tool]
      const o = observe(inc, a, read)
      if (a.tool === 'trace') cell[0][traceBucket(o, inc.root)]++
      else decode(a.tool, o).forEach((v, f) => cell[f][v]++)
    }
  }
  return { incidents: history.length, counts, alerts }
}

// ---------------------------------------------------------------- what each cause predicts
export interface Brain { start: Map<NodeId, Float64Array>; expect: Map<string, Float64Array[]> }
/**
 * Trouble spreads, so two slow services are often one problem seen twice. Treating them as
 * separate proof makes the agent far too sure of itself. Raising each likelihood to a power
 * below 1 discounts that. The value was chosen on practice incidents, never on the test set.
 */
export const DISCOUNT = 0.85
const share = (row: number[], v: number, smooth: number) => (row[v] + smooth) / (row.reduce((a, b) => a + b, 0) + smooth * row.length)

/**
 * How likely it is, before any evidence, that the cause is one the agent was never taught.
 * Higher means fewer confident mistakes on new kinds of fault, but more nights a person is woken
 * for something the agent could have solved. Chosen by hiding one known fault at a time.
 */
export const SOMETHING_ELSE = 0.15
export function buildBrain(x: Experience, { smooth = 1, somethingElse = SOMETHING_ELSE, discount = DISCOUNT, hide }: { smooth?: number; somethingElse?: number; discount?: number; hide?: FaultId } = {}): Brain {
  // `hide` removes one fault, to practise meeting something unknown.
  // "Something else" predicts the average of every known fault: odd things happen nearby, no clear signature.
  const average = blank() as unknown as Counts[string]
  for (const f of FAULT_IDS) if (f !== hide) for (const rel of RELATIONS) for (const t of Object.keys(FEATURES) as ToolId[]) {
    x.counts[f][rel][t].forEach((row, i) => { const n = row.reduce((a, b) => a + b, 0) || 1; row.forEach((c, v) => (average[rel][t][i][v] += (c / n) * 20)) })
  }
  const table = (f: Cause) => (f === 'something_else' ? average : x.counts[f])

  const expect = new Map<string, Float64Array[]>()
  for (const a of ACTIONS) {
    const rows = Array.from({ length: outcomeCount(a.tool) }, () => new Float64Array(SUSPECTS.length))
    SUSPECTS.forEach((s, h) => {
      const cell = table(s.fault)[relation(a.node, s.node)][a.tool]
      for (let o = 0; o < rows.length; o++) {
        if (a.tool === 'trace') {
          const b = traceBucket(o, s.node)
          const same = o === NODE_IDS.length ? 1 : NODE_IDS.filter((n) => relation(n, s.node) === RELATIONS[b]).length
          rows[o][h] = share(cell[0], b, smooth) / same
        } else rows[o][h] = decode(a.tool, o).reduce((p, v, f) => p * share(cell[f], v, smooth), 1)
      }
      // Discount, then rescale so the chances of all outcomes still add up to 1.
      let sum = 0
      for (const row of rows) sum += row[h] = row[h] ** discount
      for (const row of rows) row[h] /= sum
    })
    expect.set(a.id, rows)
  }

  const start = new Map<NodeId, Float64Array>()
  for (const alert of ALERT_NODES) {
    const p = Float64Array.from(SUSPECTS, (s) => {
      const prior = s.fault === 'something_else' ? somethingElse / SOMEWHERE.length : (1 - somethingElse) / FAULT_IDS.length / FAULTS[s.fault].nodes.length
      if (s.fault === hide) return 0
      const rel = relation(alert, s.node)
      const same = ALERT_NODES.filter((n) => relation(n, s.node) === rel).length
      const rows = s.fault === 'something_else' ? FAULT_IDS : [s.fault]
      const like = rows.reduce((acc, f) => acc + share(RELATIONS.map((q) => x.alerts[f][q]), RELATIONS.indexOf(rel), smooth), 0) / rows.length
      return (prior * like) / same
    })
    start.set(alert, normalise(p))
  }
  return { start, expect }
}
function normalise(p: Float64Array) { let s = 0; for (const v of p) s += v; for (let i = 0; i < p.length; i++) p[i] /= s; return p }
export function entropy(p: ArrayLike<number>) { let h = 0; for (let i = 0; i < p.length; i++) if (p[i] > 0) h -= p[i] * Math.log2(p[i]); return h }
export function update(brain: Brain, belief: Float64Array, action: string, outcome: number) {
  const like = brain.expect.get(action)![outcome]
  return normalise(Float64Array.from(belief, (p, h) => p * like[h]))
}
/** How many bits of doubt this check should remove, averaged over everything it might show. */
export function expectedGain(brain: Brain, belief: Float64Array, action: string) {
  let after = 0
  for (const like of brain.expect.get(action)!) {
    let p = 0
    for (let h = 0; h < belief.length; h++) p += belief[h] * like[h]
    if (p < 1e-9) continue
    let ent = 0
    for (let h = 0; h < belief.length; h++) { const q = (belief[h] * like[h]) / p; if (q > 1e-12) ent -= q * Math.log2(q) }
    after += p * ent
  }
  return Math.max(0, entropy(belief) - after)
}

// ---------------------------------------------------------------- choosing what to check next
export type StrategyId = 'nightshift' | 'chase' | 'runbook' | 'random'
export const STRATEGIES: Record<StrategyId, { label: string; how: string }> = {
  nightshift: { label: 'Nightshift', how: 'Picks the check that should teach it the most per second' },
  chase: { label: 'Chase the top suspect', how: 'Always checks whatever looks guiltiest right now' },
  runbook: { label: 'Fixed checklist', how: 'Same order every time, front door first' },
  random: { label: 'Random checks', how: 'Picks any check it has not done yet' },
}
const RUNBOOK = (['signals', 'changes', 'resources', 'logs', 'trace'] as ToolId[]).flatMap((t) => ACTIONS.filter((a) => a.tool === t))
const CHASE: ToolId[] = ['signals', 'resources', 'changes', 'logs', 'trace']

interface Choice { action: Action; gain: number; options: { action: Action; gain: number }[] }
function choose(strategy: StrategyId, brain: Brain, belief: Float64Array, left: Action[], r: () => number): Choice {
  if (strategy === 'nightshift') {
    const options = left.map((action) => ({ action, gain: expectedGain(brain, belief, action.id) }))
      .sort((a, b) => b.gain / TOOLS[b.action.tool].seconds - a.gain / TOOLS[a.action.tool].seconds)
    return { ...options[0], options: options.slice(0, 4) }
  }
  let action = left[0]
  if (strategy === 'random') action = left[Math.floor(r() * left.length)]
  if (strategy === 'runbook') action = RUNBOOK.find((a) => left.includes(a)) ?? left[0]
  if (strategy === 'chase') {
    const byNode = new Map<NodeId, number>()
    SUSPECTS.forEach((s, h) => byNode.set(s.node, (byNode.get(s.node) ?? 0) + belief[h]))
    for (const [node] of [...byNode].sort((a, b) => b[1] - a[1])) {
      const next = CHASE.map((t) => left.find((a) => a.node === node && a.tool === t)).find(Boolean)
      if (next) { action = next; break }
    }
  }
  return { action, gain: expectedGain(brain, belief, action.id), options: [] }
}

export interface Step {
  action: Action; outcome: number; gain: number
  options: { action: Action; gain: number }[]
  before: Float64Array; after: Float64Array; seconds: number
  /** True when it was already sure and only looking again before accusing. */
  confirming: boolean
}
export interface Run {
  strategy: StrategyId; start: Float64Array; steps: Step[]; belief: Float64Array
  top: Suspect; confidence: number; seconds: number
  /** 'solved' names a cause. 'escalated' wakes a person and hands over what it has. */
  result: 'solved' | 'escalated'
}
export const CONFIDENT = 0.9
export const MAX_CHECKS = 14
/** Checks it must have run on a service before it may accuse that service. */
export const LOOK_FIRST = 2
export function topSuspect(belief: Float64Array) { let i = 0; for (let h = 1; h < belief.length; h++) if (belief[h] > belief[i]) i = h; return i }

export function investigate(inc: Incident, brain: Brain, read: ReadLine, strategy: StrategyId = 'nightshift', { confident = CONFIDENT, maxChecks = MAX_CHECKS, lookFirst = LOOK_FIRST } = {}): Run {
  const r = rng(inc.seed ^ 0x2545f491)
  const start = brain.start.get(inc.alert)!
  let belief = start
  const steps: Step[] = [], left = ACTIONS.slice()
  const looked = (n: NodeId) => steps.filter((s) => s.action.node === n).length >= Math.min(lookFirst, ACTIONS.filter((a) => a.node === n).length)
  while (steps.length < maxChecks) {
    const top = topSuspect(belief), sure = belief[top] >= confident, accused = SUSPECTS[top].node
    if (sure && looked(accused)) break
    // Sure, but only from a distance: go and look at the accused service before naming it.
    const c = choose(strategy, brain, belief, sure ? left.filter((a) => a.node === accused) : left, r)
    left.splice(left.indexOf(c.action), 1)
    const outcome = observe(inc, c.action, read), after = update(brain, belief, c.action.id, outcome)
    steps.push({ ...c, outcome, before: belief, after, seconds: TOOLS[c.action.tool].seconds, confirming: sure })
    belief = after
  }
  const i = topSuspect(belief), top = SUSPECTS[i]
  return {
    strategy, start, steps, belief, top, confidence: belief[i], seconds: steps.reduce((a, s) => a + s.seconds, 0),
    result: belief[i] >= confident && looked(top.node) && top.fault !== 'something_else' ? 'solved' : 'escalated',
  }
}
export const isRight = (run: Run, inc: Incident) => run.top.fault === inc.fault && run.top.node === inc.root
export const causeText = (s: Suspect) => (s.fault === 'something_else' ? 'something it has not seen before' : faultOf(s.fault).cause)
