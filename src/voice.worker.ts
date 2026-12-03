/// <reference lib="webworker" />
/** Processus de travail du suivi de la voix (SwiftF0) : renvoie hauteur et confiance par trame de 16 ms. */
import * as ort from 'onnxruntime-web/webgpu';
import ortWasmUrl from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm?url';
import { SWIFT } from './voice-config';

export type VoiceMessage =
  | { type: 'progress'; pct: number }
  | { type: 'done'; pitch: Float32Array; confidence: Float32Array }
  | { type: 'error'; message: string };

self.onmessage = async (e: MessageEvent<{ audio: Float32Array; modelUrl: string }>) => {
  const post = (m: VoiceMessage, transfer: Transferable[] = []) => self.postMessage(m, transfer);
  try {
    const { audio, modelUrl } = e.data;
    ort.env.logLevel = 'error'; // avertissements internes sans conséquence
  ort.env.wasm.wasmPaths = { wasm: new URL(ortWasmUrl, self.location.href).href };
    ort.env.wasm.numThreads = 1;
    const res = await fetch(modelUrl);
    if (!res.ok) throw new Error(`Modèle de voix introuvable (HTTP ${res.status}).`);
    const session = await ort.InferenceSession.create(await res.arrayBuffer(), { executionProviders: ['wasm'], logSeverityLevel: 3 });
    const { hop, window: W, left: LEFT, lookahead: LA } = SWIFT;
    const n = Math.max(1, Math.floor(audio.length / hop));
    const pitch = new Float32Array(n);
    const confidence = new Float32Array(n);
    // par fenêtres de 30 s, avec le contexte dont le modèle a besoin de chaque côté
    for (let start = 0; start < n; start += W) {
      const end = Math.min(start + W, n);
      const left = Math.max(0, start - LEFT);
      const chunk = end < n ? audio.subarray(left * hop, (end + LA) * hop) : audio.subarray(left * hop);
      const out = await session.run({
        audio: new ort.Tensor('float32', Float32Array.from(chunk), [1, chunk.length]),
        fmin: new ort.Tensor('float32', new Float32Array([SWIFT.fmin]), []),
        fmax: new ort.Tensor('float32', new Float32Array([SWIFT.fmax]), []),
      });
      const p = out.pitch.data as Float32Array;
      const c = out.confidence.data as Float32Array;
      for (let f = start; f < end; f++) {
        pitch[f] = p[f - left] ?? 0;
        confidence[f] = c[f - left] ?? 0;
      }
      post({ type: 'progress', pct: end / n });
    }
    await session.release();
    post({ type: 'done', pitch, confidence }, [pitch.buffer, confidence.buffer]);
  } catch (err) {
    post({ type: 'error', message: (err as Error).message || String(err) });
  }
};
