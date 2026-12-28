import { lazy, Suspense, useState } from 'react'
import { Watch } from './ui/Watch.tsx'
import { Play } from './ui/Play.tsx'
import { Results } from './ui/Results.tsx'
import { RESULTS } from './ui/brain.ts'
import { PLACES } from './core/sim.ts'
const LogBox = lazy(() => import('./ui/LogBox.tsx').then((m) => ({ default: m.LogBox })))

export default function App() {
  const [mode, setMode] = useState<'watch' | 'play'>('watch')
  const { reader, test, practice, unseen } = RESULTS, n = (x: number) => x.toLocaleString('en-US')
  const share = (a: number, b: number) => `${Math.round((100 * a) / b)}%`
  return <>
    <header className="top"><span className="logo">Nightshift</span><nav><a href="#how">How it decides</a><a href="#results">Results</a><a href="#limits">Limits</a></nav></header>
    <main>
      <div className="hero">
        <h1>Break this online store. <br />The agent works out what you did.</h1>
        <p>Nightshift is an on-call AI agent. It sees only the alert, then chooses which logs and metrics to check until it can name the cause.</p>
        <div className="modes" role="group" aria-label="Mode"><button aria-pressed={mode === 'watch'} onClick={() => setMode('watch')}>Watch the agent</button><button aria-pressed={mode === 'play'} onClick={() => setMode('play')}>Try to beat it</button></div>
      </div>
      {mode === 'watch' ? <Watch /> : <Play />}

      <section id="how" className="prose">
        <h2>How it decides</h2>
        <div className="cols">
          <div><h3>It keeps a list of suspects</h3><p>There are {PLACES.length} known ways this store can break, plus “something I have not seen”. Each has a probability. The agent learned what each one looks like by studying {n(practice)} past incidents.</p></div>
          <div><h3>It picks the most useful check</h3><p>Before each check it works out how much doubt that check should remove for the time it takes. A slow check has to be worth the wait. The method is called expected information gain.</p></div>
          <div><h3>It knows when to stop</h3><p>At 90% it names the cause, but only after checking that service twice. If it runs out of checks or suspects something new, it hands over to a person with its best lead.</p></div>
        </div>
      </section>

      <section id="results">
        <h2>How well it works</h2>
        <p className="lead">Scored on {n(test)} incidents it had never seen, with log messages worded differently from the ones it learned from. Every method got the same incidents and the same rules for stopping.</p>
        <Results />
      </section>

      <section id="reader">
        <h2>Give it a log line</h2>
        <p className="lead">Logs are messy text, so a small transformer (all-MiniLM-L6-v2) reads them by meaning. It runs in your browser, with no server and no API key. The first line takes a moment because it downloads about 30 MB.</p>
        <Suspense fallback={<p>Loading.</p>}><LogBox /></Suspense>
        <p className="lead">On {reader.unread} lines kept aside for testing it got {share(reader.transformer, reader.unread)} right, against {share(reader.wordCount, reader.unread)} for counting words. That gap is small. In practice rounds, on {reader.taught} other lines, it was wider: {share(reader.transformerPractice, reader.taught)} against {share(reader.wordCountPractice, reader.taught)}.</p>
      </section>

      <section id="limits" className="prose">
        <h2>Where it falls short</h2>
        <ul>
          <li><b>The store is simulated.</b> Real systems are messier, and I chose how faults spread and how long each check takes. These scores say the method works here, not that it is ready for production.</li>
          <li><b>New kinds of fault can fool it.</b> On faults it was never taught, it still named a wrong cause {share(unseen.wrong, unseen.incidents)} of the time instead of asking for help.</li>
          <li><b>It assumes one thing broke.</b> Two faults at once will confuse it.</li>
          <li><b>There is no large language model in it.</b> The agent loop is probability, and the transformer only reads logs. That keeps it free, fast and repeatable. Putting an LLM in the same seat and scoring it on the same incidents is the next experiment.</li>
        </ul>
      </section>
    </main>
    <footer><p>Built by Sai Kumar Bachireddy.</p><p><a href="https://www.linkedin.com/in/saikumarbachi">LinkedIn</a><a href="https://github.com/SaikumarReddy01">GitHub</a></p></footer>
  </>
}
