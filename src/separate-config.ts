/** Réglages partagés entre la page et le processus de séparation. */
export const MODEL_URL = 'https://huggingface.co/timcsy/demucs-web-onnx/resolve/main/htdemucs_embedded.onnx';
export const MODEL_SIZE = 180_534_758;
// Empreinte SHA-256 du modèle publié (identique à l'ETag annoncé par Hugging Face)
export const MODEL_SHA256 = 'e5e425c17683f163a472462eb5f5a4ffcd11c31858d57fbd0833b012d8b88077';
export const CACHE_NAME = 'piano-rythme-modeles-v1';
export const SEPARATION_RATE = 44100;

export interface Stems {
  vocals: Float32Array;
  bass: Float32Array;
  other: Float32Array;
  device: 'webgpu' | 'wasm';
}

export type SeparationProgress = (stage: 'download' | 'load' | 'separate', pct: number, detail?: string) => void;

export type WorkerMessage =
  | { type: 'progress'; stage: 'download' | 'load' | 'separate'; pct: number; detail?: string }
  | { type: 'done'; stems: Stems }
  | { type: 'error'; message: string };
