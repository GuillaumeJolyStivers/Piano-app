/**
 * Mélodie chantée par GAME (voir game-config.ts), dans un processus à part arrêté juste après. Les hauteurs
 * sont recalées sur l'accordage de l'enregistrement (moyenne circulaire des écarts au demi-ton, pondérée par
 * la durée des notes). En cas d'échec (hors ligne…), null : la conversion garde le suivi de la voix SwiftF0.
 */
import type { RawNote } from './arrange';
import type { GameMessage, GameNote } from './game-config';

export function gameToRaw(notes: GameNote[]): RawNote[] {
  let cs = 0;
  let sn = 0;
  for (const n of notes) {
    const w = n.end - n.start;
    cs += w * Math.cos(2 * Math.PI * n.pitch);
    sn += w * Math.sin(2 * Math.PI * n.pitch);
  }
  const tune = cs || sn ? Math.atan2(sn, cs) / (2 * Math.PI) : 0;
  return notes.map((n) => {
    const p = n.pitch - tune;
    return { midi: Math.round(p), time: n.start, dur: Math.max(0.05, n.end - n.start), amp: 0.8, onset: 0.9, bend: p - Math.round(p) };
  });
}

/**
 * vocals : piste voix séparée, mono, 44,1 kHz. Calcul sur la carte graphique si possible ; device impose
 * l'un ou l'autre (banc de test).
 */
export function runGame(vocals: Float32Array, onProgress: (p: number) => void, device?: 'webgpu' | 'wasm'): Promise<RawNote[] | null> {
  const w = new Worker(new URL('./game-voice.worker.ts', import.meta.url), { type: 'module' });
  return new Promise((resolve) => {
    const done = (v: RawNote[] | null) => {
      w.terminate();
      resolve(v);
    };
    w.onmessage = (e: MessageEvent<GameMessage>) => {
      const m = e.data;
      if (m.type === 'progress') onProgress(m.pct);
      else if (m.type === 'done') {
        console.info(`Chant : GAME, ${m.notes.length} notes (calcul : ${m.device}, ${m.secs.toFixed(1)} s)`);
        done(m.notes.length ? gameToRaw(m.notes) : null);
      } else {
        console.warn('GAME indisponible :', m.message);
        done(null);
      }
    };
    w.onerror = (e) => {
      console.warn('GAME indisponible :', e.message);
      done(null);
    };
    const copy = vocals.slice();
    w.postMessage({ vocals: copy, device }, [copy.buffer]);
  });
}
