import { parseNoteName } from './notes';
import type { Hand, Note, Song } from './types';

/**
 * Écrit une partie de façon compacte, en temps (noires) :
 *   "C4:1 D4:1 E4:2 R:1 C3+E3+G3:4"
 * R = silence, "+" = accord.
 */
function part(hand: Hand, src: string, startBeat = 0): { hand: Hand; beat: number; dur: number; midi: number }[] {
  const out: { hand: Hand; beat: number; dur: number; midi: number }[] = [];
  let beat = startBeat;
  for (const tok of src.trim().split(/\s+/)) {
    const [names, d] = tok.split(':');
    const dur = Number(d);
    if (names !== 'R') {
      for (const n of names.split('+')) out.push({ hand, beat, dur, midi: parseNoteName(n) });
    }
    beat += dur;
  }
  return out;
}

function song(
  id: string,
  title: string,
  subtitle: string,
  level: number,
  bpm: number,
  parts: { hand: Hand; src: string }[],
): Song {
  const spb = 60 / bpm;
  const notes: Note[] = parts
    .flatMap((p) => part(p.hand, p.src))
    .map((n) => ({ midi: n.midi, time: n.beat * spb, dur: n.dur * spb * 0.95, hand: n.hand }))
    .sort((a, b) => a.time - b.time || a.midi - b.midi);
  return { id, title, subtitle, level, bpm, beatsPerBar: 4, notes, source: 'builtin' };
}

// Toutes ces mélodies sont du domaine public (chansons traditionnelles / Beethoven).
export const BUILTIN_SONGS: Song[] = [
  song('lesson-1', 'Premiers pas', 'Do Ré Mi Fa Sol, main droite', 1, 70, [
    { hand: 'R', src: 'C4:2 D4:2 E4:2 F4:2 G4:4 F4:2 E4:2 D4:2 C4:4 R:2 C4:1 E4:1 G4:2 E4:2 C4:4' },
  ]),
  song('lesson-2', 'La main gauche', 'Do Si La Sol Fa, main gauche', 1, 70, [
    { hand: 'L', src: 'C3:2 B2:2 A2:2 G2:2 F2:4 G2:2 A2:2 B2:2 C3:4 R:2 C3:1 A2:1 F2:2 A2:2 C3:4' },
  ]),
  song('clair-de-lune', 'Au clair de la lune', 'Traditionnel, main droite', 1, 90, [
    {
      hand: 'R',
      src:
        'C4:1 C4:1 C4:1 D4:1 E4:2 D4:2 C4:1 E4:1 D4:1 D4:1 C4:4 ' +
        'C4:1 C4:1 C4:1 D4:1 E4:2 D4:2 C4:1 E4:1 D4:1 D4:1 C4:4 ' +
        'D4:1 D4:1 D4:1 D4:1 A3:2 A3:2 D4:1 C4:1 B3:1 A3:1 G3:4 ' +
        'C4:1 C4:1 C4:1 D4:1 E4:2 D4:2 C4:1 E4:1 D4:1 D4:1 C4:4',
    },
  ]),
  song('frere-jacques', 'Frère Jacques', 'Traditionnel, main droite', 2, 100, [
    {
      hand: 'R',
      src:
        'C4:1 D4:1 E4:1 C4:1 C4:1 D4:1 E4:1 C4:1 ' +
        'E4:1 F4:1 G4:2 E4:1 F4:1 G4:2 ' +
        'G4:0.5 A4:0.5 G4:0.5 F4:0.5 E4:1 C4:1 G4:0.5 A4:0.5 G4:0.5 F4:0.5 E4:1 C4:1 ' +
        'C4:1 G3:1 C4:2 C4:1 G3:1 C4:2',
    },
  ]),
  song('ah-vous-dirai-je', 'Ah ! vous dirai-je, maman', 'Traditionnel, deux mains', 3, 90, [
    {
      hand: 'R',
      src:
        'C4:1 C4:1 G4:1 G4:1 A4:1 A4:1 G4:2 F4:1 F4:1 E4:1 E4:1 D4:1 D4:1 C4:2 ' +
        'G4:1 G4:1 F4:1 F4:1 E4:1 E4:1 D4:2 G4:1 G4:1 F4:1 F4:1 E4:1 E4:1 D4:2 ' +
        'C4:1 C4:1 G4:1 G4:1 A4:1 A4:1 G4:2 F4:1 F4:1 E4:1 E4:1 D4:1 D4:1 C4:2',
    },
    {
      hand: 'L',
      src:
        'C3:4 F3:2 C3:2 F3:2 C3:2 G3:2 C3:2 ' +
        'C3:2 F3:2 C3:2 G3:2 C3:2 F3:2 C3:2 G3:2 ' +
        'C3:4 F3:2 C3:2 F3:2 C3:2 G3:2 C3:2',
    },
  ]),
  song('ode-joie', 'Ode à la joie', 'Beethoven, deux mains', 4, 100, [
    {
      hand: 'R',
      src:
        'E4:1 E4:1 F4:1 G4:1 G4:1 F4:1 E4:1 D4:1 C4:1 C4:1 D4:1 E4:1 E4:1.5 D4:0.5 D4:2 ' +
        'E4:1 E4:1 F4:1 G4:1 G4:1 F4:1 E4:1 D4:1 C4:1 C4:1 D4:1 E4:1 D4:1.5 C4:0.5 C4:2',
    },
    {
      hand: 'L',
      src: 'C3:4 G2:4 C3:4 G2:4 C3:4 G2:4 C3:4 G2:2 C3:2',
    },
  ]),
];
