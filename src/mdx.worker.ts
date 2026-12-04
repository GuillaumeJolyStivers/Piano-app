/// <reference lib="webworker" />
/**
 * Processus de travail de Kim_Vocal_2 (voir mdx-config.ts) : morceau stéréo 44,1 kHz → voix mono.
 * Même traitement qu'UVR : tranches de 256 trames, STFT (Hann, centrée), 3072 premières fréquences en
 * 4 plans (réel/imaginaire × gauche/droite), le modèle prédit la voix, STFT inverse, bords de tranche
 * retirés. Les deux canaux passent dans une seule transformée complexe (gauche + i·droite).
 */
import * as ort from 'onnxruntime-web/webgpu';
import ortWasmUrl from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm?url';
import { MixedFFT } from './fft-mixed';
import { MDX, MDX_MODEL_SHA256, MDX_MODEL_URL, type MdxMessage } from './mdx-config';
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

let allowCpu = false;

async function session(model: ArrayBuffer): Promise<{ s: ort.InferenceSession; device: string }> {
  const gpu = 'gpu' in navigator && !!(await (navigator as unknown as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu?.requestAdapter().catch(() => null));
  // sur le processeur seul, le modèle est beaucoup trop lent (plusieurs minutes par chanson) : carte
  // graphique obligatoire, sinon la conversion garde la voix de HTDemucs ; le banc de test peut forcer le processeur
  if (gpu) return { s: await ort.InferenceSession.create(model, { executionProviders: ['webgpu'], graphOptimizationLevel: 'basic', logSeverityLevel: 3 }), device: 'webgpu' };
  if (allowCpu) return { s: await ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'basic', logSeverityLevel: 3 }), device: 'wasm' };
  throw new Error('pas de carte graphique (WebGPU)');
}

self.onmessage = async (e: MessageEvent<{ left: Float32Array; right: Float32Array; allowCpu?: boolean }>) => {
  allowCpu = !!e.data.allowCpu;
  const post = (m: MdxMessage, t: Transferable[] = []) => self.postMessage(m, t);
  try {
    ort.env.logLevel = 'error';
    ort.env.wasm.wasmPaths = { wasm: new URL(ortWasmUrl, self.location.href).href };
    ort.env.wasm.numThreads = 1;
    const t0 = performance.now();
    const { s, device } = await session(await fetchModel(MDX_MODEL_URL, MDX_MODEL_SHA256));
    post({ type: 'progress', pct: 0.05 });
    const { nFft: N, hop: H, dimF: F, dimT: T } = MDX;
    const chunk = H * (T - 1);
    const trim = N / 2;
    const gen = chunk - 2 * trim;
    const { left, right } = e.data;
    const n = left.length;
    const pad = gen - (n % gen);
    const total = trim + n + pad + trim;
    // morceau complété de silences aux deux bouts
    const mixL = new Float32Array(total);
    const mixR = new Float32Array(total);
    mixL.set(left, trim);
    mixR.set(right, trim);
    const win = new Float64Array(N);
    for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N); // Hann périodique
    const fft = new MixedFFT(N);
    const re = new Float64Array(N);
    const im = new Float64Array(N);
    const inp = new Float32Array(4 * F * T);
    const out = new Float32Array(n);
    const nChunks = Math.floor((total - chunk) / gen) + 1;
    const padded = chunk + N; // tranche avec réflexion de N/2 de chaque côté (STFT centrée)
    const segL = new Float64Array(padded);
    const segR = new Float64Array(padded);
    const accL = new Float64Array(N + H * (T - 1));
    const accR = new Float64Array(N + H * (T - 1));
    const wsum = new Float64Array(N + H * (T - 1));
    for (let t = 0; t < T; t++) for (let i = 0; i < N; i++) wsum[t * H + i] += win[i] * win[i];
    for (let c = 0; c < nChunks; c++) {
      const start = c * gen;
      // réflexion aux bords (comme torch.stft center=True, pad_mode='reflect')
      for (let i = 0; i < padded; i++) {
        let j = i - N / 2;
        if (j < 0) j = -j;
        if (j >= chunk) j = 2 * (chunk - 1) - j;
        segL[i] = mixL[start + j];
        segR[i] = mixR[start + j];
      }
      // STFT : gauche + i·droite, puis séparation des deux spectres
      for (let t = 0; t < T; t++) {
        const o = t * H;
        for (let i = 0; i < N; i++) {
          re[i] = segL[o + i] * win[i];
          im[i] = segR[o + i] * win[i];
        }
        fft.forward(re, im);
        for (let k = 0; k < F; k++) {
          const kk = k === 0 ? 0 : N - k;
          const zr = re[k], zi = im[k], cr = re[kk], ci = -im[kk];
          // L = (Z[k] + conj Z[N-k]) / 2 ; R = (Z[k] - conj Z[N-k]) / 2i
          inp[0 * F * T + k * T + t] = (zr + cr) / 2;
          inp[1 * F * T + k * T + t] = (zi + ci) / 2;
          inp[2 * F * T + k * T + t] = (zi - ci) / 2;
          inp[3 * F * T + k * T + t] = -(zr - cr) / 2;
        }
      }
      const res = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', inp, [1, 4, F, T]) });
      const y = res[s.outputNames[0]].data as Float32Array;
      // STFT inverse : Z = L + i·R (symétrie hermitienne de chaque canal), puis addition des trames
      accL.fill(0);
      accR.fill(0);
      for (let t = 0; t < T; t++) {
        re.fill(0);
        im.fill(0);
        for (let k = 0; k < F; k++) {
          const lr = y[0 * F * T + k * T + t], li = y[1 * F * T + k * T + t];
          const rr = y[2 * F * T + k * T + t], ri = y[3 * F * T + k * T + t];
          // Z[k] = L[k] + i R[k]
          re[k] = lr - ri;
          im[k] = li + rr;
          if (k > 0) {
            // Z[N-k] = conj(L[k]) + i conj(R[k])
            re[N - k] = lr + ri;
            im[N - k] = -li + rr;
          }
        }
        fft.inverse(re, im);
        const o = t * H;
        for (let i = 0; i < N; i++) {
          accL[o + i] += re[i] * win[i];
          accR[o + i] += im[i] * win[i];
        }
      }
      // retrait de la réflexion (N/2) et des bords de tranche (trim), moyenne des deux canaux
      for (let i = 0; i < gen; i++) {
        const p = N / 2 + trim + i;
        const dst = start + i;
        if (dst >= n) break;
        out[dst] = ((accL[p] + accR[p]) / 2) / Math.max(wsum[p], 1e-8);
      }
      post({ type: 'progress', pct: 0.05 + (0.95 * (c + 1)) / nChunks });
    }
    await s.release();
    post({ type: 'done', vocals: out, device, secs: (performance.now() - t0) / 1000 }, [out.buffer]);
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
