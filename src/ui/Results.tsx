import { useState } from 'react'
import { STRATEGIES, investigate } from '../core/agent.ts'
import type { StrategyId } from '../core/agent.ts'
import { score } from '../core/evals.ts'
import type { Score } from '../core/evals.ts'
import { randomIncident } from '../core/sim.ts'
import { RESULTS, brain, clock, read } from './brain.ts'

const p1 = (n: number, d: number) => `${((100 * n) / d).toFixed(1)}%`
function Row({ label, how, s, main }: { label: string; how: string; s: Score; main?: boolean }) {
  const n = s.incidents
  return (
    <tr className={main ? 'main' : ''}>
      <th scope="row">{label}<small>{how}</small></th>
      <td className="stackcell"><div className="stack" aria-hidden="true">
        {([['ok', s.solved, 'Right cause'], ['ask', s.escalated, 'Called a person'], ['bad', s.wrong, 'Wrong cause']] as const).map(([c, v, t]) => v > 0 && <i key={c} className={c} style={{ flexGrow: v }} title={`${t}: ${p1(v, n)}`} />)}
      </div></td>
      <td data-l="Right cause">{p1(s.solved, n)}</td><td data-l="Called a person">{p1(s.escalated, n)}</td><td data-l="Wrong cause">{p1(s.wrong, n)}</td><td data-l="Average time">{clock(s.meanSeconds)}</td>
    </tr>
  )
}
export function Results() {
  const r = RESULTS
  const [live, setLive] = useState<{ n: number; s?: Score }>({ n: 0 })
  const total = 300
  const test = () => {
    const base = Math.floor(Math.random() * 1e9), runs: Parameters<typeof score>[0] = []
    setLive({ n: 0.001 })
    const chunk = () => {
      for (let i = 0; i < 6; i++) { const inc = randomIncident(base + runs.length * 17); runs.push({ inc, run: investigate(inc, brain, read) }) }
      if (runs.length < total) { setLive({ n: runs.length }); setTimeout(chunk) } else setLive({ n: 0, s: score(runs) })
    }
    setTimeout(chunk)
  }
  return <>
    <ul className="key"><li className="ok">Right cause</li><li className="ask">Called a person</li><li className="bad">Wrong cause</li></ul>
    <table className="results">
      <thead><tr><th>How it picks the next check</th><th><span className="sr">Chart</span></th><th>Right cause</th><th>Called a person</th><th>Wrong cause</th><th>Average time</th></tr></thead>
      <tbody>{(Object.keys(STRATEGIES) as StrategyId[]).map((s) => <Row key={s} label={STRATEGIES[s].label} how={STRATEGIES[s].how} s={r.strategies[s]} main={s === 'nightshift'} />)}</tbody>
      <thead><tr><th colSpan={6}>Making it harder for Nightshift</th></tr></thead>
      <tbody>
        <Row label="Twice the noise" how="Double the false alarms and missing symptoms" s={r.noisy} />
        <Row label="No transformer" how="Reads logs by counting words instead" s={r.wordCountReader} />
        <Row label="Faults it was never taught" how="The right answer here is to call a person" s={r.unseen} />
      </tbody>
    </table>
    <div className="live">
      <button onClick={test} disabled={live.n > 0}>{live.n > 0 ? `Testing, ${Math.floor(live.n)} of ${total}` : `Test it on ${total} new incidents now`}</button>
      {live.s && <p aria-live="polite">On {total} incidents just made up in your browser: {p1(live.s.solved, total)} right, {p1(live.s.escalated, total)} handed to a person, {p1(live.s.wrong, total)} wrong.</p>}
    </div>
  </>
}
