# Nightshift

An on-call AI agent you can test. Break a simulated online store, and the agent works out what you did by choosing which logs and metrics to check. It runs fully in the browser, with no server and no API key.

## What it does

1. **Simulates an outage.** 13 services, 12 kinds of fault, 44 ways to break. Symptoms spread from a broken service to whatever depends on it, with false alarms mixed in (`src/core/sim.ts`).
2. **Investigates.** The agent keeps a probability for every possible cause. Before each check it works out how much doubt that check should remove per second, runs the best one, and updates (`src/core/agent.ts`).
3. **Reads logs.** A small transformer (all-MiniLM-L6-v2) turns each line into numbers, and a classifier trained in this repo names the problem (`src/core/reader.ts`).
4. **Stops or asks for help.** It names a cause at 90%, after checking that service twice. Otherwise it hands over to a person.

## Results

2,000 incidents it had never seen, with log lines worded differently from the ones it learned from. The build recomputes these and the site shows the latest numbers.

| How it picks checks | Right cause | Called a person | Wrong cause | Average time |
| --- | --- | --- | --- | --- |
| **Nightshift** | **90.4%** | 8.4% | 1.1% | 2 min 12 s |
| Chase the top suspect | 87.7% | 11.3% | 1.0% | 2 min 34 s |
| Fixed checklist | 27.1% | 71.8% | 1.1% | 4 min 4 s |
| Random checks | 29.3% | 70.3% | 0.5% | 6 min 6 s |

On faults it was never taught, it asked for help 76.5% of the time and wrongly named a cause 23.4% of the time.

The transformer got 77% of 112 held-out log lines right, against 73% for TF-IDF word counts. That gap is small. In cross-validation on the 196 training lines it was 88% against 73%.

## What I learned building it

- **The first version was overconfident.** It claimed 96% and was right about 86% of the time. Reading the wrong runs showed a simulator bug: false alarms were spreading like real failures, so some incidents had two causes.
- **Related evidence is not separate evidence.** Two slow services are often one problem seen twice, so each clue is discounted (`DISCOUNT`).
- **"I don't know" has to be an option.** Without enough weight on "something else", the agent named a wrong cause for 36% of new faults. Hiding one known fault at a time was the way to tune that (`npm run tune`).

Settings were chosen on practice data only. The final test incidents were scored twice during development: once before the "I don't know" and log reader changes, and once after. I wrote the training and test log lines myself, and I had seen early test errors before adding more training lines, so treat the log reader score as a guide.

## Limits

The store is simulated, and I chose how faults spread and how long checks take. The agent assumes one thing broke. There is no large language model in it.

## Run it

Needs Node 22.18 or newer. The first build downloads the model from Hugging Face and checks its hash.

```
npm install
npm run setup   # train the reader, teach the agent, score it
npm run dev
npm test
```

React, TypeScript, Vite, Transformers.js, Vitest.
