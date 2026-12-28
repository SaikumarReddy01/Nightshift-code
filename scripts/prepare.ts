// Builds everything the site needs: trains the log reader, lets the agent study practice
// incidents, then scores it on incidents and log wording it has never seen.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { embedder } from './model.ts'
import { CORPUS, UNSEEN_LOGS } from '../src/core/logs.ts'
import { LOG_CLASSES } from '../src/core/world.ts'
import { predict, tfidf, trainHead, twoViews } from '../src/core/reader.ts'
import { buildBrain, learn } from '../src/core/agent.ts'
import type { StrategyId } from '../src/core/agent.ts'
import { evaluate, seedRange } from '../src/core/evals.ts'
import { linesOf, randomIncident } from '../src/core/sim.ts'
import type { LogLine } from '../src/core/sim.ts'

const PRACTICE = 3000, TEST = 2000, FOLDS = 7
const TRAIN = { decay: 0.00003, steps: 500, lr: 8 }
const taught = LOG_CLASSES.flatMap((c, y) => linesOf(c, 'past').map((text, k) => ({ key: `past:${c}:${k}`, text, y, k })))
const unread = LOG_CLASSES.flatMap((c, y) => CORPUS[c].test.map((text, k) => ({ key: `test:${c}:${k}`, text, y, k })))
const strange = Object.entries(UNSEEN_LOGS).flatMap(([f, ls]) => ls.map((text, k) => ({ key: `unseen:${f}:${k}`, text, y: -1, k })))
const best = (p: number[]) => p.indexOf(Math.max(...p))
type Embed = (t: string[]) => Promise<number[][]>

async function makeReader(embed: Embed) {
  const X = await embed(taught.map((r) => r.text))
  // The agent practises with a reader that has not seen the line in front of it, so it learns
  // how far to trust the logs. That is what the folds are for.
  const practice = new Map<string, number[]>()
  for (let f = 0; f < FOLDS; f++) {
    const idx = taught.map((_, j) => j).filter((j) => taught[j].k % FOLDS !== f)
    const h = trainHead(idx.map((j) => X[j]), idx.map((j) => taught[j].y), LOG_CLASSES.length, TRAIN)
    taught.forEach((r, j) => { if (r.k % FOLDS === f) practice.set(r.key, predict(h, X[j])) })
  }
  const practised = taught.filter((r) => best(practice.get(r.key)!) === r.y).length
  const head = trainHead(X, taught.map((r) => r.y), LOG_CLASSES.length, TRAIN)
  const known = new Map<string, number[]>()
  const newLines = [...unread, ...strange]
  const N = await embed(newLines.map((r) => r.text))
  newLines.forEach((r, j) => known.set(r.key, predict(head, N[j])))
  const right = unread.filter((r) => best(known.get(r.key)!) === r.y).length
  const experience = learn(seedRange(1, PRACTICE).map((s) => randomIncident(s, { phrasing: 'past' })), (l) => practice.get(l.key)!)
  return { head, known, right, practised, experience, brain: buildBrain(experience), read: (l: LogLine) => known.get(l.key)! }
}

const embed = await embedder()
const transformer = await makeReader((ts) => twoViews(embed, ts))
const vector = tfidf(taught.map((r) => r.text))
const counting = await makeReader(async (ts) => ts.map(vector))

const seeds = seedRange(700_000_001, TEST)
const run = (r: typeof transformer, s: StrategyId, o = {}) => evaluate(r.brain, r.read, s, seeds, o)
const results = {
  builtAt: new Date().toISOString(), practice: PRACTICE, test: TEST,
  reader: { taught: taught.length, unread: unread.length, transformer: transformer.right, wordCount: counting.right, transformerPractice: transformer.practised, wordCountPractice: counting.practised },
  strategies: Object.fromEntries((['nightshift', 'chase', 'runbook', 'random'] as const).map((s) => [s, run(transformer, s)])),
  wordCountReader: run(counting, 'nightshift'),
  noisy: run(transformer, 'nightshift', { noise: 2 }),
  unseen: run(transformer, 'nightshift', { unseen: true }),
}
const round = (v: unknown) => (typeof v === 'number' ? +v.toPrecision(5) : v)
const out = join(import.meta.dirname, '../src/generated')
mkdirSync(out, { recursive: true })
const save = (name: string, data: unknown) => writeFileSync(join(out, name), JSON.stringify(data, (_, v) => round(v)))
save('results.json', results)
save('head.json', transformer.head)
save('lines.json', Object.fromEntries(transformer.known))
save('experience.json', transformer.experience)
const pc = (n: number, d: number) => `${((100 * n) / d).toFixed(1)}%`
console.log(`log reader, cross-validated: transformer ${pc(transformer.practised, taught.length)}, word count ${pc(counting.practised, taught.length)}`)
console.log(`log reader on unread lines: transformer ${pc(transformer.right, unread.length)}, word count ${pc(counting.right, unread.length)}`)
for (const [k, s] of Object.entries({ ...results.strategies, 'word-count logs': results.wordCountReader, 'double noise': results.noisy, 'unseen faults': results.unseen }))
  console.log(k.padEnd(16), `solved ${pc(s.solved, TEST)} wrong ${pc(s.wrong, TEST)} escalated ${pc(s.escalated, TEST)} (right service ${pc(s.escalatedNear, TEST)})`, `${Math.round(s.meanSeconds)}s`, `${s.meanChecks.toFixed(1)} checks, claims ${(100 * s.claimed).toFixed(1)}%`)
