import { env, pipeline } from '@huggingface/transformers'
import head from '../generated/head.json'
import { predict, twoViews } from '../core/reader.ts'

env.allowLocalModels = true
env.allowRemoteModels = false
env.localModelPath = '/models/'
env.backends.onnx.wasm!.wasmPaths = '/ort/'
env.backends.onnx.wasm!.numThreads = 1

type Extractor = (t: string, o: { pooling: 'mean'; normalize: boolean }) => Promise<{ data: Float32Array }>
let model: Promise<Extractor> | null = null
self.onmessage = async ({ data }: MessageEvent<{ id: number; line: string }>) => {
  try {
    model ??= pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', {
      dtype: 'q8', device: 'wasm',
      progress_callback: (p: { status: string; file?: string; progress?: number }) => { if (p.status === 'progress' && p.file?.endsWith('.onnx')) self.postMessage({ progress: p.progress }) },
    }) as unknown as Promise<Extractor>
    const run = await model
    const t = performance.now()
    const [x] = await twoViews(async (ls) => { const out: number[][] = []; for (const l of ls) out.push(Array.from((await run(l, { pooling: 'mean', normalize: true })).data)); return out }, [data.line])
    self.postMessage({ id: data.id, probs: predict(head, x), ms: performance.now() - t })
  } catch (e) { model = null; console.error(e); self.postMessage({ id: data.id, error: String(e) }) }
}
