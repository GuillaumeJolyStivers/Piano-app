/**
 * Tempo et suivi des temps (« beat tracking »).
 *
 * 1. Tempo : les candidats viennent de l'autocorrélation des débuts de notes ; on y ajoute leurs
 *    multiples (×2, ×½, ×3/2, ×2/3), puis on garde celui dont la grille de doubles croches tombe le
 *    mieux sur les notes, à densité de grille égale (sinon un tempo plus rapide gagnerait toujours).
 * 2. Temps : programmation dynamique (Ellis, 2007) qui place chaque temps sur des débuts de notes
 *    forts tout en gardant un écart régulier ; elle suit les accélérations et ralentissements.
 * 3. Remise à tempo constant : chaque note est replacée dans un temps « musical » où tous les temps
 *    ont la même durée. Le reste de l'analyse travaille sur cette grille régulière.
 */
import type { RawNote } from './arrange';

const RES = 0.01; // 10 ms
/**
 * Rigidité du suivi des temps (plus elle est grande, plus le tempo reste régulier) et tolérance de
 * l'affinage du tempo. Réglées sur des morceaux dont on connaît la partition (MIDI d'origine).
 */
const TIGHTNESS = 1000;
const REFINE_SIGMA = 0.05;
/** Bonus d'un tempo selon la force de sa périodicité réelle (autocorrélation), face aux multiples
 * dérivés (×3/2, ×2/3…) qui collent parfois aussi bien à la grille sans être le vrai tempo */
export const TEMPO = { acfW: 0.08, ternary: true, fluxBonus: 0.15, trace: null as null | Record<string, number>[] };
/** Poids des attaques du signal audio (batterie comprise) face aux débuts de notes détectées.
 * Désactivé (0) pour l'instant : les essais sur 4 morceaux ne montrent pas de gain net. */
/** fluxW : poids de la courbe « temps probables » (réseau Beat This!) face aux attaques des notes */
export const BEAT = { fluxW: 3, lowW: 2 };

/**
 * Courbe des attaques du signal audio (« flux spectral »), une valeur toutes les 10 ms.
 * Contrairement aux notes détectées par l'IA, elle contient la batterie : la grosse caisse et la
 * caisse claire marquent les temps même quand les autres instruments jouent à contretemps.
 * Les graves (grosse caisse) comptent davantage.
 */
export function onsetEnvelope(audio: Float32Array, sampleRate: number): Float32Array {
  const N = 1024;
  const hop = sampleRate * RES;
  const nFr = Math.max(0, Math.floor((audio.length - N) / hop));
  const out = new Float32Array(nFr);
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const half = N / 2;
  let prev = new Float64Array(half);
  let cur = new Float64Array(half);
  const lowBin = Math.max(2, Math.round((180 * N) / sampleRate));
  for (let f = 0; f < nFr; f++) {
    const st = Math.round(f * hop);
    for (let i = 0; i < N; i++) {
      re[i] = audio[st + i] * win[i];
      im[i] = 0;
    }
    fft(re, im);
    let all = 0;
    let low = 0;
    for (let k = 1; k < half; k++) {
      cur[k] = Math.log1p(100 * Math.hypot(re[k], im[k]));
      const d = cur[k] - prev[k];
      if (d > 0) {
        all += d;
        if (k <= lowBin) low += d;
      }
    }
    out[f] = all / half + (BEAT.lowW * low) / lowBin;
    [prev, cur] = [cur, prev];
  }
  // on retire la moyenne locale (0,5 s) : seules les attaques qui ressortent comptent
  // la trame f couvre [f·hop, f·hop + N] : une attaque y est vue autour de son centre (N/2 plus tard)
  const lag = Math.round(N / 2 / hop);
  out.copyWithin(lag, 0, nFr - lag);
  out.fill(0, 0, lag);
  const pre = new Float64Array(nFr + 1);
  for (let i = 0; i < nFr; i++) pre[i + 1] = pre[i] + out[i];
  const sm = new Float32Array(nFr);
  const W = 25;
  for (let i = 0; i < nFr; i++) {
    const a = Math.max(0, i - W);
    const b = Math.min(nFr, i + W + 1);
    sm[i] = Math.max(0, out[i] - (pre[b] - pre[a]) / (b - a));
  }
  return sm;
}

/** Transformée de Fourier rapide (en place, taille puissance de 2). */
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
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

/** Courbe normalisée (écart type 1) */
function normalize(env: ArrayLike<number>, len: number): Float64Array {
  const o = new Float64Array(len);
  let mean = 0;
  for (let i = 0; i < len; i++) mean += env[i] ?? 0;
  mean /= len || 1;
  let sd = 0;
  for (let i = 0; i < len; i++) sd += ((env[i] ?? 0) - mean) ** 2;
  sd = Math.sqrt(sd / (len || 1)) || 1;
  for (let i = 0; i < len; i++) o[i] = (env[i] ?? 0) / sd;
  return o;
}

/** Notes + attaques audio, sur la même échelle */
function combined(notes: RawNote[], flux?: Float32Array): Float64Array {
  const env = envelope(notes);
  const len = Math.max(env.length, flux?.length ?? 0);
  const a = normalize(env, len);
  if (!flux || !BEAT.fluxW) return a;
  const b = normalize(flux, len);
  for (let i = 0; i < len; i++) a[i] += BEAT.fluxW * b[i];
  return a;
}

function envelope(notes: RawNote[]): Float32Array {
  const len = Math.ceil(((notes[notes.length - 1]?.time ?? 0) + 2) / RES);
  const env = new Float32Array(len);
  for (const n of notes) {
    const i = Math.round(n.time / RES);
    // les notes graves (basse, grosse caisse) marquent davantage les temps
    if (i < len) env[i] += (n.amp ?? 1) * (n.midi < 55 ? 1.5 : 1);
  }
  const sm = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    let s = 0;
    for (let k = -3; k <= 3; k++) s += (env[i + k] ?? 0) * (1 - Math.abs(k) / 4);
    sm[i] = s;
  }
  return sm;
}

/** Ajustement des notes sur une grille (pas `step`, phase `phase`), corrigé du hasard. */
function gridFit(notes: RawNote[], step: number, phase: number, total: number, sigma = 0.022): number {
  let fit = 0;
  for (const n of notes) {
    const x = (n.time - phase) / step;
    const d = Math.abs(x - Math.round(x)) * step;
    fit += (n.amp ?? 1) * Math.exp(-((d / sigma) ** 2));
  }
  const chance = total * Math.min(1, (sigma * Math.sqrt(Math.PI)) / step);
  return (fit - chance) / total;
}

export function estimateTempo(notes: RawNote[], flux?: Float32Array): { bpm: number; offset: number } {
  if (notes.length < 8) return { bpm: 100, offset: 0 };
  const sm = combined(notes, flux);
  const len = sm.length;
  // autocorrélation sur 50-200 BPM
  const acf: [number, number][] = [];
  for (let bpm = 50; bpm <= 200; bpm += 0.5) {
    const lag = 60 / bpm / RES;
    let s = 0;
    for (const mult of [1, 2, 4]) {
      const L = Math.round(lag * mult);
      let acc = 0;
      for (let i = 0; i + L < len; i += 2) acc += sm[i] * sm[i + L];
      s += acc / mult;
    }
    acf.push([bpm, s]);
  }
  const peaks = acf
    .filter(([, s], i) => i > 0 && i < acf.length - 1 && s >= acf[i - 1][1] && s >= acf[i + 1][1])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([b]) => b);
  const cands = new Set<number>();
  for (const b of peaks) for (const r of [1, 2, 0.5, 1.5, 2 / 3]) {
    const c = Math.round(b * r * 2) / 2;
    if (c >= 60 && c <= 200) cands.add(c);
  }
  // tempo entendu par le réseau Beat This! : écart médian entre ses temps (pics de sa courbe)
  let fluxBpm = 0;
  if (flux && TEMPO.fluxBonus) {
    const peaks: number[] = [];
    for (let i = 1; i + 1 < flux.length; i++) {
      if (flux[i] < 0.4 || flux[i] < flux[i - 1] || flux[i] < flux[i + 1]) continue;
      if (peaks.length && (i - peaks[peaks.length - 1]) * RES < 0.2) {
        if (flux[i] > flux[peaks[peaks.length - 1]]) peaks[peaks.length - 1] = i;
        continue;
      }
      peaks.push(i);
    }
    if (peaks.length >= 16) {
      const ibi = peaks.slice(1).map((p, k) => (p - peaks[k]) * RES).sort((a, b) => a - b);
      const med = ibi[ibi.length >> 1];
      const b = Math.round((60 / med) * 2) / 2;
      if (b >= 50 && b <= 220) {
        fluxBpm = b;
        cands.add(Math.min(200, Math.max(60, b)));
      }
    }
  }
  const acfMax = Math.max(...acf.map(([, v]) => v)) || 1;
  const acfAt = (bpm: number) => {
    const i = Math.round((bpm - 50) * 2);
    return i >= 0 && i < acf.length ? Math.max(0, acf[i][1]) / acfMax : 0;
  };
  const total = notes.reduce((s, n) => s + (n.amp ?? 1), 0);
  const low = notes.filter((n) => n.midi < 55);
  const totalLow = low.reduce((s, n) => s + (n.amp ?? 1), 0) || 1;
  let best = { bpm: 100, offset: 0, score: -1e9, ternary: false };
  for (const bpm of cands) {
    const beat = 60 / bpm;
    let bestPhase = 0;
    let bestBeatFit = -1e9;
    for (let k = 0; k < 48; k++) {
      const ph = (k / 48) * beat;
      const f = gridFit(notes, beat, ph, total) + 0.5 * gridFit(low, beat, ph, totalLow);
      if (f > bestBeatFit) { bestBeatFit = f; bestPhase = ph; }
    }
    const fit16 = gridFit(notes, beat / 4, bestPhase, total);
    const fit8 = gridFit(notes, beat / 2, bestPhase, total);
    // temps divisé en 3 (6/8…) : grille de triolets
    // (même finesse que la grille binaire : la croche d'un 6/8 = un tiers de temps)
    const ter = TEMPO.ternary ? gridFit(notes, beat / 3, bestPhase, total) + 0.5 * gridFit(notes, beat, bestPhase, total) : -Infinity;
    const sub = Math.max(fit16 + 0.5 * fit8, ter);
    const agree = fluxBpm && Math.abs(bpm / fluxBpm - 1) < 0.03 ? TEMPO.fluxBonus : 0;
    const score = sub + 0.6 * bestBeatFit - 0.12 * Math.log2(bpm / 110) ** 2 + TEMPO.acfW * acfAt(bpm) + agree;
    TEMPO.trace?.push({ bpm, bin: fit16 + 0.5 * fit8, ter, beat: 0.6 * bestBeatFit, prior: -0.12 * Math.log2(bpm / 110) ** 2, acf: TEMPO.acfW * acfAt(bpm), agree, score });
    if (score > best.score) best = { bpm, offset: bestPhase, score, ternary: ter > fit16 + 0.5 * fit8 };
  }
  // affinage au centième de BPM : 1 % d'erreur décale déjà la grille d'un temps toutes les 100 mesures
  let fine = { bpm: best.bpm, offset: best.offset, fit: -1e9 };
  for (let bpm = best.bpm - 1.5; bpm <= best.bpm + 1.5; bpm += 0.05) {
    const beat = 60 / bpm;
    for (let k = 0; k < 48; k++) {
      const ph = (k / 48) * beat;
      // tolérance plus large : les attaques douces (voix, piano feutré) sont détectées avec du flou
      const f = gridFit(notes, beat / (best.ternary ? 3 : 2), ph, total, REFINE_SIGMA) + gridFit(notes, beat, ph, total, REFINE_SIGMA);
      if (f > fine.fit) fine = { bpm, offset: ph, fit: f };
    }
  }
  return { bpm: Math.round(fine.bpm * 100) / 100, offset: fine.offset };
}

/** Temps successifs (en secondes), par programmation dynamique. */
export function trackBeats(notes: RawNote[], bpm: number, offset: number, flux?: Float32Array): number[] {
  const o = combined(notes, flux);
  const len = o.length;
  const P = 60 / bpm / RES;
  const TIGHT = TIGHTNESS;
  const score = new Float64Array(len);
  const back = new Int32Array(len).fill(-1);
  for (let t = 0; t < len; t++) {
    let bestV = 0;
    let bestTau = -1;
    for (let tau = Math.max(0, Math.round(t - 2 * P)); tau <= t - Math.round(P / 2); tau++) {
      const v = score[tau] - TIGHT * Math.log((t - tau) / P) ** 2;
      if (bestTau < 0 || v > bestV) { bestV = v; bestTau = tau; }
    }
    score[t] = o[t] + (bestTau >= 0 ? bestV : 0);
    back[t] = bestTau;
  }
  // dernier temps : le meilleur score parmi la dernière période
  let t = len - 1;
  for (let i = Math.max(0, len - Math.round(P)); i < len; i++) if (score[i] > score[t]) t = i;
  const beats: number[] = [];
  while (t >= 0) {
    beats.push(t * RES);
    t = back[t];
  }
  beats.reverse();
  if (beats.length < 4) {
    // repli : grille régulière
    const out: number[] = [];
    for (let b = offset % (60 / bpm); b < len * RES; b += 60 / bpm) out.push(b);
    return out;
  }
  return beats;
}

export interface Warp {
  beats: number[];
  spb: number;
  toMusic(t: number): number;
  toAudio(t: number): number;
}

/** Correspondance temps audio ↔ temps musical régulier (un temps = spb secondes). */
export function makeWarp(beats: number[], bpm: number): Warp {
  const spb = 60 / bpm;
  const n = beats.length;
  const first = (beats[1] - beats[0]) || spb;
  const last = (beats[n - 1] - beats[n - 2]) || spb;
  const toMusic = (t: number) => {
    if (t <= beats[0]) return (t - beats[0]) / first * spb + 0;
    if (t >= beats[n - 1]) return ((n - 1) + (t - beats[n - 1]) / last) * spb;
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (beats[m] <= t) lo = m; else hi = m; }
    return (lo + (t - beats[lo]) / (beats[hi] - beats[lo])) * spb;
  };
  const toAudio = (m: number) => {
    const k = m / spb;
    if (k <= 0) return beats[0] + k * first;
    if (k >= n - 1) return beats[n - 1] + (k - (n - 1)) * last;
    const i = Math.floor(k);
    return beats[i] + (k - i) * (beats[i + 1] - beats[i]);
  };
  return { beats, spb, toMusic, toAudio };
}

/** Tempo de référence : l'écart moyen entre le premier et le dernier temps (plus précis qu'une médiane). */
export function averageBpm(beats: number[]): number {
  if (beats.length < 2) return 100;
  return Math.round((60 * (beats.length - 1)) / (beats[beats.length - 1] - beats[0]));
}

