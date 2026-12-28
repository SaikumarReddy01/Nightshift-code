// Serves the WebAssembly that runs the model from this site instead of someone else's CDN.
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
const near = createRequire(createRequire(import.meta.url).resolve('@huggingface/transformers'))
const from = dirname(near.resolve('onnxruntime-web')), to = join(import.meta.dirname, '../public/ort')
mkdirSync(to, { recursive: true })
for (const f of readdirSync(from)) if (/^ort-wasm-simd-threaded(\.asyncify)?\.(mjs|wasm)$/.test(f)) copyFileSync(join(from, f), join(to, f))
