/** Petits réseaux d'analyse musicale, téléchargés une fois depuis Hugging Face puis gardés en cache. */
/** Accords : ChordMini ChordNet 2E1D, export ONNX (licence MIT), ≈ 17 Mo */
export const CHORD_MODEL_URL =
  'https://huggingface.co/musetric/chordmini-onnx/resolve/8ab85fc0f61439900cd07ac21257a43eac57075c/chordnet.onnx';
export const CHORD_MODEL_SHA256 = '1faee8e1cf168300afe0f47517e76836ac200c3841b0fb430fad7dfea5ad6394';
/** Temps : Beat This! small0, export ONNX (licence MIT), ≈ 10 Mo */
export const BEAT_MODEL_URL =
  'https://huggingface.co/openmirlab/beat-this-onnx/resolve/1677583e5382330c61ea206c5b84a1460f5cbe0a/beat_this_small0.onnx';
export const BEAT_MODEL_SHA256 = '74b5d843cf6ace5fd67045b3fa3825a1ed1d4c04ccc6063631484efa2455846d';

export interface NetsResult {
  /** [trames de 93 ms × 170] ou null si indisponible */
  chordLogits: Float32Array | null;
  /** [trames de 20 ms] ou null si indisponible */
  beatLogits: Float32Array | null;
  /** premiers temps de mesure (même réseau), [trames de 20 ms] ou null */
  downLogits?: Float32Array | null;
}

export type NetsMessage =
  | { type: 'progress'; pct: number }
  | { type: 'done'; result: NetsResult }
  | { type: 'error'; message: string };
