/// <reference lib="webworker" />
/**
 * Processus de travail de GAME : voix séparée (44,1 kHz) → notes chantées. Découpage aux silences, puis
 * pour chaque tranche : encodeur, découpage en notes (D3PM, 8 pas), estimation des hauteurs.
 * Calcul sur la carte graphique (WebGPU) quand il y en a une, sinon sur le processeur (WASM, un seul cœur
 * faute d'isolation de la page : bien plus lent). Si la carte graphique échoue, on reprend sur le processeur.
 */
import * as ort from 'onnxruntime-web/webgpu';
import ortWasmUrl from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm?url';
import { GAME, GAME_FILES, type GameMessage, type GameNote } from './game-config';
import { sliceAtSilences } from './game-slicer';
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

type Sessions = Record<keyof typeof GAME_FILES, ort.InferenceSession>;

type Device = 'webgpu' | 'wasm';

async function hasGpu(): Promise<boolean> {
  try {
    const gpu = (navigator as unknown as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    return !!gpu && !!(await gpu.requestAdapter());
  } catch {
    return false;
  }
}

const models = new Map<string, ArrayBuffer>();

async function loadSessions(device: Device, progress: (p: number) => void): Promise<Sessions> {
  const keys = Object.keys(GAME_FILES) as (keyof typeof GAME_FILES)[];
  const out = {} as Sessions;
  let k = 0;
  try {
    for (const key of keys) {
      let buf = models.get(key);
      if (!buf) models.set(key, (buf = await fetchModel(GAME_FILES[key].url, GAME_FILES[key].sha256)));
      // sur la carte graphique, les rares opérations qu'elle ne sait pas faire passent au processeur
      out[key] = await ort.InferenceSession.create(buf, {
        executionProviders: device === 'webgpu' ? ['webgpu', 'wasm'] : ['wasm'],
        logSeverityLevel: 3,
      });
      progress(++k / keys.length);
    }
  } catch (err) {
    for (const s of Object.values(out)) await s.release();
    throw err;
  }
  return out;
}

const bool = (data: Uint8Array | boolean[], dims: number[]) => new ort.Tensor('bool', data as Uint8Array, dims);

async function transcribe(S: Sessions, w: Float32Array): Promise<GameNote[]> {
  const dur = new ort.Tensor('float32', new Float32Array([w.length / GAME.rate]), [1]);
  const enc = await S.encoder.run({ waveform: new ort.Tensor('float32', w, [1, w.length]), duration: dur });
  const { x_seg, x_est, maskT } = enc;
  const known = (await S.dur2bd.run({ durations: new ort.Tensor('float32', new Float32Array([w.length / GAME.rate]), [1, 1]), maskT })).boundaries;
  const segIn = new Set(S.segmenter.inputNames);
  let prev = known;
  for (let i = 0; i < GAME.nsteps; i++) {
    const feed: Record<string, ort.Tensor> = {
      x_seg,
      known_boundaries: known,
      maskT,
      threshold: new ort.Tensor('float32', new Float32Array([GAME.segThreshold]), []),
      radius: new ort.Tensor('int64', new BigInt64Array([BigInt(Math.round(GAME.radius / GAME.timestep))]), []),
    };
    if (segIn.has('language')) feed.language = new ort.Tensor('int64', new BigInt64Array([0n]), [1]);
    if (segIn.has('prev_boundaries')) feed.prev_boundaries = prev;
    if (segIn.has('t')) feed.t = new ort.Tensor('float32', new Float32Array([i / GAME.nsteps]), [1]);
    prev = (await S.segmenter.run(feed)).boundaries;
    if (!segIn.has('t')) break;
  }
  const bd = await S.bd2dur.run({ boundaries: prev, maskT });
  const est = await S.estimator.run({ x_est, boundaries: prev, maskT, maskN: bd.maskN, threshold: new ort.Tensor('float32', new Float32Array([GAME.estThreshold]), []) });
  const durations = bd.durations.data as Float32Array;
  const maskN = bd.maskN.data as Uint8Array;
  const presence = est.presence.data as Uint8Array;
  const scores = est.scores.data as Float32Array;
  const notes: GameNote[] = [];
  let t = 0;
  for (let n = 0; n < durations.length; n++) {
    if (!maskN[n]) continue;
    if (presence[n]) notes.push({ pitch: scores[n], start: t, end: t + durations[n] });
    t += durations[n];
  }
  return notes;
}

self.onmessage = async (e: MessageEvent<{ vocals: Float32Array; device?: Device }>) => {
  const post = (m: GameMessage) => self.postMessage(m);
  try {
    ort.env.logLevel = 'error';
    ort.env.wasm.wasmPaths = { wasm: new URL(ortWasmUrl, self.location.href).href };
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
    const t0 = performance.now();
    // carte graphique si possible (le banc de test peut imposer l'un ou l'autre)
    let device: Device = e.data.device ?? ((await hasGpu()) ? 'webgpu' : 'wasm');
    let S: Sessions;
    try {
      S = await loadSessions(device, (p) => post({ type: 'progress', pct: p * 0.15 }));
    } catch (err) {
      if (device !== 'webgpu' || e.data.device) throw err;
      console.warn('GAME : carte graphique indisponible, calcul sur le processeur', err);
      device = 'wasm';
      S = await loadSessions(device, (p) => post({ type: 'progress', pct: p * 0.15 }));
    }
    // volume ramené à une crête de 0,9 (comme le banc de test)
    const x = e.data.vocals;
    let peak = 0;
    for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
    if (peak > 0) for (let i = 0; i < x.length; i++) x[i] = (x[i] / peak) * 0.9;
    // tranches chantées, les très longues recoupées (mémoire)
    const slices = sliceAtSilences(x, GAME.rate).flatMap((s) => {
      const max = GAME.maxChunk * GAME.rate;
      if (s.wave.length <= max) return [s];
      const parts = [];
      for (let a = 0; a < s.wave.length; a += max) parts.push({ offset: s.offset + a / GAME.rate, wave: s.wave.subarray(a, a + max) });
      return parts;
    });
    const total = slices.reduce((n, s) => n + s.wave.length, 0) || 1;
    let done = 0;
    const notes: GameNote[] = [];
    for (const s of slices) {
      if (s.wave.length >= GAME.rate * 0.2) {
        let got: GameNote[];
        try {
          got = await transcribe(S, s.wave.slice());
        } catch (err) {
          // échec sur la carte graphique en cours de route : on reprend cette tranche et la suite sur le processeur
          if (device !== 'webgpu' || e.data.device) throw err;
          console.warn('GAME : erreur sur la carte graphique, suite sur le processeur', err);
          for (const x of Object.values(S)) await x.release();
          device = 'wasm';
          S = await loadSessions(device, () => {});
          got = await transcribe(S, s.wave.slice());
        }
        for (const n of got) notes.push({ pitch: n.pitch, start: n.start + s.offset, end: n.end + s.offset });
      }
      done += s.wave.length;
      post({ type: 'progress', pct: 0.15 + (0.85 * done) / total });
    }
    for (const s of Object.values(S)) await s.release();
    post({ type: 'done', notes, secs: (performance.now() - t0) / 1000, device });
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
