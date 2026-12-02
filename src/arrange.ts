import type { Hand, Note } from './types';

export type Difficulty = 'easy' | 'medium' | 'full';

export interface RawNote {
  midi: number;
  time: number;
  dur: number;
  amp?: number;
  /** Force de l'attaque détectée par l'IA (0..1) : une vraie note rejouée a une attaque forte */
  onset?: number;
}

/** Estime le tempo (BPM) et la phase à partir des débuts de notes. */
export function estimateTempo(notes: RawNote[]): { bpm: number; offset: number } {
  if (notes.length < 8) return { bpm: 100, offset: 0 };
  const res = 0.01; // 10 ms
  const len = Math.ceil((notes[notes.length - 1].time + 1) / res);
  const env = new Float32Array(len);
  for (const n of notes) {
    const i = Math.round(n.time / res);
    if (i < len) env[i] += n.amp ?? 1;
  }
  // lissage léger
  const sm = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    let s = 0;
    for (let k = -3; k <= 3; k++) s += env[i + k] ?? 0;
    sm[i] = s;
  }
  let bestBpm = 100;
  let bestScore = -1;
  for (let bpm = 60; bpm <= 180; bpm += 0.5) {
    const lag = 60 / bpm / res;
    let s = 0;
    for (const mult of [1, 2, 4]) {
      const L = Math.round(lag * mult);
      let acc = 0;
      for (let i = 0; i + L < len; i += 2) acc += sm[i] * sm[i + L];
      s += acc / mult;
    }
    // légère préférence pour les tempos "confortables"
    s *= Math.exp(-Math.pow(Math.log2(bpm / 105), 2) * 1.2);
    if (s > bestScore) { bestScore = s; bestBpm = bpm; }
  }
  // phase : décalage qui aligne le mieux les débuts de notes sur la grille
  const beat = 60 / bestBpm;
  let bestOff = 0;
  let bestAlign = -1;
  for (let k = 0; k < 40; k++) {
    const off = (k / 40) * beat;
    let a = 0;
    for (const n of notes) {
      const ph = ((n.time - off) / beat) % 1;
      const d = Math.min(ph, 1 - ph);
      a += (n.amp ?? 1) * Math.exp(-(d * d) / 0.005);
    }
    if (a > bestAlign) { bestAlign = a; bestOff = off; }
  }
  return { bpm: Math.round(bestBpm), offset: bestOff };
}

function groupByStart<T extends { time: number }>(notes: T[], tol = 0.03): T[][] {
  const groups: T[][] = [];
  for (const n of notes) {
    const g = groups[groups.length - 1];
    if (g && Math.abs(g[0].time - n.time) <= tol) g.push(n);
    else groups.push([n]);
  }
  return groups;
}

function sortNotes(n: Note[]): Note[] {
  return n.sort((a, b) => a.time - b.time || a.midi - b.midi);
}

/** Sépare des notes en deux mains (pour un MIDI à une seule piste). */
export function splitHands(notes: RawNote[]): Note[] {
  const groups = groupByStart([...notes].sort((a, b) => a.time - b.time));
  const out: Note[] = [];
  for (const g of groups) {
    const sorted = [...g].sort((a, b) => a.midi - b.midi);
    const hasHigh = sorted.some((n) => n.midi >= 60);
    const hasLow = sorted.some((n) => n.midi < 60);
    for (const n of sorted) {
      let hand: Hand = n.midi >= 60 ? 'R' : 'L';
      // un accord serré autour du Do central reste à une seule main
      if (hasHigh && hasLow && sorted[sorted.length - 1].midi - sorted[0].midi <= 9) {
        hand = sorted[0].midi >= 55 ? 'R' : 'L';
      }
      out.push({ midi: n.midi, time: n.time, dur: n.dur, hand });
    }
  }
  return limitPolyphony(out, 4);
}

/** Limite le nombre de notes simultanées par main (garde les extrêmes). */
export function limitPolyphony(notes: Note[], max: number): Note[] {
  const out: Note[] = [];
  for (const g of groupByStart(sortNotes([...notes]))) {
    for (const hand of ['R', 'L'] as Hand[]) {
      const h = g.filter((n) => n.hand === hand).sort((a, b) => a.midi - b.midi);
      if (h.length <= max) { out.push(...h); continue; }
      // main droite : on garde le haut (mélodie) ; main gauche : le bas (basse)
      out.push(...(hand === 'R' ? h.slice(-max) : h.slice(0, max)));
    }
  }
  return sortNotes(out);
}

/** Niveau 1 à 5 estimé (densité de notes, deux mains, accords). */
export function estimateLevel(notes: Note[]): number {
  if (!notes.length) return 1;
  const dur = notes[notes.length - 1].time - notes[0].time || 1;
  const nps = notes.length / dur;
  const both = notes.some((n) => n.hand === 'L') && notes.some((n) => n.hand === 'R');
  const chords = groupByStart(notes).filter((g) => g.length >= 3).length / Math.max(1, groupByStart(notes).length);
  let lvl = 1 + (nps > 1.5 ? 1 : 0) + (nps > 3 ? 1 : 0) + (both ? 1 : 0) + (chords > 0.2 ? 1 : 0);
  return Math.min(5, lvl);
}
