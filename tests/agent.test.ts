import { describe, expect, it } from 'vitest'
import experience from '../src/generated/experience.json'
import lines from '../src/generated/lines.json'
import results from '../src/generated/results.json'
import { LOOK_FIRST, MAX_CHECKS, SUSPECTS, buildBrain, expectedGain, investigate, update } from '../src/core/agent.ts'
import type { Experience } from '../src/core/agent.ts'
import { evaluate, seedRange } from '../src/core/evals.ts'
import { CORPUS } from '../src/core/logs.ts'
import { ACTIONS, FEATURES, PLACES, UNSEEN_PLACES, decode, encode, makeIncident, outcomeCount, randomIncident } from '../src/core/sim.ts'
import { ALERT_NODES } from '../src/core/sim.ts'
import { LOG_CLASSES, relation } from '../src/core/world.ts'

const brain = buildBrain(experience as unknown as Experience)
const read = (l: { key: string }) => (lines as Record<string, number[]>)[l.key]
const sum = (xs: Iterable<number>) => [...xs].reduce((a, b) => a + b, 0)

describe('store', () => {
  it('replays the same incident from the same seed', () => expect(randomIncident(42)).toEqual(randomIncident(42)))
  it('can break every service in every listed way', () => { for (const p of [...PLACES, ...UNSEEN_PLACES]) expect(makeIncident(p.fault, p.node, 7).root).toBe(p.node) })
  it('knows who is upstream', () => {
    expect(relation('checkout', 'payments')).toBe('caller')
    expect(relation('gateway', 'payments')).toBe('far-caller')
    expect(relation('card-network', 'payments')).toBe('callee')
    expect(relation('search', 'payments')).toBe('other')
  })
  it('packs and unpacks check results', () => { for (const t of Object.keys(FEATURES) as (keyof typeof FEATURES)[]) for (let o = 0; o < outcomeCount(t); o++) expect(encode(t, decode(t, o))).toBe(o) })
  it('never teaches the reader a line it is tested on', () => {
    const taught = new Set(LOG_CLASSES.flatMap((c) => [...CORPUS[c].fit, ...CORPUS[c].past]))
    for (const c of LOG_CLASSES) for (const l of CORPUS[c].test) expect(taught.has(l)).toBe(false)
  })
})
describe('beliefs', () => {
  it('start and stay as probabilities', () => {
    for (const a of ALERT_NODES) expect(sum(brain.start.get(a)!)).toBeCloseTo(1)
    expect(sum(update(brain, brain.start.get('checkout')!, 'logs:payments', 3))).toBeCloseTo(1)
  })
  it('expect some outcome for every check and suspect', () => { for (const a of ACTIONS) SUSPECTS.forEach((_, h) => expect(sum(brain.expect.get(a.id)!.map((r) => r[h]))).toBeCloseTo(1)) })
  it('never expect a check to add doubt', () => { for (const a of ACTIONS) expect(expectedGain(brain, brain.start.get('checkout')!, a.id)).toBeGreaterThanOrEqual(0) })
})
describe('agent', () => {
  const runs = seedRange(31, 200).map((s) => investigate(randomIncident(s), brain, read))
  it('stays inside its limit and never repeats a check', () => { for (const r of runs) { expect(r.steps.length).toBeLessThanOrEqual(MAX_CHECKS); expect(new Set(r.steps.map((s) => s.action.id)).size).toBe(r.steps.length) } })
  it('only names a cause when sure and after looking', () => {
    for (const r of runs.filter((x) => x.result === 'solved')) {
      expect(r.confidence).toBeGreaterThanOrEqual(0.9)
      const possible = ACTIONS.filter((a) => a.node === r.top.node).length
      expect(r.steps.filter((s) => s.action.node === r.top.node).length).toBeGreaterThanOrEqual(Math.min(LOOK_FIRST, possible))
    }
  })
  it('still does what the site says it does', () => {
    const s = evaluate(brain, read, 'nightshift', seedRange(700_000_001, 400))
    expect(s.solved / s.incidents).toBeGreaterThan(0.85)
    expect(s.wrong / s.incidents).toBeLessThan(0.04)
    expect(results.strategies.nightshift.meanSeconds).toBeLessThan(results.strategies.chase.meanSeconds)
  })
})
