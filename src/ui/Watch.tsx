import { useEffect, useMemo, useRef, useState } from 'react'
import { STRATEGIES, causeText, investigate, isRight } from '../core/agent.ts'
import type { StrategyId } from '../core/agent.ts'
import { FAULTS, FAULT_IDS, NODES, UNSEEN, UNSEEN_IDS, faultOf } from '../core/world.ts'
import type { AnyFault, NodeId } from '../core/world.ts'
import { decode, makeIncident, randomIncident } from '../core/sim.ts'
import type { Incident } from '../core/sim.ts'
import type { Step } from '../core/agent.ts'
import { StoreMap } from './StoreMap.tsx'
import type { Lamp } from './StoreMap.tsx'
import { Timeline, checkText } from './Timeline.tsx'
import { brain, capital, clock, name, pct, ranked, read, suspectText, suspicion } from './brain.ts'

const faultsAt = (n: NodeId) => FAULT_IDS.filter((f) => FAULTS[f].nodes.includes(n))
const oddAt = (n: NodeId) => UNSEEN_IDS.filter((f) => UNSEEN[f].nodes.includes(n))
export function lampsFrom(steps: { action: Step['action']; outcome: number }[]) {
  const out: Partial<Record<NodeId, Lamp>> = {}
  for (const { action: { tool, node }, outcome } of steps) {
    // Neither of these says whether the service itself is healthy.
    if (tool === 'trace' || tool === 'changes') continue
    const v = decode(tool, outcome)
    const bad = tool === 'signals' ? v[0] + v[1] > 0 : tool === 'resources' ? v.some(Boolean) : tool === 'logs' ? outcome !== 13 : false
    if (bad) out[node] = 'trouble'; else out[node] ??= 'fine'
  }
  return out
}
function fromUrl(): Incident {
  const q = new URLSearchParams(location.search), fault = q.get('fault') as AnyFault, at = q.get('at') as NodeId
  const known = [...FAULT_IDS, ...UNSEEN_IDS] as string[]
  if (known.includes(fault) && faultOf(fault).nodes.includes(at)) return makeIncident(fault, at, Math.abs(Number(q.get('seed'))) || 1)
  return makeIncident('expired_cert', 'payments', 3)
}
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export function Watch() {
  const [inc, setInc] = useState(fromUrl)
  const [secret, setSecret] = useState(false)
  const [node, setNode] = useState<NodeId>(inc.root)
  const [fault, setFault] = useState<AnyFault>(inc.fault)
  const run = useMemo(() => investigate(inc, brain, read), [inc])
  const [shown, setShown] = useState(() => (calm() ? run.steps.length : 0))
  const [copied, setCopied] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const done = shown >= run.steps.length

  useEffect(() => {
    if (done) return
    const t = setTimeout(() => setShown((s) => s + 1), shown === 0 ? 900 : 1350)
    return () => clearTimeout(t)
  }, [shown, done, inc])

  const start = (next: Incident, hide: boolean) => {
    setInc(next); setSecret(hide); setCopied(false)
    setShown(calm() ? 99 : 0)
    if (!hide) history.replaceState(null, '', `?fault=${next.fault}&at=${next.root}&seed=${next.seed}`)
    else history.replaceState(null, '', location.pathname)
  }
  const seed = () => Math.floor(Math.random() * 1e6) + 1
  const pickNode = (n: NodeId) => { setNode(n); const ok = [...faultsAt(n), ...oddAt(n)] as AnyFault[]; if (!ok.includes(fault)) setFault(ok[0]) }

  const steps = run.steps.slice(0, shown)
  const belief = steps.length ? steps[steps.length - 1].after : run.start
  const right = isRight(run, inc), revealed = !secret || done
  const truth = `${capital(faultOf(inc.fault).cause.replace(/^an? /, ''))}, ${name(inc.root)}`

  return (
    <div className="stage" ref={panel}>
      <form className="controls" onSubmit={(e) => { e.preventDefault(); start(makeIncident(fault, node, seed()), false) }}>
        <label>Service <select value={node} onChange={(e) => pickNode(e.target.value as NodeId)}>{NODES.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}</select></label>
        <label>What goes wrong <select value={fault} onChange={(e) => setFault(e.target.value as AnyFault)}>
          {faultsAt(node).map((f) => <option key={f} value={f}>{FAULTS[f].label}</option>)}
          {oddAt(node).length > 0 && <optgroup label="Faults it was never taught">{oddAt(node).map((f) => <option key={f} value={f}>{UNSEEN[f].label}</option>)}</optgroup>}
        </select></label>
        <button className="primary">Break it</button>
        <button type="button" onClick={() => start(randomIncident(seed()), true)}>Surprise me</button>
      </form>

      <div className="board">
        <div className="mapside">
          <p className="alert" aria-live="polite"><strong>Alert:</strong> {inc.alert === 'notify' ? 'order emails are not going out' : inc.alert === 'gateway' ? 'the whole site is struggling' : `${name(inc.alert).toLowerCase()} is failing for shoppers`}.{' '}
            {done ? 'Investigation finished.' : shown === 0 ? 'The agent is waking up.' : `${checkText(run.steps[shown - 1].action)}.`}</p>
          <StoreMap lamps={lampsFrom(steps)} suspicion={suspicion(belief)} agentAt={shown > 0 && !done ? run.steps[shown - 1].action.node : null} selected={node}
            blamed={done ? run.top.node : null} flag={revealed ? { node: inc.root, text: secret ? 'This was it' : 'You broke this' } : null} onPick={pickNode} hint="Pick a service to break it." />
        </div>
        <aside className="suspects">
          <h2>What it suspects</h2>
          <ol>{ranked(belief, 5).map(({ suspect, p }) => (
            <li key={suspect.fault + suspect.node}><span className="s-name">{suspectText(suspect)}<small>{name(suspect.node)}</small></span><span className="s-p">{pct(p)}</span><span className="bar"><i style={{ width: `${p * 100}%` }} /></span></li>))}</ol>
          <p className="note">It names a cause at 90%. If it cannot get there, it calls a person.</p>
          {!done && <button onClick={() => setShown(run.steps.length)}>Skip to the answer</button>}
        </aside>
      </div>

      {done && (
        <section className={`verdict ${run.result === 'solved' ? (right ? 'right' : 'wrong') : 'handoff'}`} aria-live="polite">
          {run.result === 'solved' ? <>
            <h2>{name(run.top.node)} has {causeText(run.top)}.</h2>
            <p>{pct(run.confidence)} sure after {run.steps.length} checks, about {clock(run.seconds)} of work. <b>Fix:</b> {faultOf(run.top.fault as AnyFault).fix}</p>
            <p className="truth">{right ? (secret ? 'Correct.' : 'Correct, that is what you broke.') : <>Wrong. The real cause was: {truth}.</>}</p>
          </> : <>
            <h2>Not sure enough to blame anything. Calling a person.</h2>
            <p>After {run.steps.length} checks and {clock(run.seconds)}, its best lead is {name(run.top.node)}: {causeText(run.top)}, at {pct(run.confidence)}.</p>
            <p className="truth">{run.top.node === inc.root ? 'It pointed at the right service.' : 'It pointed at the wrong service.'} The real cause was: {truth}.{inc.fault in UNSEEN && ' The agent was never taught this one, so asking for help is the right call.'}</p>
          </>}
          <div className="after">
            {!secret && <button onClick={() => navigator.clipboard?.writeText(location.href).then(() => setCopied(true))}>{copied ? 'Link copied' : 'Copy a link to this incident'}</button>}
            <Rivals inc={inc} />
          </div>
        </section>
      )}
      {steps.length > 0 && <section className="log"><h2>What it checked</h2><Timeline steps={steps} inc={inc} /></section>}
    </div>
  )
}

function Rivals({ inc }: { inc: Incident }) {
  const [open, setOpen] = useState(false)
  const rows = useMemo(() => (open ? (Object.keys(STRATEGIES) as StrategyId[]).map((s) => ({ s, run: investigate(inc, brain, read, s) })) : []), [open, inc])
  return <>
    <button aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide the comparison' : 'Try other methods on this incident'}</button>
    {open && <table className="mini wide"><thead><tr><th>Method</th><th>Answer</th><th>Checks</th><th>Time</th></tr></thead><tbody>
      {rows.map(({ s, run }) => <tr key={s}><td><b>{STRATEGIES[s].label}</b><small>{STRATEGIES[s].how}</small></td><td>{run.result === 'escalated' ? 'Called a person' : isRight(run, inc) ? 'Right cause' : 'Wrong cause'}</td><td>{run.steps.length}</td><td>{clock(run.seconds)}</td></tr>)}
    </tbody></table>}
  </>
}
