/**
 * Isolation fine du chant : Kim_Vocal_2 (KimberleyJensen, distribué avec Ultimate Vocal Remover, licence
 * MIT, crédits UVR), modèle MDX-Net en ONNX (copie aaatmy/uvr-mdx-net-onnx, 67 Mo). La voix obtenue est
 * plus propre que celle de HTDemucs : GAME y entend mieux la mélodie (banc : YMCA 44 → 39 retouches/min).
 */
export const MDX_MODEL_URL =
  'https://huggingface.co/aaatmy/uvr-mdx-net-onnx/resolve/1d1cf7c799e578a6ba1167c6ecbb010fe4c92649/Kim_Vocal_2.onnx';
export const MDX_MODEL_SHA256 = 'ce74ef3b6a6024ce44211a07be9cf8bc6d87728cc852a68ab34eb8e58cde9c8b';
/** Réglages du modèle (tableau public d'UVR) : STFT, fréquences gardées, trames par tranche */
export const MDX = { rate: 44100, nFft: 7680, hop: 1024, dimF: 3072, dimT: 256 };

export type MdxMessage =
  | { type: 'progress'; pct: number }
  | { type: 'done'; vocals: Float32Array; device: string; secs: number }
  | { type: 'error'; message: string };
