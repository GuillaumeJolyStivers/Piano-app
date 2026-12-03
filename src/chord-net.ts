/**
 * Accords à partir des sorties du réseau ChordNet (ChordMini, licence MIT) : pour chaque trame
 * de 93 ms, 170 scores (12 fondamentales × 14 types + « pas d'accord »). On les ramène aux types
 * d'accords de l'app, on les regroupe par temps (temps musical régulier), puis un Viterbi évite
 * les changements d'accord inutiles.
 */
import type { Chord, ChordQuality } from './analysis';

export const CHORDNET = {
  sampleRate: 22050,
  hop: 2048,
  bins: 144,
  frames: 108,
  classes: 170,
  /** Types d'accords du réseau, dans l'ordre (14 par fondamentale) */
  types: ['min', 'maj', 'dim', 'aug', 'min6', 'maj6', 'min7', 'minmaj7', 'maj7', '7', 'dim7', 'hdim7', 'sus2', 'sus4'],
};

/** Réglages du décodage (ajustés sur le banc d'essai) */
export const CN = { change: 1.5, simple: 0.15, bassW: 0.5 };

// type du réseau → type de l'app (mineur ?)
const MAP: Record<string, { q: ChordQuality; minor: boolean }> = {
  min: { q: 'min', minor: true },
  maj: { q: 'maj', minor: false },
  dim: { q: 'min', minor: true },
  aug: { q: 'maj', minor: false },
  min6: { q: 'min', minor: true },
  maj6: { q: 'maj', minor: false },
  min7: { q: 'm7', minor: true },
  minmaj7: { q: 'min', minor: true },
  maj7: { q: 'maj7', minor: false },
  '7': { q: '7', minor: false },
  dim7: { q: 'min', minor: true },
  hdim7: { q: 'm7', minor: true },
  sus2: { q: 'maj', minor: false },
  sus4: { q: 'maj', minor: false },
};
const QS: ChordQuality[] = ['maj', 'min', '7', 'm7', 'maj7'];

/**
 * logits : [trames × 170] à plat. toMusic : temps de l'enregistrement → temps musical régulier.
 * Renvoie des accords en temps musical, un changement possible à chaque temps.
 */
export function chordsFromLogits(
  logits: Float32Array,
  toMusic: (t: number) => number,
  bpm: number,
  duration: number,
  /** notes graves entendues (temps musical) : la fondamentale jouée à la basse est favorisée */
  lows: { midi: number; time: number; dur: number; amp?: number }[] = [],
): Chord[] {
  const C = CHORDNET.classes;
  const T = Math.floor(logits.length / C);
  const hop = CHORDNET.hop / CHORDNET.sampleRate;
  const step = 60 / bpm;
  const nWin = Math.max(1, Math.ceil(duration / step));
  const K = 12 * QS.length + 1; // + « pas d'accord »
  const sum = Array.from({ length: nWin }, () => new Float64Array(K));
  const cnt = new Float64Array(nWin);
  const p = new Float64Array(C);
  for (let f = 0; f < T; f++) {
    const w = Math.floor(toMusic((f + 0.5) * hop) / step);
    if (w < 0 || w >= nWin) continue;
    // probabilités (softmax) de la trame, regroupées par type de l'app
    let mx = -Infinity;
    for (let c = 0; c < C; c++) mx = Math.max(mx, logits[f * C + c]);
    let z = 0;
    for (let c = 0; c < C; c++) z += p[c] = Math.exp(logits[f * C + c] - mx);
    const acc = sum[w];
    for (let c = 0; c < C; c++) {
      const v = p[c] / z;
      if (c >= 168) acc[K - 1] += v; // N, X
      else {
        const m = MAP[CHORDNET.types[c % 14]];
        acc[Math.floor(c / 14) * QS.length + QS.indexOf(m.q)] += v;
      }
    }
    cnt[w]++;
  }
  // score de chaque accord dans chaque temps : log de la probabilité moyenne
  const scores = sum.map((acc, w) => {
    const out = new Float64Array(K);
    for (let k = 0; k < K; k++) {
      let v = cnt[w] ? acc[k] / cnt[w] : 1 / K;
      if (k < K - 1 && QS[k % QS.length] !== 'maj' && QS[k % QS.length] !== 'min') v *= 1 - CN.simple; // préférence pour l'accord simple
      out[k] = Math.log(v + 1e-4);
    }
    return out;
  });
  if (CN.bassW > 0) {
    const bass = Array.from({ length: nWin }, () => new Float64Array(12));
    for (const n of lows) {
      for (let w = Math.max(0, Math.floor(n.time / step)); w < nWin && w * step < n.time + n.dur; w++) {
        const ov = Math.min((w + 1) * step, n.time + n.dur) - Math.max(w * step, n.time);
        if (ov > 0) bass[w][n.midi % 12] += ov * (n.amp ?? 1);
      }
    }
    for (let w = 0; w < nWin; w++) {
      const tot = bass[w].reduce((a, b) => a + b, 0);
      if (tot > 0) for (let k = 0; k < K - 1; k++) scores[w][k] += CN.bassW * (bass[w][Math.floor(k / QS.length)] / tot);
    }
  }
  // Viterbi : changer d'accord coûte CN.change
  let prev = Float64Array.from(scores[0]);
  const back: Int32Array[] = [];
  for (let w = 1; w < nWin; w++) {
    let best = 0;
    for (let k = 1; k < K; k++) if (prev[k] > prev[best]) best = k;
    const cur = new Float64Array(K);
    const bp = new Int32Array(K);
    for (let k = 0; k < K; k++) {
      const move = prev[best] - CN.change;
      if (prev[k] >= move) { cur[k] = prev[k] + scores[w][k]; bp[k] = k; }
      else { cur[k] = move + scores[w][k]; bp[k] = best; }
    }
    back.push(bp);
    prev = cur;
  }
  let k = 0;
  for (let j = 1; j < K; j++) if (prev[j] > prev[k]) k = j;
  const path = new Int32Array(nWin);
  path[nWin - 1] = k;
  for (let w = nWin - 2; w >= 0; w--) path[w] = back[w][path[w + 1]];

  const chords: Chord[] = [];
  for (let w = 0; w < nWin; w++) {
    const c = path[w];
    if (c === K - 1 || !cnt[w]) continue; // pas d'accord
    const root = Math.floor(c / QS.length);
    const q = QS[c % QS.length];
    const minor = q === 'min' || q === 'm7';
    const start = w * step;
    const last = chords[chords.length - 1];
    if (last && last.root === root && last.quality === q && Math.abs(last.end - start) < 1e-6) last.end = start + step;
    else chords.push({ root, minor, quality: q, start, end: start + step });
  }
  return chords;
}
