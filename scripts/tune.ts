// Picks every setting on practice data only. The test lines and test seeds are not used here.
import { embedder } from './model.ts'
import { FAULT_IDS, FAULTS, LOG_CLASSES } from '../src/core/world.ts'
import { predict, tfidf, trainHead, words } from '../src/core/reader.ts'
import { buildBrain, learn, investigate } from '../src/core/agent.ts'
import { score, seedRange } from '../src/core/evals.ts'
import { linesOf, makeIncident, randomIncident } from '../src/core/sim.ts'
const embed = await embedder()
const rows = LOG_CLASSES.flatMap((c, y) => linesOf(c, 'past').map((t, k) => ({ t, y, k, key: `past:${c}:${k}` })))
const raw = await embed(rows.map((r) => r.t)), clean = await embed(rows.map((r) => words(r.t).join(' ')))
const cross = (features: (train: number[]) => number[][], decay: number, lr = 8) => {
  const cv = new Map<string, number[]>(); let ok = 0, loss = 0
  for (let f = 0; f < 7; f++) {
    const tr = rows.map((_, j) => j).filter((j) => rows[j].k % 7 !== f), X = features(tr)
    const h = trainHead(tr.map((j) => X[j]), tr.map((j) => rows[j].y), LOG_CLASSES.length, { decay, steps: 500, lr })
    rows.forEach((r, j) => { if (r.k % 7 === f) { const p = predict(h, X[j]); cv.set(r.key, p); loss -= Math.log(p[r.y]) / rows.length; if (p.indexOf(Math.max(...p)) === r.y) ok++ } })
  }
  return { cv, acc: ok / rows.length, loss }
}
const counts = (tr: number[]) => { const v = tfidf(tr.map((j) => rows[j].t)); return rows.map((r) => v(r.t)) }
const join = (a: number[][], b: number[][]) => a.map((x, i) => [...x, ...b[i]])
for (const [name, f] of Object.entries({ counts, raw: () => raw, clean: () => clean, 'raw+clean': () => join(raw, clean), 'raw+counts': (tr: number[]) => join(raw, counts(tr)), 'clean+counts': (tr: number[]) => join(clean, counts(tr)) }))
  for (const decay of [0.00003, 0.0001]) { const r = cross(f, decay); console.log(name.padEnd(13), decay, 'acc', r.acc.toFixed(3), 'loss', r.loss.toFixed(3)) }

const { cv } = cross(() => raw, 0.0001), read = (l: { key: string }) => cv.get(l.key)!
const x = learn(seedRange(1, 3000).map((s) => randomIncident(s, { phrasing: 'past' })), read)
const normal = seedRange(5_000_001, 500).map((s) => randomIncident(s, { phrasing: 'past' }))
for (const somethingElse of [0.05, 0.15, 0.3, 0.5]) for (const discount of [0.85, 0.7]) {
  const b = buildBrain(x, { somethingElse, discount })
  const r = score(normal.map((inc) => ({ inc, run: investigate(inc, b, read) })))
  const hidden = FAULT_IDS.flatMap((hide) => { const h = buildBrain(x, { somethingElse, discount, hide }); return seedRange(6_000_001, 30).map((s, i) => { const inc = makeIncident(hide, FAULTS[hide].nodes[i % FAULTS[hide].nodes.length], s, { phrasing: 'past' }); return { inc, run: investigate(inc, h, read) } }) })
  const u = score(hidden)
  console.log(`else ${somethingElse} disc ${discount} | known: solved ${(r.solved / 5).toFixed(1)} wrong ${(r.wrong / 5).toFixed(1)} ${r.meanSeconds.toFixed(0)}s | hidden fault: wrong ${(100 * u.wrong / u.incidents).toFixed(1)} escalated ${(100 * u.escalated / u.incidents).toFixed(1)}`)
}
