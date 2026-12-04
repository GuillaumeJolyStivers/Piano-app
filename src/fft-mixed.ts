/**
 * Transformée de Fourier rapide pour une taille quelconque produit de 2, 3, 4 et 5 (par exemple 7680, la
 * taille utilisée par les modèles MDX-Net d'UVR) : Cooley-Tukey récursive à radices mixtes, tables de
 * rotation précalculées.
 */
export class MixedFFT {
  readonly n: number;
  private factors: number[] = [];
  private cos: Float64Array;
  private sin: Float64Array;
  private tRe: Float64Array;
  private tIm: Float64Array;
  private bufRe: Float64Array;
  private bufIm: Float64Array;

  constructor(n: number) {
    this.n = n;
    let m = n;
    for (const p of [4, 2, 3, 5]) while (m % p === 0) { this.factors.push(p); m /= p; }
    if (m !== 1) throw new Error(`Taille ${n} non prise en charge (facteurs 2, 3, 5 seulement)`);
    this.cos = new Float64Array(n);
    this.sin = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      this.cos[k] = Math.cos((2 * Math.PI * k) / n);
      this.sin[k] = -Math.sin((2 * Math.PI * k) / n);
    }
    this.tRe = new Float64Array(8);
    this.tIm = new Float64Array(8);
    this.bufRe = new Float64Array(n);
    this.bufIm = new Float64Array(n);
  }

  /** Transformée directe sur place (re, im de longueur n) */
  forward(re: Float64Array, im: Float64Array) {
    this.rec(re, im, 0, 1, this.bufRe, this.bufIm, 0, this.n, 0);
    re.set(this.bufRe);
    im.set(this.bufIm);
  }

  /** Transformée inverse sur place, divisée par n */
  inverse(re: Float64Array, im: Float64Array) {
    for (let i = 0; i < this.n; i++) im[i] = -im[i];
    this.forward(re, im);
    const s = 1 / this.n;
    for (let i = 0; i < this.n; i++) {
      re[i] *= s;
      im[i] = -im[i] * s;
    }
  }

  private rec(iRe: Float64Array, iIm: Float64Array, off: number, stride: number, oRe: Float64Array, oIm: Float64Array, oOff: number, n: number, fi: number) {
    if (n === 1) {
      oRe[oOff] = iRe[off];
      oIm[oOff] = iIm[off];
      return;
    }
    const p = this.factors[fi];
    const m = n / p;
    for (let q = 0; q < p; q++) this.rec(iRe, iIm, off + q * stride, stride * p, oRe, oIm, oOff + q * m, m, fi + 1);
    const N = this.n;
    const step = N / n; // rotation de base : exp(-2iπ/n) = table[step]
    const tRe = this.tRe;
    const tIm = this.tIm;
    for (let k = 0; k < m; k++) {
      // entrées tournées : t_q = X_q[k] · W_n^(q k)
      for (let q = 0; q < p; q++) {
        const idx = oOff + q * m + k;
        const e = (q * k * step) % N;
        const c = this.cos[e];
        const s = this.sin[e];
        const xr = oRe[idx];
        const xi = oIm[idx];
        tRe[q] = xr * c - xi * s;
        tIm[q] = xr * s + xi * c;
      }
      // petite DFT de taille p : sortie r = Σ_q t_q · W_p^(r q)
      for (let r = 0; r < p; r++) {
        let sr = 0;
        let si = 0;
        for (let q = 0; q < p; q++) {
          const e = ((r * q) % p) * (N / p);
          const c = this.cos[e];
          const s = this.sin[e];
          sr += tRe[q] * c - tIm[q] * s;
          si += tRe[q] * s + tIm[q] * c;
        }
        oRe[oOff + r * m + k] = sr;
        oIm[oOff + r * m + k] = si;
      }
    }
  }
}
