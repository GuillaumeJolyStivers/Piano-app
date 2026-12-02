/**
 * Séparation des instruments (Demucs, modèle HTDemucs de Meta) dans le navigateur.
 *
 * - Le modèle (≈ 180 Mo) est téléchargé une seule fois depuis Hugging Face, puis gardé dans le
 *   cache du navigateur (Cache Storage).
 * - Le calcul se fait sur la carte graphique (WebGPU) si possible, sinon sur le processeur (WASM).
 * - On ne garde que les pistes utiles au piano, en mono : chant, basse, autres instruments.
 *   La batterie est ignorée.
 */
import * as ort from 'onnxruntime-web/webgpu';
import { CONSTANTS, prepareModelInput, standaloneIspec, standaloneMask } from 'demucs-web';
// Adresse du moteur de calcul (≈ 22 Mo), fournie par Vite pour qu'elle soit juste partout
import ortWasmUrl from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm?url';

const MODEL_URL = 'https://huggingface.co/timcsy/demucs-web-onnx/resolve/main/htdemucs_embedded.onnx';
const MODEL_SIZE = 180_534_758;
// Empreinte SHA-256 du modèle publié (identique à l'ETag annoncé par Hugging Face)
const MODEL_SHA256 = 'e5e425c17683f163a472462eb5f5a4ffcd11c31858d57fbd0833b012d8b88077';
const CACHE_NAME = 'piano-rythme-modeles-v1';
const { TRAINING_SAMPLES, MODEL_SPEC_BINS, MODEL_SPEC_FRAMES, SEGMENT_OVERLAP } = CONSTANTS;
export const SEPARATION_RATE = CONSTANTS.SAMPLE_RATE; // 44100

export interface Stems {
  vocals: Float32Array;
  bass: Float32Array;
  other: Float32Array;
  device: 'webgpu' | 'wasm';
}

export type SeparationProgress = (stage: 'download' | 'load' | 'separate', pct: number, detail?: string) => void;

let sessionPromise: Promise<{ session: ort.InferenceSession; device: 'webgpu' | 'wasm' }> | null = null;

/** Le modèle est-il déjà dans le cache du navigateur ? (pour prévenir du téléchargement) */
export async function isModelCached(): Promise<boolean> {
  try {
    const cache = await caches.open(CACHE_NAME);
    return !!(await cache.match(MODEL_URL));
  } catch {
    return false;
  }
}

async function fetchModel(onProgress: SeparationProgress): Promise<ArrayBuffer> {
  let cache: Cache | null = null;
  try {
    cache = await caches.open(CACHE_NAME);
    const hit = await cache.match(MODEL_URL);
    if (hit) return await hit.arrayBuffer();
  } catch {
    cache = null; // pas de cache disponible (navigation privée…) : on télécharge quand même
  }
  const res = await fetch(MODEL_URL);
  if (!res.ok || !res.body) throw new Error(`Téléchargement du modèle impossible (HTTP ${res.status}).`);
  const total = Number(res.headers.get('Content-Length')) || MODEL_SIZE;
  const reader = res.body.getReader();
  const buf = new Uint8Array(total);
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (loaded + value.length > buf.length) throw new Error('Taille du modèle inattendue.');
    buf.set(value, loaded);
    loaded += value.length;
    onProgress('download', loaded / total, `${Math.round(loaded / 1e6)} / ${Math.round(total / 1e6)} Mo`);
  }
  const model = buf.buffer.slice(0, loaded);
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', model)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  if (digest !== MODEL_SHA256) throw new Error('Le modèle téléchargé est incomplet ou modifié. Réessaie plus tard.');
  try {
    await cache?.put(MODEL_URL, new Response(model.slice(0), { headers: { 'Content-Type': 'application/octet-stream' } }));
  } catch {
    // cache plein : tant pis, on retéléchargera la prochaine fois
  }
  return model;
}

async function getSession(onProgress: SeparationProgress, forceCpu = false) {
  if (forceCpu) sessionPromise = null;
  if (!sessionPromise) {
    sessionPromise = (async () => {
      ort.env.wasm.wasmPaths = { wasm: new URL(ortWasmUrl, document.baseURI).href };
      ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
      const model = await fetchModel(onProgress);
      onProgress('load', 0);
      const hasGpu = !forceCpu && 'gpu' in navigator && !!(await (navigator as any).gpu?.requestAdapter?.().catch(() => null));
      if (hasGpu) {
        try {
          const session = await ort.InferenceSession.create(model, { executionProviders: ['webgpu'], graphOptimizationLevel: 'basic' });
          return { session, device: 'webgpu' as const };
        } catch (e) {
          console.warn('WebGPU indisponible pour la séparation, bascule sur le processeur', e);
        }
      }
      const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'basic' });
      return { session, device: 'wasm' as const };
    })();
    sessionPromise.catch(() => (sessionPromise = null));
  }
  return sessionPromise;
}

/**
 * Sépare un morceau stéréo à 44,1 kHz. Même découpage que demucs-web (segments de 7,8 s avec
 * 25 % de chevauchement et fondu), mais on n'accumule que le chant, la basse et les autres
 * instruments, en mono, pour économiser la mémoire.
 */
export async function separate(left: Float32Array, right: Float32Array, onProgress: SeparationProgress): Promise<Stems> {
  let { session, device } = await getSession(onProgress);
  const total = left.length;
  const stride = Math.floor(TRAINING_SAMPLES * (1 - SEGMENT_OVERLAP));
  const nSeg = Math.max(1, Math.ceil(Math.max(0, total - TRAINING_SAMPLES) / stride) + 1);
  // ordre des pistes du modèle : batterie, basse, autres, chant
  const keep: [number, Float32Array][] = [
    [1, new Float32Array(total)],
    [2, new Float32Array(total)],
    [3, new Float32Array(total)],
  ];
  const weights = new Float32Array(total);
  let seg = 0;
  onProgress('separate', 0, `0 / ${nSeg}`);

  for (let start = 0; start < total; start += stride) {
    const end = Math.min(start + TRAINING_SAMPLES, total);
    const len = end - start;
    const segL = new Float32Array(TRAINING_SAMPLES);
    const segR = new Float32Array(TRAINING_SAMPLES);
    segL.set(left.subarray(start, end));
    segR.set(right.subarray(start, end));

    const input = prepareModelInput(segL, segR);
    const feeds: Record<string, ort.Tensor> = {
      [session.inputNames[0]]: new ort.Tensor('float32', input.waveform, [1, 2, TRAINING_SAMPLES]),
    };
    if (session.inputNames.length > 1) {
      feeds[session.inputNames[1]] = new ort.Tensor('float32', input.magSpec, [1, 4, MODEL_SPEC_BINS, MODEL_SPEC_FRAMES]);
    }
    let out: ort.InferenceSession.OnnxValueMapType;
    try {
      out = await session.run(feeds);
    } catch (e) {
      if (device !== 'webgpu') throw e;
      // la carte graphique a échoué en cours de calcul : on continue sur le processeur
      console.warn('WebGPU a échoué pendant la séparation, bascule sur le processeur', e);
      ({ session, device } = await getSession(onProgress, true));
      out = await session.run(feeds);
    }
    let timeData: Float32Array | null = null;
    let timeDims: readonly number[] = [];
    let freqData: Float32Array | null = null;
    for (const name of session.outputNames) {
      const t = out[name];
      if (t.dims.length === 4 && t.dims[2] === 2) { timeData = t.data as Float32Array; timeDims = t.dims; }
      else if (t.dims.length === 5 && t.dims[2] === 4) freqData = t.data as Float32Array;
    }
    if (!timeData) throw new Error('Sortie inattendue du modèle de séparation.');
    const samples = timeDims[3];
    const specs = freqData ? standaloneMask(freqData) : null;

    // fondu d'entrée/sortie pour recoller les segments
    const fade = stride * 0.5;
    for (const [track, acc] of keep) {
      const freq = specs ? standaloneIspec(specs[track], TRAINING_SAMPLES) : null;
      const base = track * 2 * samples;
      for (let i = 0; i < len; i++) {
        const w = Math.min(1, i / fade, (len - i) / fade);
        let l = timeData[base + i];
        let r = timeData[base + samples + i];
        if (freq) { l += freq.left[i] || 0; r += freq.right[i] || 0; }
        acc[start + i] += ((l + r) / 2) * w;
      }
    }
    for (let i = 0; i < len; i++) weights[start + i] += Math.min(1, i / fade, (len - i) / fade);
    for (const k of Object.keys(out)) out[k].dispose?.();

    seg++;
    onProgress('separate', seg / nSeg, `${seg} / ${nSeg}`);
    await new Promise((r) => setTimeout(r, 0));
    if (end >= total) break;
  }
  for (const [, acc] of keep) for (let i = 0; i < total; i++) if (weights[i] > 0) acc[i] /= weights[i];
  return { bass: keep[0][1], other: keep[1][1], vocals: keep[2][1], device };
}
