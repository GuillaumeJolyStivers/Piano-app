/**
 * Isolation fine du chant par Kim_Vocal_2 (voir mdx-config.ts), dans un processus à part arrêté juste
 * après. En cas d'échec (hors ligne, mémoire…), null : la conversion garde la voix de HTDemucs.
 */
import type { MdxMessage } from './mdx-config';

/** Carte graphique utilisable (WebGPU) : sans elle, Kim_Vocal_2 serait trop lent */
async function hasGpu(): Promise<boolean> {
  try {
    const gpu = (navigator as unknown as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    return !!gpu && !!(await gpu.requestAdapter());
  } catch {
    return false;
  }
}

/**
 * left, right : morceau stéréo à 44,1 kHz ; résultat : voix mono à 44,1 kHz. Sans carte graphique, null tout
 * de suite (sauf allowCpu, pour le banc de test).
 */
export async function runMdxVocals(left: Float32Array, right: Float32Array, onProgress: (p: number) => void, allowCpu = false): Promise<Float32Array | null> {
  if (!allowCpu && !(await hasGpu())) {
    console.info('Kim_Vocal_2 : pas de carte graphique, voix de HTDemucs gardée');
    return null;
  }
  const w = new Worker(new URL('./mdx.worker.ts', import.meta.url), { type: 'module' });
  return new Promise((resolve) => {
    const done = (v: Float32Array | null) => {
      w.terminate();
      resolve(v);
    };
    w.onmessage = (e: MessageEvent<MdxMessage>) => {
      const m = e.data;
      if (m.type === 'progress') onProgress(m.pct);
      else if (m.type === 'done') {
        console.info(`Chant isolé : Kim_Vocal_2 (calcul : ${m.device}, ${m.secs.toFixed(1)} s)`);
        done(m.vocals);
      } else {
        console.warn('Kim_Vocal_2 indisponible :', m.message);
        done(null);
      }
    };
    w.onerror = (e) => {
      console.warn('Kim_Vocal_2 indisponible :', e.message);
      done(null);
    };
    const l = left.slice();
    const r = right.slice();
    w.postMessage({ left: l, right: r, allowCpu }, [l.buffer, r.buffer]);
  });
}
