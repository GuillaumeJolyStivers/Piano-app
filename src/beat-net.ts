/**
 * Temps de la musique par le réseau « Beat This! » (JKU Linz, licence MIT, version small0 ≈ 10 Mo) :
 * spectrogramme mel (comme la bibliothèque d'origine) → probabilité d'un temps toutes les 20 ms.
 * Cette probabilité guide ensuite le suivi des temps de l'app (tempo.ts).
 */
export const BEATNET = {
  sampleRate: 22050,
  nfft: 1024,
  hop: 441, // 50 trames par seconde
  mels: 128,
  chunk: 1500,
  border: 6,
};

/** FFT complexe en place (radix 2) */
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k;
        const b = a + half;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

/** log(1 + 1000 · mel) ; mel : matrice [513 × 128] fournie avec le modèle. Trames × 128, à plat. */
export function logMel(y: Float32Array, mel: Float32Array): { data: Float32Array; frames: number } {
  const { nfft, hop, mels } = BEATNET;
  const bins = nfft / 2 + 1;
  const frames = 1 + Math.floor(y.length / hop);
  const out = new Float32Array(frames * mels);
  const win = Float64Array.from({ length: nfft }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / nfft));
  const re = new Float64Array(nfft);
  const im = new Float64Array(nfft);
  const mag = new Float64Array(bins);
  const pad = nfft / 2;
  // bord « reflect » comme torch.stft(center=True)
  const at = (i: number) => {
    const n = y.length;
    if (n < 2) return y[0] ?? 0;
    while (i < 0 || i >= n) i = i < 0 ? -i : 2 * (n - 1) - i;
    return y[i];
  };
  for (let t = 0; t < frames; t++) {
    const s0 = t * hop - pad;
    for (let i = 0; i < nfft; i++) {
      re[i] = at(s0 + i) * win[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 0; k < bins; k++) mag[k] = Math.hypot(re[k], im[k]) / Math.sqrt(nfft);
    for (let m = 0; m < mels; m++) {
      let s = 0;
      for (let k = 0; k < bins; k++) s += mag[k] * mel[k * mels + m];
      out[t * mels + m] = Math.log1p(1000 * s);
    }
  }
  return { data: out, frames };
}

/** Débuts des fenêtres de 30 s qui se chevauchent (comme split_piece de Beat This!) */
export function chunkStarts(frames: number): number[] {
  const { chunk, border } = BEATNET;
  const starts: number[] = [];
  for (let s = -border; s < frames - border; s += chunk - 2 * border) starts.push(s);
  if (frames > chunk - 2 * border) starts[starts.length - 1] = frames - (chunk - border);
  return starts;
}

/** Probabilité de temps (sigmoïde des sorties) ramenée à une valeur toutes les 10 ms, pour tempo.ts */
export function beatSalience(beatLogits: Float32Array): Float32Array {
  const x = new Float32Array(beatLogits.length * 2);
  for (let i = 0; i < beatLogits.length; i++) x[2 * i] = x[2 * i + 1] = 1 / (1 + Math.exp(-beatLogits[i]));
  return x;
}
