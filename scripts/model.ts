// Fetches the sentence model once, checks it is the exact file we expect, and embeds text with it.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { env, pipeline } from '@huggingface/transformers'

export const MODEL = 'Xenova/all-MiniLM-L6-v2'
const DIR = join(import.meta.dirname, '../public/models/v1')
const FILES = ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_quantized.onnx']
const WEIGHTS_SHA256 = 'afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1'

export async function fetchModel() {
  for (const f of FILES) {
    const to = join(DIR, MODEL, f)
    if (existsSync(to)) continue
    const res = await fetch(`https://huggingface.co/${MODEL}/resolve/main/${f}`)
    if (!res.ok) throw new Error(`Could not download ${f}: HTTP ${res.status}`)
    mkdirSync(dirname(to), { recursive: true })
    writeFileSync(to, Buffer.from(await res.arrayBuffer()))
  }
  const sha = createHash('sha256').update(readFileSync(join(DIR, MODEL, FILES[3]))).digest('hex')
  if (sha !== WEIGHTS_SHA256) throw new Error(`Model weights changed: ${sha}`)
}
export async function embedder() {
  await fetchModel()
  env.localModelPath = DIR
  env.allowRemoteModels = false
  const run = await pipeline('feature-extraction', MODEL, { dtype: 'q8' })
  // One line at a time, exactly as the browser does it, because padding shifts quantised results.
  return async (texts: string[]) => {
    const out: number[][] = []
    for (const t of texts) out.push(Array.from((await run(t, { pooling: 'mean', normalize: true })).data as Float32Array))
    return out
  }
}
