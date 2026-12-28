import { env, pipeline } from '@huggingface/transformers'
import head from '../generated/head.json'
import { predict, twoViews } from '../core/reader.ts'

// The model is served from this site. It is set up as a "remote" host because the library asks for
// the size of remote files with a tiny range request. For local paths it downloads the whole
// 23 MB file a second time just to read its size.
env.allowLocalModels = false
env.remoteHost = `${self.location.origin}/models/v1/`
env.remotePathTemplate = '{model}/'
env.backends.onnx.wasm!.wasmPaths = '/ort/'
env.backends.onnx.wasm!.numThreads = 1

type Extractor = (t: string, o: { pooling: 'mean'; normalize: boolean }) => Promise<{ data: Float32Array }>
const load = () => pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', {
  dtype: 'q8', device: 'wasm',
  progress_callback: (p: { status: string; file?: string; progress?: number }) => { if (p.status === 'progress' && p.file?.endsWith('.onnx')) self.postMessage({ progress: p.progress }) },
}) as unknown as Promise<Extractor>
let model: Promise<Extractor> | null = null
self.onmessage = async ({ data }: MessageEvent<{ id: number; line: string }>) => {
  try {
    // One quiet retry, because a dropped connection on a big file is common on phones.
    model ??= load().catch(() => new Promise((r) => setTimeout(r, 1000)).then(load))
    const run = await model
    const t = performance.now()
    const [x] = await twoViews(async (ls) => { const out: number[][] = []; for (const l of ls) out.push(Array.from((await run(l, { pooling: 'mean', normalize: true })).data)); return out }, [data.line])
    self.postMessage({ id: data.id, probs: predict(head, x), ms: performance.now() - t })
  } catch (e) { model = null; console.error(e); self.postMessage({ id: data.id, error: String(e) }) }
}
