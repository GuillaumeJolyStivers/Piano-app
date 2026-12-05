/**
 * GAME (openvpi, « Generative Adaptive MIDI Extractor ») : transcription du chant en notes, sur la piste
 * voix séparée. Code MIT ; poids de la version 1.0.0 (small), licence CC BY-NC-SA 4.0 (usage non
 * commercial), copie ONNX bdsqlsz/GAME-1.0-small-ONNX. Environ 51 Mo, téléchargés une fois puis en cache.
 */
const BASE = 'https://huggingface.co/bdsqlsz/GAME-1.0-small-ONNX/resolve/af554a8dbd4f628c91c654fdb61e3e45b3050f98';

export const GAME_FILES = {
  encoder: { url: `${BASE}/encoder.onnx`, sha256: '6b244c0c63adef2e02ba4cfff1d5ea7865ab028eb7331d71f7703421f1200f86' },
  segmenter: { url: `${BASE}/segmenter.onnx`, sha256: '9086665fe8a943cb479292273b8224b0e5af5717311dc93c6e53a47bf58edab7' },
  estimator: { url: `${BASE}/estimator.onnx`, sha256: 'bde3dabf9241795ff7487a0cd70d638eed4280b52c3cb73b8fba973bfb4b7e69' },
  dur2bd: { url: `${BASE}/dur2bd.onnx`, sha256: '80a5e360557c2291edf2fa673899e9a987a0aa51dc4b8b889d6c3b01d35a2bf1' },
  bd2dur: { url: `${BASE}/bd2dur.onnx`, sha256: '30a2db2cc8cc419331c417e5f6ad75ed38413c6df2b21c90797b3e9bd73f9378' },
} as const;

/** Réglages (valeurs recommandées par GAME) ; le modèle attend du 44,1 kHz, une trame = 10 ms */
export const GAME = { rate: 44100, timestep: 0.01, nsteps: 8, segThreshold: 0.2, estThreshold: 0.2, radius: 0.02, maxChunk: 40 };

export interface GameNote {
  /** hauteur MIDI décimale (La 440 = 69) */
  pitch: number;
  start: number;
  end: number;
}

export type GameMessage =
  | { type: 'progress'; pct: number }
  | { type: 'done'; notes: GameNote[]; secs: number; device: string }
  | { type: 'error'; message: string };
