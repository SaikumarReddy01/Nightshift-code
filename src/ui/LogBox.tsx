import { useRef, useState } from 'react'
import { LOG_CLASSES, LOG_CLASS_LABEL } from '../core/world.ts'
import { pct } from './brain.ts'

const EXAMPLES = ['The payment certificate lapsed last night', 'pod restarted again, RSS kept growing until the kernel stepped in', 'every worker is busy and nothing is getting scheduled']
export function LogBox() {
  const worker = useRef<Worker | null>(null), id = useRef(0)
  const [line, setLine] = useState(EXAMPLES[0])
  const [state, setState] = useState<{ busy?: boolean; progress?: number; probs?: number[]; ms?: number; read?: string; error?: string }>({})
  const go = (text: string) => {
    if (!text.trim()) return
    if (!worker.current) {
      worker.current = new Worker(new URL('./reader.worker.ts', import.meta.url), { type: 'module' })
      worker.current.onerror = () => { worker.current = null; setState({ error: 'the reader could not start' }) }
      worker.current.onmessage = ({ data }) => {
        if (data.progress !== undefined) return setState((s) => (s.busy ? { ...s, progress: data.progress } : s))
        if (data.id !== id.current) return
        setState((s) => (data.error ? { error: data.error } : { probs: data.probs, ms: data.ms, read: s.read }))
      }
    }
    setState({ busy: true, read: text })
    worker.current.postMessage({ id: ++id.current, line: text })
  }
  const top = state.probs && [...state.probs.keys()].sort((a, b) => state.probs![b] - state.probs![a]).slice(0, 4)
  return (
    <div className="logbox">
      <form onSubmit={(e) => { e.preventDefault(); go(line) }}>
        <label htmlFor="line">A log line, or plain words</label>
        <div className="row"><input id="line" value={line} maxLength={300} onChange={(e) => setLine(e.target.value)} autoComplete="off" spellCheck={false} /><button className="primary" disabled={state.busy || !line.trim()}>Read it</button></div>
      </form>
      <p className="note">Try: {EXAMPLES.slice(1).map((x) => <button key={x} className="link" onClick={() => { setLine(x); go(x) }}>{x}</button>)}</p>
      <div aria-live="polite" className="answer">
        {state.busy && <p>{state.progress !== undefined && state.progress < 100 ? `Downloading the model, ${Math.round(state.progress)}% of 23 MB.` : 'Starting the model.'}</p>}
        {state.error && <p>The model could not load. Check your connection and press Read it again. <small>Reason: {state.error}</small></p>}
        {top && <><ol className="readout">{top.map((i) => <li key={i}><span>{LOG_CLASS_LABEL[LOG_CLASSES[i]]}</span><span className="bar"><i style={{ width: `${state.probs![i] * 100}%` }} /></span><b>{pct(state.probs![i])}</b></li>)}</ol><p className="note">Read in {Math.round(state.ms!)} ms on your device. Nothing you typed left this page.</p></>}
      </div>
    </div>
  )
}
