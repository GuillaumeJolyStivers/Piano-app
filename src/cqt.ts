/**
 * Transformée à Q constant (CQT), calculée comme librosa.cqt (filtres de Hann complexes normalisés,
 * réponse divisée par la racine de la longueur de chaque filtre), mais sans le sous-échantillonnage
 * par octave de librosa : chaque trame est une FFT de 32 768 points multipliée par les filtres
 * (creux). Le résultat est identique à 99 % pour le réseau d'accords, qui en a besoin
 * (22 050 Hz, saut de 2048, Do1, 144 cases, 24 par octave).
 */

/** FFT complexe en place (radix 2), n puissance de 2 */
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

export interface CqtOptions {
  sr: number;
  hop: number;
  fmin: number;
  bins: number;
  binsPerOctave: number;
}

interface SparseRow {
  idx: Int32Array;
  re: Float64Array;
  im: Float64Array;
  scale: number;
}

function buildBasis(o: CqtOptions): { rows: SparseRow[]; nfft: number } {
  const alpha = (2 ** (2 / o.binsPerOctave) - 1) / (2 ** (2 / o.binsPerOctave) + 1);
  const freqs = Array.from({ length: o.bins }, (_, k) => o.fmin * 2 ** (k / o.binsPerOctave));
  const lengths = freqs.map((f) => o.sr / (f * alpha));
  const nfft = 2 ** Math.ceil(Math.log2(Math.max(...lengths)));
  const rows: SparseRow[] = [];
  const re = new Float64Array(nfft);
  const im = new Float64Array(nfft);
  for (let k = 0; k < o.bins; k++) {
    const L = lengths[k];
    const a = Math.floor(-L / 2);
    const m = Math.floor(L / 2) - a; // nombre d'échantillons du filtre
    const lpad = Math.floor((nfft - m) / 2);
    re.fill(0);
    im.fill(0);
    let wsum = 0;
    for (let i = 0; i < m; i++) wsum += 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / m);
    const g = L / nfft / wsum;
    for (let i = 0; i < m; i++) {
      const w = (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / m)) * g;
      const ph = (2 * Math.PI * freqs[k] * (a + i)) / o.sr;
      re[lpad + i] = w * Math.cos(ph);
      im[lpad + i] = w * Math.sin(ph);
    }
    fft(re, im);
    // on garde les coefficients les plus forts (99 % de la somme des modules), sur la moitié utile
    const half = nfft / 2 + 1;
    const mag = new Float64Array(half);
    let tot = 0;
    for (let j = 0; j < half; j++) tot += mag[j] = Math.hypot(re[j], im[j]);
    const order = Array.from({ length: half }, (_, j) => j).sort((x, y) => mag[y] - mag[x]);
    let acc = 0;
    let cnt = 0;
    while (cnt < half && acc < 0.99 * tot) acc += mag[order[cnt++]];
    const keep = order.slice(0, cnt).sort((x, y) => x - y);
    rows.push({
      idx: Int32Array.from(keep),
      re: Float64Array.from(keep, (j) => re[j]),
      im: Float64Array.from(keep, (j) => im[j]),
      scale: 1 / Math.sqrt(L),
    });
  }
  return { rows, nfft };
}

/**
 * log(|CQT| + 1e-6), trames × cases, à plat (comme log(abs(librosa.cqt(...)) + 1e-6).T).
 * onProgress reçoit la fraction faite.
 */
export function logCqt(y: Float32Array, o: CqtOptions, onProgress?: (p: number) => void): { data: Float32Array; frames: number } {
  const { rows, nfft } = buildBasis(o);
  const frames = 1 + Math.floor(y.length / o.hop);
  const out = new Float32Array(frames * o.bins);
  const re = new Float64Array(nfft);
  const im = new Float64Array(nfft);
  const pad = nfft / 2;
  for (let t = 0; t < frames; t++) {
    re.fill(0);
    im.fill(0);
    const s0 = t * o.hop - pad;
    for (let i = Math.max(0, -s0), e = Math.min(nfft, y.length - s0); i < e; i++) re[i] = y[s0 + i];
    fft(re, im);
    for (let k = 0; k < o.bins; k++) {
      const r = rows[k];
      let sr = 0;
      let si = 0;
      for (let q = 0; q < r.idx.length; q++) {
        const j = r.idx[q];
        sr += r.re[q] * re[j] - r.im[q] * im[j];
        si += r.re[q] * im[j] + r.im[q] * re[j];
      }
      out[t * o.bins + k] = Math.log(Math.hypot(sr, si) * r.scale + 1e-6);
    }
    if (onProgress && t % 64 === 0) onProgress(t / frames);
  }
  return { data: out, frames };
}
