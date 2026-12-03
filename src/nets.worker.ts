/// <reference lib="webworker" />
/**
 * Processus de travail des petits réseaux d'analyse : temps (Beat This!) et accords (ChordNet).
 * Calcul sur le processeur (WASM) : les modèles sont petits, et c'est le chemin le plus fiable.
 * Chaque réseau peut échouer seul (hors ligne…) : l'analyse se rabat alors sur les notes.
 */
import * as ort from 'onnxruntime-web/webgpu';
import ortWasmUrl from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm?url';
import { BEATNET, chunkStarts, logMel } from './beat-net';
import { CHORDNET } from './chord-net';
import { logCqt } from './cqt';
import { BEAT_MODEL_SHA256, BEAT_MODEL_URL, CHORD_MODEL_SHA256, CHORD_MODEL_URL, type NetsMessage, type NetsResult } from './nets-config';
import { CACHE_NAME } from './separate-config';

async function fetchModel(url: string, sha: string): Promise<ArrayBuffer> {
  let cache: Cache | null = null;
  try {
    cache = await caches.open(CACHE_NAME);
    const hit = await cache.match(url);
    if (hit) return await hit.arrayBuffer();
  } catch {
    cache = null;
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Téléchargement du modèle impossible (HTTP ${res.status}).`);
  const model = await res.arrayBuffer();
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', model)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  if (digest !== sha) throw new Error('Le modèle téléchargé est incomplet ou modifié.');
  try {
    await cache?.put(url, new Response(model.slice(0), { headers: { 'Content-Type': 'application/octet-stream' } }));
  } catch {
    // cache plein : on retéléchargera
  }
  return model;
}

async function beats(audio: Float32Array, melUrl: string, progress: (p: number) => void): Promise<{ beat: Float32Array; down: Float32Array }> {
  const modelP = fetchModel(BEAT_MODEL_URL, BEAT_MODEL_SHA256);
  const melRes = await fetch(melUrl);
  if (!melRes.ok) throw new Error('Filtres mel introuvables.');
  const { data, frames } = logMel(audio, new Float32Array(await melRes.arrayBuffer()));
  progress(0.2);
  const session = await ort.InferenceSession.create(await modelP, { executionProviders: ['wasm'], logSeverityLevel: 3 });
  const { chunk, border, mels } = BEATNET;
  const out = new Float32Array(frames);
  const outDown = new Float32Array(frames);
  const filled = new Uint8Array(frames);
  const starts = chunkStarts(frames);
  for (let c = 0; c < starts.length; c++) {
    const s = starts[c];
    const seg = new Float32Array(chunk * mels);
    const lo = Math.max(0, s);
    const hi = Math.min(frames, s + chunk);
    seg.set(data.subarray(lo * mels, hi * mels), (lo - s) * mels);
    const r = await session.run({ spect: new ort.Tensor('float32', seg, [1, chunk, mels]) });
    const b = r.beat.data as Float32Array;
    const db = r.downbeat?.data as Float32Array | undefined;
    // chaque trame garde la première prédiction (hors bords de fenêtre)
    for (let i = border; i < chunk - border; i++) {
      const t = s + i;
      if (t >= 0 && t < frames && !filled[t]) {
        out[t] = b[i];
        outDown[t] = db ? db[i] : -10;
        filled[t] = 1;
      }
    }
    progress(0.2 + (0.8 * (c + 1)) / starts.length);
  }
  await session.release();
  return { beat: out, down: outDown };
}

async function chords(audio: Float32Array, progress: (p: number) => void): Promise<Float32Array> {
  const modelP = fetchModel(CHORD_MODEL_URL, CHORD_MODEL_SHA256);
  const { data, frames } = logCqt(
    audio,
    { sr: CHORDNET.sampleRate, hop: CHORDNET.hop, fmin: 32.70319566257483, bins: CHORDNET.bins, binsPerOctave: 24 },
    (p) => progress(p * 0.7),
  );
  const session = await ort.InferenceSession.create(await modelP, { executionProviders: ['wasm'], logSeverityLevel: 3 });
  // le modèle prend exactement 16 fenêtres de 108 trames
  const W = CHORDNET.frames;
  const B = CHORDNET.bins;
  const C = CHORDNET.classes;
  const group = 16 * W;
  const logits = new Float32Array(frames * C);
  const nGroups = Math.ceil(frames / group);
  for (let g = 0; g < nGroups; g++) {
    const from = g * group;
    const to = Math.min(frames, from + group);
    const feat = new Float32Array(group * B);
    feat.set(data.subarray(from * B, to * B));
    const out = await session.run({ features: new ort.Tensor('float32', feat, [16, W, B]) });
    logits.set((out.logits.data as Float32Array).subarray(0, (to - from) * C), from * C);
    progress(0.7 + (0.3 * (g + 1)) / nGroups);
  }
  await session.release();
  return logits;
}

self.onmessage = async (e: MessageEvent<{ audio: Float32Array; melUrl: string }>) => {
  const post = (m: NetsMessage, transfer: Transferable[] = []) => self.postMessage(m, transfer);
  ort.env.logLevel = 'error'; // avertissements internes sans conséquence
  ort.env.wasm.wasmPaths = { wasm: new URL(ortWasmUrl, self.location.href).href };
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
  const result: NetsResult = { chordLogits: null, beatLogits: null, downLogits: null };
  let t0 = performance.now();
  try {
    const bt = await beats(e.data.audio, e.data.melUrl, (p) => post({ type: 'progress', pct: p * 0.4 }));
    result.beatLogits = bt.beat;
    result.downLogits = bt.down;
  } catch (err) {
    console.warn('Réseau des temps indisponible :', err);
  }
  if (result.beatLogits) console.info(`Temps : réseau Beat This! (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  t0 = performance.now();
  try {
    result.chordLogits = await chords(e.data.audio, (p) => post({ type: 'progress', pct: 0.4 + p * 0.6 }));
  } catch (err) {
    console.warn('Réseau des accords indisponible :', err);
  }
  if (result.chordLogits) console.info(`Accords : réseau ChordNet (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  const transfer = [result.chordLogits?.buffer, result.beatLogits?.buffer, result.downLogits?.buffer].filter(Boolean) as ArrayBuffer[];
  post({ type: 'done', result }, transfer);
};
