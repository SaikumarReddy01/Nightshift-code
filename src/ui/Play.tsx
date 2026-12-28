import { useMemo, useState } from 'react'
import { causeText, investigate, isRight } from '../core/agent.ts'
import { FAULTS, FAULT_IDS, faultOf, nodeOf } from '../core/world.ts'
import type { FaultId, NodeId } from '../core/world.ts'
import { ACTIONS, TOOLS, observe, randomIncident } from '../core/sim.ts'
import type { Action } from '../core/sim.ts'
import { StoreMap } from './StoreMap.tsx'
import { lampsFrom } from './Watch.tsx'
import { Evidence, checkText } from './Timeline.tsx'
import { brain, clock, name, read } from './brain.ts'

const fresh = () => randomIncident(Math.floor(Math.random() * 1e6) + 1)
export function Play() {
  const [inc, setInc] = useState(fresh)
  const [node, setNode] = useState<NodeId>(inc.alert)
  const [done, setDone] = useState<Action[]>([])
  const [guess, setGuess] = useState<FaultId | ''>('')
  const [answer, setAnswer] = useState<{ node: NodeId; fault: FaultId } | null>(null)
  const agent = useMemo(() => investigate(inc, brain, read), [inc])
  const seconds = done.reduce((s, a) => s + TOOLS[a.tool].seconds, 0)
  const possible = FAULT_IDS.filter((f) => FAULTS[f].nodes.includes(node))
  const pick = (n: NodeId) => { setNode(n); setGuess('') }
  const again = () => { const next = fresh(); setInc(next); setNode(next.alert); setDone([]); setGuess(''); setAnswer(null) }
  const right = answer && answer.node === inc.root && answer.fault === inc.fault
  const agentRight = agent.result === 'solved' && isRight(agent, inc)

  return (
    <div className="stage">
      <div className="board">
        <div className="mapside">
          <p className="alert"><strong>Alert:</strong> {inc.alert === 'notify' ? 'order emails are not going out' : inc.alert === 'gateway' ? 'the whole site is struggling' : `${name(inc.alert).toLowerCase()} is failing for shoppers`}. Pick a service and check it. You have used {seconds ? clock(seconds) : 'no time yet'}.</p>
          <StoreMap lamps={lampsFrom(done.map((action) => ({ action, outcome: observe(inc, action, read) })))} selected={node} blamed={answer?.node ?? null}
            flag={answer ? { node: inc.root, text: 'This was it' } : null} onPick={pick} hint="Pick a service to check it." />
        </div>
        <aside className="suspects">
          <h2>{name(node)}</h2>
          <p className="note">{nodeOf(node).what}.</p>
          {!answer && <>
            <div className="tools">{ACTIONS.filter((a) => a.node === node).map((a) => <button key={a.id} disabled={done.includes(a)} onClick={() => setDone([a, ...done])}><span>{TOOLS[a.tool].label}</span><small>{done.includes(a) ? 'done' : `${TOOLS[a.tool].seconds} s`}</small></button>)}</div>
            <form className="accuse" onSubmit={(e) => { e.preventDefault(); if (guess) setAnswer({ node, fault: guess }) }}>
              <label>Seen enough? Blame {name(node)} for
                <select value={guess} onChange={(e) => setGuess(e.target.value as FaultId)}><option value="">pick a cause</option>{possible.map((f) => <option key={f} value={f}>{FAULTS[f].cause.replace(/^an? /, '')}</option>)}</select></label>
              <button className="primary" disabled={!guess}>Name the cause</button>
            </form></>}
          {answer && <button className="primary" onClick={again}>Play another</button>}
        </aside>
      </div>
      {answer && <section className={`verdict ${right ? 'right' : 'wrong'}`} aria-live="polite">
        <h2>{right ? 'You found it.' : 'Not this time.'} {name(inc.root)} had {faultOf(inc.fault).cause}.</h2>
        <table className="mini wide"><thead><tr><th></th><th>Answer</th><th>Checks</th><th>Time</th></tr></thead><tbody>
          <tr><td><b>You</b></td><td>{right ? 'Right cause' : answer.node === inc.root ? 'Right service, wrong cause' : 'Wrong service'}</td><td>{done.length}</td><td>{clock(seconds)}</td></tr>
          <tr><td><b>Nightshift</b></td><td>{agent.result === 'escalated' ? 'Called a person' : agentRight ? 'Right cause' : `Wrong, it said ${name(agent.top.node)} had ${causeText(agent.top)}`}</td><td>{agent.steps.length}</td><td>{clock(agent.seconds)}</td></tr>
        </tbody></table>
      </section>}
      {done.length > 0 && <section className="log"><h2>What you have seen</h2><ol className="timeline">{done.map((a, i) => <li className="step" key={a.id}><div className="step-no">{done.length - i}</div><div className="step-main"><h3>{checkText(a)}</h3><Evidence inc={inc} action={a} /></div></li>)}</ol></section>}
    </div>
  )
}
