// Scores the agent on incidents it has never seen. Every strategy gets the same incidents.
import { isRight, investigate } from './agent.ts'
import type { Brain, Run, StrategyId } from './agent.ts'
import { randomIncident } from './sim.ts'
import type { Incident, ReadLine, SimOptions } from './sim.ts'

export interface Score {
  incidents: number
  /** Named a cause, and it was the right fault in the right place. */
  solved: number
  /** Named a cause, and it was wrong. The expensive mistake. */
  wrong: number
  /** Did not name a cause and called a person. */
  escalated: number
  /** Escalations that still pointed at the right service. */
  escalatedNear: number
  meanSeconds: number
  meanChecks: number
  /** Of the runs that named a cause: how sure it said it was, against how often it was right. */
  claimed: number
}
export function score(runs: { run: Run; inc: Incident }[]): Score {
  const s: Score = { incidents: runs.length, solved: 0, wrong: 0, escalated: 0, escalatedNear: 0, meanSeconds: 0, meanChecks: 0, claimed: 0 }
  for (const { run, inc } of runs) {
    s.meanSeconds += run.seconds / runs.length
    s.meanChecks += run.steps.length / runs.length
    if (run.result === 'escalated') { s.escalated++; if (run.top.node === inc.root) s.escalatedNear++ } else { s.claimed += run.confidence; if (isRight(run, inc)) s.solved++; else s.wrong++ }
  }
  s.claimed /= Math.max(1, s.solved + s.wrong)
  return s
}
export function evaluate(brain: Brain, read: ReadLine, strategy: StrategyId, seeds: number[], options: SimOptions & { unseen?: boolean } = {}): Score {
  return score(seeds.map((seed) => { const inc = randomIncident(seed, options); return { inc, run: investigate(inc, brain, read, strategy) } }))
}
export const seedRange = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i * 13)
