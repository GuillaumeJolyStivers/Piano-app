import type { Hand, Note } from './types';

export type Difficulty = 'easy' | 'medium' | 'full';

export interface RawNote {
  midi: number;
  time: number;
  dur: number;
  amp?: number;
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

/** Quantifie début et durée sur une grille de `div` subdivisions par temps. */
export function quantize(notes: RawNote[], bpm: number, offset: number, div: number): RawNote[] {
  const step = 60 / bpm / div;
  const q = (t: number) => Math.round((t - offset) / step) * step + offset;
  const out: RawNote[] = [];
  const seen = new Set<string>();
  for (const n of notes) {
    const time = Math.max(0, q(n.time));
    const dur = Math.max(step, Math.round(n.dur / step) * step);
    const key = `${n.midi}@${time.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...n, time, dur });
  }
  return out.sort((a, b) => a.time - b.time || a.midi - b.midi);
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

/** Ramène une note dans [lo, hi] par octaves. */
function fold(midi: number, lo: number, hi: number): number {
  while (midi < lo) midi += 12;
  while (midi > hi) midi -= 12;
  return midi;
}

/** Coupe les notes d'une même main pour qu'elles ne se chevauchent pas (mélodie). */
function legato(notes: Note[], maxDur: number): Note[] {
  for (let i = 0; i < notes.length; i++) {
    const next = notes.slice(i + 1).find((n) => n.time > notes[i].time + 1e-3);
    let d = Math.min(notes[i].dur, maxDur);
    if (next) d = Math.min(d, next.time - notes[i].time);
    notes[i].dur = Math.max(0.08, d * 0.95);
  }
  return notes;
}

/**
 * Transforme une liste brute de notes (transcription ou MIDI complexe) en arrangement
 * jouable : mélodie main droite + basse main gauche, selon la difficulté.
 */
export function arrange(raw: RawNote[], bpm: number, offset: number, difficulty: Difficulty): Note[] {
  const beat = 60 / bpm;
  const div = difficulty === 'easy' ? 2 : 4;
  const q = quantize(raw, bpm, offset, div);
  if (!q.length) return [];

  // --- Mélodie : la note la plus aiguë de chaque instant ("skyline")
  const groups = groupByStart(q);
  let melody: Note[] = [];
  const melodySrc = new Set<string>();
  for (const g of groups) {
    const top = g.reduce((a, b) => (b.midi > a.midi ? b : a));
    if (top.midi < 52 && g.length === 1) continue; // une basse seule n'est pas la mélodie
    melody.push({ midi: top.midi, time: top.time, dur: top.dur, hand: 'R' });
    melodySrc.add(`${top.midi}@${top.time.toFixed(3)}`);
  }
  // supprimer les notes trop rapprochées en facile (garder au plus une note par croche)
  if (difficulty === 'easy') {
    const minGap = beat / 2 - 1e-3;
    const filtered: Note[] = [];
    for (const n of melody) {
      const prev = filtered[filtered.length - 1];
      if (prev && n.time - prev.time < minGap) continue;
      filtered.push(n);
    }
    melody = filtered;
  }
  // transposer la mélodie entière dans une zone confortable (autour du Do central)
  if (melody.length) {
    const med = [...melody].map((n) => n.midi).sort((a, b) => a - b)[Math.floor(melody.length / 2)];
    const shift = Math.round((67 - med) / 12) * 12;
    for (const n of melody) n.midi = fold(n.midi + shift, 55, 88);
  }
  melody = legato(melody, beat * 4);

  if (difficulty === 'easy') return melody;

  // --- Basse : note la plus grave, une par temps (moyen : une par demi-mesure)
  const bassStep = difficulty === 'medium' ? beat * 2 : beat;
  const bass: Note[] = [];
  const end = q[q.length - 1].time;
  for (let t0 = offset; t0 <= end; t0 += bassStep) {
    // on exclut les notes de la mélodie : la basse doit venir d'en dessous
    const inWin = q.filter(
      (n) =>
        n.time >= t0 - 0.02 &&
        n.time < t0 + bassStep - 0.02 &&
        n.midi < 60 &&
        !melodySrc.has(`${n.midi}@${n.time.toFixed(3)}`),
    );
    if (!inWin.length) continue;
    const low = inWin.reduce((a, b) => (b.midi < a.midi ? b : a));
    const midi = fold(low.midi, 40, 57);
    const prev = bass[bass.length - 1];
    // en moyen, on évite de répéter la même basse inutilement
    if (difficulty === 'medium' && prev && prev.midi === midi && low.time - prev.time < beat * 4) {
      prev.dur = low.time + bassStep - prev.time;
      continue;
    }
    bass.push({ midi, time: Math.max(0, low.time), dur: bassStep, hand: 'L' });
  }
  legato(bass, beat * 4);

  if (difficulty === 'medium') return sortNotes([...melody, ...bass]);

  // --- Complet : on ajoute des notes d'accord (max 2 par main en plus)
  const extra: Note[] = [];
  for (const g of groups) {
    const mel = melody.find((m) => Math.abs(m.time - g[0].time) < 0.03);
    const inner = g
      .filter((n) => n.midi >= 48 && n.midi <= 79 && (!mel || Math.abs(n.midi - mel.midi) >= 3 && n.midi < mel.midi))
      .sort((a, b) => b.midi - a.midi)
      .slice(0, 2);
    for (const n of inner) {
      const hand: Hand = n.midi >= 60 ? 'R' : 'L';
      extra.push({ midi: n.midi, time: n.time, dur: Math.min(n.dur, beat * 2), hand });
    }
  }
  return dedupe(sortNotes([...melody, ...bass, ...extra]));
}

function sortNotes(n: Note[]): Note[] {
  return n.sort((a, b) => a.time - b.time || a.midi - b.midi);
}

function dedupe(n: Note[]): Note[] {
  const seen = new Set<string>();
  return n.filter((x) => {
    const k = `${x.midi}@${x.time.toFixed(3)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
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
