/**
 * Petits réseaux d'analyse (temps, accords), dans un processus à part arrêté juste après
 * (toute sa mémoire est rendue). Ce qui échoue revient à null : l'analyse se rabat sur les notes.
 */
import type { NetsMessage, NetsResult } from './nets-config';

/** audio : mono, 22 050 Hz (moyenne des deux canaux). */
export function runNets(audio: Float32Array, onProgress: (p: number) => void): Promise<NetsResult> {
  const w = new Worker(new URL('./nets.worker.ts', import.meta.url), { type: 'module' });
  const none: NetsResult = { chordLogits: null, beatLogits: null };
  return new Promise((resolve) => {
    const done = (v: NetsResult) => {
      w.terminate();
      resolve(v);
    };
    w.onmessage = (e: MessageEvent<NetsMessage>) => {
      const m = e.data;
      if (m.type === 'progress') onProgress(m.pct);
      else if (m.type === 'done') done(m.result);
      else {
        console.warn("Réseaux d'analyse indisponibles :", m.message);
        done(none);
      }
    };
    w.onerror = (e) => {
      console.warn("Réseaux d'analyse indisponibles :", e.message);
      done(none);
    };
    const copy = audio.slice();
    w.postMessage({ audio: copy, melUrl: new URL('beat-this/mel.bin', document.baseURI).href }, [copy.buffer]);
  });
}
