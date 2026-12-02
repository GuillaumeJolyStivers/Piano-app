/**
 * Séparation des instruments, côté page : pilote le processus de travail (separate.worker.ts).
 * Le processus est gardé entre deux conversions et arrêté par releaseSeparator(), ce qui rend
 * toute sa mémoire au système.
 */
import { CACHE_NAME, MODEL_URL, SEPARATION_RATE, type SeparationProgress, type Stems, type WorkerMessage } from './separate-config';

export { SEPARATION_RATE };
export type { SeparationProgress, Stems };

let worker: Worker | null = null;

/** Le modèle est-il déjà dans le cache du navigateur ? (pour prévenir du téléchargement) */
export async function isModelCached(): Promise<boolean> {
  try {
    const cache = await caches.open(CACHE_NAME);
    return !!(await cache.match(MODEL_URL));
  } catch {
    return false;
  }
}

export function separate(left: Float32Array, right: Float32Array, onProgress: SeparationProgress): Promise<Stems> {
  worker ??= new Worker(new URL('./separate.worker.ts', import.meta.url), { type: 'module' });
  const w = worker;
  return new Promise((resolve, reject) => {
    w.onmessage = (e: MessageEvent<WorkerMessage>) => {
      const m = e.data;
      if (m.type === 'progress') onProgress(m.stage, m.pct, m.detail);
      else if (m.type === 'done') resolve(m.stems);
      else reject(new Error(m.message));
    };
    w.onerror = (e) => {
      // processus planté (mémoire…) : on l'abandonne, le prochain essai en recrée un
      if (worker === w) worker = null;
      w.terminate();
      reject(new Error(e.message || 'La séparation a échoué (mémoire insuffisante ?).'));
    };
    // copies transférées : la page garde ses propres données
    const l = left.slice();
    const r = right.slice();
    w.postMessage({ left: l, right: r }, [l.buffer, r.buffer]);
  });
}

/** Arrête le processus de séparation : le navigateur rend toute sa mémoire (le modèle reste sur le disque). */
export async function releaseSeparator(): Promise<void> {
  if (!worker) return;
  worker.terminate();
  worker = null;
  console.info('Modèle de séparation libéré de la mémoire');
}
