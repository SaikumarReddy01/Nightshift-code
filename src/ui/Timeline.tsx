import { useState } from 'react'
import { entropy } from '../core/agent.ts'
import type { Step } from '../core/agent.ts'
import { LOG_CLASSES, LOG_CLASS_LABEL } from '../core/world.ts'
import { TOOLS, describe } from '../core/sim.ts'
import type { Action, Incident } from '../core/sim.ts'
import { name, pct, ranked, read, suspectText } from './brain.ts'

export function Evidence({ inc, action }: { inc: Incident; action: Action }) {
  if (action.tool === 'logs') return (
    <ul className="loglines">
      {inc.logs[action.node].map((l) => {
        const p = read(l), i = p.indexOf(Math.max(...p)), cls = LOG_CLASSES[i]
        return <li key={l.key} className={cls === 'routine' ? 'quiet' : ''}><code>{l.text}</code><span>{LOG_CLASS_LABEL[cls]}, {pct(p[i])}</span></li>
      })}
    </ul>
  )
  return <dl className="facts">{describe(inc, action).map((f) => <div key={f.label} className={f.bad ? 'bad' : ''}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
}
export const checkText = (a: Action) => `${TOOLS[a.tool].verb} ${name(a.node)}`

function StepRow({ step, n, inc }: { step: Step; n: number; inc: Incident }) {
  const [open, setOpen] = useState(false)
  const doubt = entropy(step.before), now = ranked(step.after, 1)[0]
  const share = doubt ? step.gain / doubt : 0
  return (
    <li className="step">
      <div className="step-no">{n}</div>
      <div className="step-main">
        <h3>{checkText(step.action)}</h3>
        <Evidence inc={inc} action={step.action} />
        <p className="why">
          {step.confirming ? `It was already fairly sure. It checks a service twice before blaming it.` : `Picked because it should clear up about ${pct(share)} of its doubt in ${step.seconds} seconds.`}{' '}
          {step.options.length > 1 && <button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide the other options' : 'What else it considered'}</button>}
        </p>
        {open && <table className="mini"><thead><tr><th>Check</th><th>Doubt cleared</th><th>Takes</th></tr></thead><tbody>
          {step.options.map((o) => <tr key={o.action.id}><td>{checkText(o.action)}</td><td>{pct(doubt ? o.gain / doubt : 0)}</td><td>{TOOLS[o.action.tool].seconds} s</td></tr>)}
        </tbody></table>}
      </div>
      <div className="step-now"><b>{pct(now.p)}</b> {suspectText(now.suspect)}, {name(now.suspect.node)}</div>
    </li>
  )
}
export function Timeline({ steps, inc }: { steps: Step[]; inc: Incident }) {
  return <ol className="timeline">{steps.map((s, i) => <StepRow key={s.action.id} step={s} n={i + 1} inc={inc} />)}</ol>
}
