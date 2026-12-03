import type { Hand, Note } from './types';

export type Difficulty = 'easy' | 'medium' | 'full';

export interface RawNote {
  midi: number;
  time: number;
  dur: number;
  amp?: number;
  /** Force de l'attaque détectée par l'IA (0..1) : une vraie note rejouée a une attaque forte */
  onset?: number;
  /** Voix : de combien la hauteur chantée penche par rapport à la note arrondie (-0,5..0,5) */
  bend?: number;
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
