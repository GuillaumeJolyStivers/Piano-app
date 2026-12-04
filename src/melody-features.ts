/**
 * Caractéristiques de chaque note transcrite pour reconnaître les notes de mélodie (classifieur appris
 * sur des morceaux dont la mélodie est connue, voir tools/bench/data-prep/make-pop909.cjs). Le même
 * code sert à l'entraînement (banc) et dans l'app.
 */
import type { RawNote } from './arrange';

export const FEATURE_NAMES = [
  'volume relatif', 'registre', 'durée', 'attaque', 'la plus aiguë qui sonne', 'notes plus aiguës qui sonnent',
  'écart sous la plus aiguë', 'notes simultanées', 'haut du groupe', 'bas du groupe', 'tierce au-dessus',
  'tierce au-dessous', 'octave au-dessus', 'octave au-dessous', 'saut depuis la précédente', 'saut vers la suivante',
  'phase cos', 'phase sin', 'écart à la ligne haute locale', 'densité locale', 'rang local', 'suite d\'un fragment',
  'durée / médiane locale', 'attaques serrées', 'rang de volume', 'pas le plus proche avant', 'pas le plus proche après',
  'volume / médiane du groupe',
] as const;

/** Une ligne de caractéristiques par note (même ordre que `notes`) ; `beat` en secondes, temps 0 sur un temps */
export function melodyFeatures(notes: RawNote[], beat: number, offset = 0): number[][] {
  const n = notes.length;
  const idx = [...notes.keys()].sort((a, b) => notes[a].time - notes[b].time || notes[a].midi - notes[b].midi);
  const S = idx.map((i) => notes[i]);
  const out: number[][] = new Array(n);
  // volume maximal local (± 6 s)
  const localMax = new Float64Array(n);
  {
    let lo = 0;
    let hi = 0;
    const dq: number[] = []; // file des indices, volumes décroissants
    for (let k = 0; k < n; k++) {
      while (hi < n && S[hi].time <= S[k].time + 6) {
        while (dq.length && (S[dq[dq.length - 1]].amp ?? 1) <= (S[hi].amp ?? 1)) dq.pop();
        dq.push(hi++);
      }
      while (lo < k && S[lo].time < S[k].time - 6) lo++;
      while (dq.length && dq[0] < lo) dq.shift();
      localMax[k] = Math.max(1e-6, S[dq[0]].amp ?? 1);
    }
  }
  // groupes d'attaques simultanées (± 30 ms)
  const group = new Int32Array(n);
  let g = 0;
  for (let k = 1; k < n; k++) {
    if (S[k].time - S[k - 1].time > 0.03) g++;
    group[k] = g;
  }
  const groups: number[][] = [];
  for (let k = 0; k < n; k++) (groups[group[k]] ??= []).push(k);
  const tops: number[] = groups.map((gr) => gr.reduce((a, b) => (S[b].midi > S[a].midi ? b : a)));
  const isTop = new Uint8Array(n);
  for (const t of tops) isTop[t] = 1;
  // notes qui sonnent au début de chacune
  let active: number[] = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const x = S[k];
    const t0 = x.time;
    while (j < n && S[j].time <= t0 + 0.05) active.push(j++);
    active = active.filter((m) => S[m].time + S[m].dur > t0 + 0.02);
    const higher = new Set<number>();
    let topMidi = x.midi;
    for (const m of active) if (m !== k && S[m].midi > x.midi) { higher.add(S[m].midi); topMidi = Math.max(topMidi, S[m].midi); }
    const gr = groups[group[k]];
    const has = (d: number) => gr.some((m) => m !== k && S[m].midi - x.midi === d);
    const gi = group[k];
    // notes du haut des groupes voisins (même voix probable)
    let prev = 0;
    for (let q = gi - 1; q >= 0 && t0 - S[tops[q]].time < 1.5 * beat; q--) { prev = Math.min(24, Math.abs(S[tops[q]].midi - x.midi)) / 12; break; }
    let next = 0;
    for (let q = gi + 1; q < groups.length && S[tops[q]].time - t0 < 1.5 * beat; q++) { next = Math.min(24, Math.abs(S[tops[q]].midi - x.midi)) / 12; break; }
    out[idx[k]] = [
      (x.amp ?? 1) / localMax[k],
      (x.midi - 60) / 12,
      Math.min(4, x.dur / beat),
      x.onset ?? 0.8,
      higher.size ? 0 : 1,
      Math.min(5, higher.size) / 5,
      Math.min(24, topMidi - x.midi) / 12,
      Math.min(6, gr.length) / 6,
      isTop[k],
      gr.every((m) => S[m].midi >= x.midi) ? 1 : 0,
      has(3) || has(4) ? 1 : 0,
      has(-3) || has(-4) ? 1 : 0,
      has(12) ? 1 : 0,
      has(-12) ? 1 : 0,
      prev,
      next,
      Math.cos((2 * Math.PI * (t0 - offset)) / beat),
      Math.sin((2 * Math.PI * (t0 - offset)) / beat),
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ];
  }
  // ligne haute locale, densité, rang (fenêtres ± 4 s, ± 2 temps, ± 1 temps)
  const topTimes = tops.map((t) => S[t]);
  for (let k = 0; k < n; k++) {
    const x = S[k];
    const near = topTimes.filter((y) => Math.abs(y.time - x.time) < 4).map((y) => y.midi).sort((a, b) => a - b);
    const med = near.length ? near[near.length >> 1] : x.midi;
    let dens = 0;
    let lower = 0;
    let win = 0;
    for (let q = k; q >= 0 && x.time - S[q].time < 2 * beat; q--) { dens++; if (x.time - S[q].time < beat) { win++; if (S[q].midi < x.midi) lower++; } }
    for (let q = k + 1; q < n && S[q].time - x.time < 2 * beat; q++) { dens++; if (S[q].time - x.time < beat) { win++; if (S[q].midi < x.midi) lower++; } }
    let frag = 0;
    for (let q = k - 1; q >= 0 && x.time - S[q].time < 4; q--) {
      if (S[q].midi === x.midi && Math.abs(S[q].time + S[q].dur - x.time) < 0.05) { frag = 1; break; }
    }
    const f = out[idx[k]];
    f[18] = Math.max(-2, Math.min(2, (x.midi - med) / 12));
    f[19] = Math.min(16, dens) / 16;
    f[20] = win > 1 ? lower / (win - 1) : 1;
    f[21] = frag;
    // arpèges rapides et accompagnement : notes courtes, attaques serrées, souvent moins fortes que la
    // note tenue de la mélodie ; la mélodie avance par petits pas depuis une note voisine
    const durs: number[] = [];
    let tight = 0;
    let stepB = 24;
    let stepA = 24;
    for (let q = k - 1; q >= 0 && x.time - S[q].time < 2 * beat; q--) {
      durs.push(S[q].dur);
      if (x.time - S[q].time < 0.3 * beat && x.time - S[q].time > 0.03) tight++;
      if (x.time - S[q].time > 0.03 && x.time - S[q].time < beat) stepB = Math.min(stepB, Math.abs(S[q].midi - x.midi));
    }
    for (let q = k + 1; q < n && S[q].time - x.time < 2 * beat; q++) {
      durs.push(S[q].dur);
      if (S[q].time - x.time < 0.3 * beat && S[q].time - x.time > 0.03) tight++;
      if (S[q].time - x.time > 0.03 && S[q].time - x.time < beat) stepA = Math.min(stepA, Math.abs(S[q].midi - x.midi));
    }
    durs.sort((a, b) => a - b);
    const medDur = durs.length ? durs[durs.length >> 1] : x.dur;
    const gr = groups[group[k]];
    const amps = gr.map((m) => S[m].amp ?? 1).sort((a, b) => a - b);
    f[22] = Math.min(4, x.dur / Math.max(0.03, medDur)) / 4;
    f[23] = Math.min(6, tight) / 6;
    f[24] = gr.filter((m) => (S[m].amp ?? 1) > (x.amp ?? 1)).length / Math.max(1, gr.length - 1);
    f[25] = Math.min(12, stepB) / 12;
    f[26] = Math.min(12, stepA) / 12;
    f[27] = Math.min(3, (x.amp ?? 1) / Math.max(1e-6, amps[amps.length >> 1])) / 3;
  }
  return out;
}

/** Petit réseau (une couche cachée) : probabilité qu'une note soit de la mélodie */
export interface MelodyModel {
  mean: number[];
  std: number[];
  W1: number[][];
  b1: number[];
  W2: number[];
  b2: number;
}

export function melodyProb(model: MelodyModel, f: number[]): number {
  let z = model.b2;
  for (let h = 0; h < model.b1.length; h++) {
    let a = model.b1[h];
    const w = model.W1[h];
    for (let i = 0; i < f.length; i++) a += w[i] * ((f[i] - model.mean[i]) / model.std[i]);
    z += model.W2[h] * Math.max(0, a);
  }
  return 1 / (1 + Math.exp(-z));
}
