import type { Program } from "./data";
import { wordpiece } from "./wordpiece";

export type Match = { program: number; score: number };
type Reader = { read: (text: string) => Promise<Match[]> };
let loading: Promise<Reader> | null = null;

/** Loads the text model once. It runs in the browser, so what you type stays on your device. */
export function loadReader(programs: Program[], onProgress: (share: number) => void): Promise<Reader> {
  return (loading ??= start(programs, onProgress).catch((e) => { loading = null; throw e; }));
}

async function start(programs: Program[], onProgress: (share: number) => void): Promise<Reader> {
  const ort = await import("onnxruntime-web/wasm");
  ort.env.wasm.numThreads = 1;
  const get = async (url: string) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url} returned ${r.status}`);
    return r;
  };
  const [meta, raw, words, model] = await Promise.all([
    get("/data/majors.json").then((r) => r.json() as Promise<{ owner: number[]; dim: number }>),
    get("/data/majors.bin").then((r) => r.arrayBuffer()),
    get("/model/vocab.txt").then((r) => r.text()),
    get("/model/minilm.onnx").then((r) => download(r, onProgress)),
  ]);
  const vocab = new Map(words.split("\n").map((w, i) => [w.trim(), i]));
  const net = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
  const table = new Int8Array(raw), { owner, dim } = meta;
  const norms = owner.map((_, i) => Math.hypot(...table.subarray(i * dim, (i + 1) * dim)));

  async function embed(text: string) {
    const ids = wordpiece(text, vocab), shape = [1, ids.length];
    const tensor = (v: number[]) => new ort.Tensor("int64", BigInt64Array.from(v, BigInt), shape);
    const out = await net.run({ input_ids: tensor(ids), attention_mask: tensor(ids.map(() => 1)), token_type_ids: tensor(ids.map(() => 0)) });
    const h = out[net.outputNames[0]].data as Float32Array, v = new Float32Array(dim);
    for (let i = 0; i < h.length; i++) v[i % dim] += h[i];
    const size = Math.hypot(...v);
    return v.map((x) => x / size);
  }

  return {
    async read(text) {
      const q = await embed(text), best = new Map<number, number>();
      for (let i = 0; i < owner.length; i++) {
        let dot = 0;
        for (let j = 0; j < dim; j++) dot += q[j] * table[i * dim + j];
        const score = dot / norms[i];
        if (score > (best.get(owner[i]) ?? -1)) best.set(owner[i], score);
      }
      // Near-ties go to the degree more colleges offer.
      const edge = (m: Match) => m.score + (m.program === TRADE ? 0 : COMMON * Math.log10(programs[m.program].at.length));
      return [...best].map(([program, score]) => ({ program, score })).sort((a, b) => edge(b) - edge(a)).slice(0, 4);
    },
  };
}

/** Stands for a job that people usually train for without a bachelor's degree. */
export const TRADE = -1;
const COMMON = 0.03;
const MODEL_BYTES = 22_869_072;
async function download(r: Response, onProgress: (share: number) => void) {
  const out = new Uint8Array(MODEL_BYTES), reader = r.body!.getReader();
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    out.set(value, at);
    at += value.length;
    onProgress(at / MODEL_BYTES);
  }
  if (at !== MODEL_BYTES) throw new Error("The model download was cut short");
  return out;
}

/** Below this the closest program is usually unrelated, so the app says it can't tell. */
export const TOO_WEAK = 0.42;
