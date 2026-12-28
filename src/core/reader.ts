// Turns a log line into a class. The transformer gives each line 384 numbers; this trains the
// small classifier that sits on top of them. A word-count version is the baseline to beat.
export interface Head { classes: number; dims: number; w: number[]; b: number[] }

export function softmax(z: number[]): number[] {
  const m = Math.max(...z), e = z.map((v) => Math.exp(v - m)), s = e.reduce((a, b) => a + b, 0)
  return e.map((v) => v / s)
}
export function predict(h: Head, x: ArrayLike<number>): number[] {
  const z = h.b.slice()
  for (let c = 0; c < h.classes; c++) { const o = c * h.dims; let s = 0; for (let d = 0; d < h.dims; d++) s += h.w[o + d] * x[d]; z[c] += s }
  return softmax(z)
}
/** Multinomial logistic regression, plain gradient descent with weight decay. */
export function trainHead(X: ArrayLike<number>[], y: number[], classes: number, { steps = 400, lr = 6, decay = 0.0015 } = {}): Head {
  const dims = X[0].length
  const h: Head = { classes, dims, w: new Array(classes * dims).fill(0), b: new Array(classes).fill(0) }
  for (let t = 0; t < steps; t++) {
    const gw = new Float64Array(classes * dims), gb = new Float64Array(classes)
    X.forEach((x, i) => {
      const p = predict(h, x)
      for (let c = 0; c < classes; c++) {
        const e = (p[c] - (y[i] === c ? 1 : 0)) / X.length
        gb[c] += e
        for (let d = 0; d < dims; d++) gw[c * dims + d] += e * x[d]
      }
    })
    for (let c = 0; c < classes; c++) h.b[c] -= lr * gb[c]
    for (let k = 0; k < gw.length; k++) h.w[k] -= lr * (gw[k] + decay * h.w[k])
  }
  return h
}

export const words = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().match(/[a-z]{2,}/g) ?? []
/**
 * Each line is read twice: as written, and with code names split into plain words
 * ("CertExpiredException" becomes "cert expired exception"). Practice data picked this.
 */
export async function twoViews(embed: (t: string[]) => Promise<number[][]>, lines: string[]): Promise<number[][]> {
  const raw = await embed(lines), plain = await embed(lines.map((l) => words(l).join(' ') || l))
  return raw.map((v, i) => [...v, ...plain[i]])
}
/** TF-IDF: counts words, and gives rare words more weight. */
export function tfidf(docs: string[]): (s: string) => number[] {
  const df = new Map<string, number>()
  for (const d of docs) for (const w of new Set(words(d))) df.set(w, (df.get(w) ?? 0) + 1)
  const vocab = [...df.keys()], at = new Map(vocab.map((w, i) => [w, i]))
  return (s) => {
    const v = new Array(vocab.length).fill(0)
    for (const w of words(s)) { const i = at.get(w); if (i !== undefined) v[i] += Math.log((1 + docs.length) / (1 + df.get(w)!)) + 1 }
    const n = Math.hypot(...v) || 1
    return v.map((x) => x / n)
  }
}
