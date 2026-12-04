/**
 * Parcours d'apprentissage : 5 niveaux de 20 cartes, de la première note aux gammes, arpèges et pièces classiques.
 *
 * Les exercices utilisent les doigtés standards de l'enseignement du piano :
 * 1 = pouce, 2 = index, 3 = majeur, 4 = annulaire, 5 = auriculaire (pour les deux mains).
 * Les morceaux sont du domaine public, en versions simplifiées.
 *
 * Notation compacte, en temps (noires) :
 *   "C4:1@1"          Do4 (Do central), 1 temps, doigt 1
 *   "C4+E4+G4:2@1+3+5" accord de 2 temps, doigts 1, 3 et 5
 *   "R:1"             silence d'un temps
 * Sans « @ », le doigté vient de la position de la main si on en donne une (voir `pos`).
 */
import { parseNoteName } from './notes';
import type { Hand, Note, Song } from './types';

export interface LessonInfo {
  level: number;
  order: number;
  goal: string;
  tip: string;
}

export type Lesson = Song & { lesson: LessonInfo };

export const LEVELS = [
  { id: 1, title: 'Premiers pas', desc: 'Trouver le Do central, jouer avec les cinq doigts, puis découvrir la main gauche.' },
  { id: 2, title: 'Les deux mains', desc: 'Faire jouer les mains chacune son tour, en miroir, puis ensemble.' },
  { id: 3, title: 'Se déplacer sur le clavier', desc: 'Le passage du pouce, les premières gammes et les changements de position.' },
  { id: 4, title: 'Accords et arpèges', desc: "Plaquer des accords, les égrener, et accompagner une mélodie comme les pianistes." },
  { id: 5, title: 'Avancé', desc: 'Gammes et arpèges sur deux octaves, octaves, mineur harmonique et pièces classiques.' },
];

interface Part {
  hand: Hand;
  src: string;
  /** Position de la main : note sous le doigt 1 (main droite) ou sous le doigt 5 (main gauche) */
  pos?: string;
  start?: number;
}

/** Doigt d'une note dans une position à cinq doigts (touches blanches). */
function fingerInPosition(hand: Hand, base: number, midi: number): number | undefined {
  const whites = [0, 2, 4, 5, 7, 9, 11];
  const steps: number[] = [];
  for (let m = base; steps.length < 5; m++) if (whites.includes(((m % 12) + 12) % 12)) steps.push(m);
  const i = steps.indexOf(midi);
  if (i < 0) return undefined;
  return hand === 'R' ? i + 1 : 5 - i;
}

function parsePart(p: Part): { notes: (Note & { beat: number; beats: number })[]; beats: number } {
  const out: (Note & { beat: number; beats: number })[] = [];
  let beat = p.start ?? 0;
  const base = p.pos ? parseNoteName(p.pos) : null;
  for (const tok of p.src.trim().split(/\s+/)) {
    const [body, fingersTxt] = tok.split('@');
    const [names, d] = body.split(':');
    const dur = Number(d);
    if (!(dur > 0)) throw new Error(`Durée invalide : ${tok}`);
    if (names !== 'R') {
      const list = names.split('+');
      const fingers = fingersTxt ? fingersTxt.split('+').map(Number) : [];
      list.forEach((n, i) => {
        const midi = parseNoteName(n);
        const finger = fingers[i] ?? (base !== null ? fingerInPosition(p.hand, base, midi) : undefined);
        out.push({ midi, time: 0, dur: 0, hand: p.hand, beat, beats: dur, ...(finger ? { finger } : {}) });
      });
    }
    beat += dur;
  }
  return { notes: out, beats: beat };
}

function lesson(
  id: string,
  level: number,
  order: number,
  title: string,
  goal: string,
  tip: string,
  bpm: number,
  parts: Part[],
  beatsPerBar = 4,
  extra: Note[] = [],
): Lesson {
  const spb = 60 / bpm;
  const notes: Note[] = parts
    .flatMap((p) => parsePart(p).notes)
    .map(({ beat, beats, ...n }) => ({ ...n, time: beat * spb, dur: beats * spb * 0.95 }))
    .concat(extra)
    .sort((a, b) => a.time - b.time || a.midi - b.midi);
  return { id: `lesson-${id}`, title, subtitle: goal, level, bpm, beatsPerBar, notes, source: 'builtin', lesson: { level, order, goal, tip } };
}

/** Nombre de temps de chaque partie (pour vérifier que les deux mains finissent ensemble). */
export function partBeats(src: string): number {
  return parsePart({ hand: 'R', src }).beats;
}

// ---------------------------------------------------------------------------------------------
// Gammes et arpèges (doigtés standards)
// ---------------------------------------------------------------------------------------------

function run(names: string[], fingers: number[], dur: number, last: number): string {
  return names.map((n, i) => `${n}:${i === names.length - 1 ? last : dur}@${fingers[i]}`).join(' ');
}

const C_UP_2 = ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'A', 'B', 'C'];
function twoOctaves(from: number): string[] {
  return C_UP_2.map((n, i) => `${n}${from + Math.floor(i / 7)}`);
}

// Prélude en Do (Bach, BWV 846) : chaque demi-mesure = basse + 5 notes égrenées
function preludeBar(start: number, bpm: number, l1: string, l2: string, r: [string, string, string]): Note[] {
  const spb = 60 / bpm;
  const notes: Note[] = [];
  for (const half of [0, 2]) {
    const b = start + half;
    notes.push({ midi: parseNoteName(l1), time: b * spb, dur: 2 * spb * 0.95, hand: 'L' });
    notes.push({ midi: parseNoteName(l2), time: (b + 0.25) * spb, dur: 1.75 * spb * 0.95, hand: 'L' });
    const seq = [r[0], r[1], r[2], r[0], r[1], r[2]];
    seq.forEach((n, i) => notes.push({ midi: parseNoteName(n), time: (b + 0.5 + i * 0.25) * spb, dur: 0.25 * spb * 0.95, hand: 'R' }));
  }
  return notes;
}

// ---------------------------------------------------------------------------------------------
// Les cartes
// ---------------------------------------------------------------------------------------------

const MENUET_RH =
  'D5:1 G4:0.5 A4:0.5 B4:0.5 C5:0.5 D5:1 G4:1 G4:1 E5:1 C5:0.5 D5:0.5 E5:0.5 F#5:0.5 G5:1 G4:1 G4:1 ' +
  'C5:1 D5:0.5 C5:0.5 B4:0.5 A4:0.5 B4:1 C5:0.5 B4:0.5 A4:0.5 G4:0.5 F#4:1 G4:0.5 A4:0.5 B4:0.5 G4:0.5 A4:3 ' +
  'D5:1 G4:0.5 A4:0.5 B4:0.5 C5:0.5 D5:1 G4:1 G4:1 E5:1 C5:0.5 D5:0.5 E5:0.5 F#5:0.5 G5:1 G4:1 G4:1 ' +
  'C5:1 D5:0.5 C5:0.5 B4:0.5 A4:0.5 B4:1 C5:0.5 B4:0.5 A4:0.5 G4:0.5 A4:1 B4:0.5 A4:0.5 G4:0.5 F#4:0.5 G4:3';

const JINGLE_RH =
  'E4:1 E4:1 E4:2 E4:1 E4:1 E4:2 E4:1 G4:1 C4:1.5 D4:0.5 E4:4 ' +
  'F4:1 F4:1 F4:1.5 F4:0.5 F4:1 E4:1 E4:1 E4:0.5 E4:0.5 E4:1 D4:1 D4:1 E4:1 D4:2 G4:2 ' +
  'E4:1 E4:1 E4:2 E4:1 E4:1 E4:2 E4:1 G4:1 C4:1.5 D4:0.5 E4:4 ' +
  'F4:1 F4:1 F4:1.5 F4:0.5 F4:1 E4:1 E4:1 E4:0.5 E4:0.5 G4:1 G4:1 F4:1 D4:1 C4:4';

const ELISE_RH =
  'E5:0.5 D#5:0.5 ' +
  'E5:0.5 D#5:0.5 E5:0.5 B4:0.5 D5:0.5 C5:0.5 ' +
  'A4:1 R:0.5 C4:0.5 E4:0.5 A4:0.5 B4:1 R:0.5 E4:0.5 G#4:0.5 B4:0.5 C5:1 R:0.5 E4:0.5 E5:0.5 D#5:0.5 ' +
  'E5:0.5 D#5:0.5 E5:0.5 B4:0.5 D5:0.5 C5:0.5 ' +
  'A4:1 R:0.5 C4:0.5 E4:0.5 A4:0.5 B4:1 R:0.5 E4:0.5 C5:0.5 B4:0.5 A4:3';
const ELISE_LH =
  'R:4 A2:0.5 E3:0.5 A3:0.5 R:1.5 E2:0.5 E3:0.5 G#3:0.5 R:1.5 A2:0.5 E3:0.5 A3:0.5 R:1.5 R:3 ' +
  'A2:0.5 E3:0.5 A3:0.5 R:1.5 E2:0.5 E3:0.5 G#3:0.5 R:1.5 A2:0.5 E3:0.5 A3:0.5 R:1.5';


// Hanon n° 1 : chaque groupe part d'une touche blanche plus haut (doigts 1-2-3-4-5-4-3-2, gauche 5-4-3-2-1-2-3-4)
const WHITE = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
function whiteNote(index: number, octave: number): string {
  return `${WHITE[((index % 7) + 7) % 7]}${octave + Math.floor(index / 7)}`;
}
function hanon(octave: number, hand: Hand, groups: number): string {
  const shape = [0, 2, 3, 4, 5, 4, 3, 2];
  const fingers = hand === 'R' ? [1, 2, 3, 4, 5, 4, 3, 2] : [5, 4, 3, 2, 1, 2, 3, 4];
  const out: string[] = [];
  for (let g = 0; g < groups; g++) shape.forEach((d, i) => out.push(`${whiteNote(g + d, octave)}:0.25@${fingers[i]}`));
  return out.join(' ');
}

// triolets de croches (Sonate « Clair de lune ») : trois notes par temps
function triplets(notes: [string, string, string], beats: number): string {
  const t = (1 / 3).toFixed(12);
  return Array.from({ length: beats }, () => notes.map((n) => `${n}:${t}`).join(' ')).join(' ');
}

// mélodies réutilisées
const ODE_RH = 'E4:1 E4:1 F4:1 G4:1 G4:1 F4:1 E4:1 D4:1 C4:1 C4:1 D4:1 E4:1 E4:1.5 D4:0.5 D4:2 E4:1 E4:1 F4:1 G4:1 G4:1 F4:1 E4:1 D4:1 C4:1 C4:1 D4:1 E4:1 D4:1.5 C4:0.5 C4:2';
const CLAIR_RH = 'C4:1 C4:1 C4:1 D4:1 E4:2 D4:2 C4:1 E4:1 D4:1 D4:1 C4:4 C4:1 C4:1 C4:1 D4:1 E4:2 D4:2 C4:1 E4:1 D4:1 D4:1 C4:4';
const MARIE_RH = 'E4:1 D4:1 C4:1 D4:1 E4:1 E4:1 E4:2 D4:1 D4:1 D4:2 E4:1 G4:1 G4:2 E4:1 D4:1 C4:1 D4:1 E4:1 E4:1 E4:1 E4:1 D4:1 D4:1 E4:1 D4:1 C4:4';
const HANS_RH = 'G4:1 E4:1 E4:2 F4:1 D4:1 D4:2 C4:1 D4:1 E4:1 F4:1 G4:1 G4:1 G4:2 G4:1 E4:1 E4:2 F4:1 D4:1 D4:2 C4:1 E4:1 G4:1 G4:1 C4:4';
const BIRTHDAY_RH =
  'R:2 G4:0.75@1 G4:0.25@1 A4:1@2 G4:1@1 C5:1@4 B4:2@3 G4:0.75@1 G4:0.25@1 A4:1@2 G4:1@1 D5:1@5 C5:2@4 ' +
  'G4:0.75@1 G4:0.25@1 G5:1@5 E5:1@3 C5:1@1 B4:1@2 A4:1@1 F5:0.75@5 F5:0.25@5 E5:1@4 C5:1@2 D5:1@3 C5:3@2';
const GRACE_RH =
  'R:2 G3:1@1 C4:2@2 E4:0.5@4 C4:0.5@2 E4:2@4 D4:1@3 C4:2@2 A3:1@1 G3:2@1 G3:1@1 C4:2@2 E4:0.5@4 C4:0.5@2 E4:2@4 D4:1@3 G4:3@5 ' +
  'G4:2@5 E4:1@3 G4:2@5 E4:0.5@3 C4:0.5@1 E4:2@3 D4:1@2 C4:2@1 A3:1@2 G3:2@1 G3:1@1 C4:2@2 E4:0.5@4 C4:0.5@2 E4:2@4 D4:1@3 C4:3@2';
const NUIT_RH =
  'G4:1.5 A4:0.5 G4:1 E4:3 G4:1.5 A4:0.5 G4:1 E4:3 D5:2 D5:1 B4:3 C5:2 C5:1 G4:3 ' +
  'A4:2 A4:1 C5:1.5 B4:0.5 A4:1 G4:1.5 A4:0.5 G4:1 E4:3 A4:2 A4:1 C5:1.5 B4:0.5 A4:1 G4:1.5 A4:0.5 G4:1 E4:3 ' +
  'D5:2 D5:1 F5:1.5 D5:0.5 B4:1 C5:3 E5:3 C5:1.5 G4:0.5 E4:1 G4:1.5 F4:0.5 D4:1 C4:6';
const FRERE_RH =
  'C4:1@1 D4:1@2 E4:1@3 C4:1@1 C4:1@1 D4:1@2 E4:1@3 C4:1@1 E4:1@3 F4:1@4 G4:2@5 E4:1@3 F4:1@4 G4:2@5 ' +
  'G4:0.5@4 A4:0.5@5 G4:0.5@4 F4:0.5@3 E4:1@2 C4:1@1 G4:0.5@4 A4:0.5@5 G4:0.5@4 F4:0.5@3 E4:1@2 C4:1@1 ' +
  'C4:1@4 G3:1@1 C4:2@4 C4:1@4 G3:1@1 C4:2@4';
const FRERE_LH =
  'C3:1@5 D3:1@4 E3:1@3 C3:1@5 C3:1@5 D3:1@4 E3:1@3 C3:1@5 E3:1@3 F3:1@2 G3:2@1 E3:1@3 F3:1@2 G3:2@1 ' +
  'G3:0.5@1 A3:0.5@1 G3:0.5@1 F3:0.5@2 E3:1@3 C3:1@5 G3:0.5@1 A3:0.5@1 G3:0.5@1 F3:0.5@2 E3:1@3 C3:1@5 ' +
  'C3:1@1 G2:1@4 C3:2@1 C3:1@1 G2:1@4 C3:2@1';
// accords de la main gauche (positions serrées)
const LC = 'C3+E3+G3';
const LG = 'B2+D3+G3';
const LG7 = 'B2+F3+G3';
const LF = 'C3+F3+A3';
const chordsL = (seq: [string, number][], fingers: Record<string, string>) => seq.map(([c, d]) => `${c}:${d}@${fingers[c]}`).join(' ');
const FL: Record<string, string> = { [LC]: '5+3+1', [LG]: '5+3+1', [LG7]: '5+2+1', [LF]: '5+2+1' };

export const LESSONS: Lesson[] = [
  // ------------------------------------------------------------------ Niveau 1
  lesson('1-1', 1, 1, 'Le Do central', 'Repérer le Do central et le jouer avec le pouce.',
    "Le Do central est le Do au milieu du piano, juste à gauche des deux touches noires du milieu. Pose le pouce droit (doigt 1) dessus.",
    60, [{ hand: 'R', src: 'C4:2@1 R:2 C4:2@1 R:2 C4:1@1 C4:1@1 C4:2@1 C4:4@1' }]),
  lesson('1-2', 1, 2, 'Do, Ré, Mi', 'Jouer trois notes voisines avec les doigts 1, 2 et 3.',
    'Garde la main arrondie, comme si tu tenais une balle. Un doigt par touche : pouce sur Do, index sur Ré, majeur sur Mi.',
    70, [{ hand: 'R', src: 'C4:1@1 D4:1@2 E4:2@3 E4:1@3 D4:1@2 C4:2@1 C4:1@1 D4:1@2 E4:1@3 D4:1@2 C4:4@1' }]),
  lesson('1-3', 1, 3, 'Les cinq doigts', 'Monter et descendre de Do à Sol, un doigt par note.',
    "C'est la « position de Do » : chaque doigt reste au-dessus de sa touche, de Do (pouce) à Sol (auriculaire).",
    70, [{ hand: 'R', src: 'C4:1@1 D4:1@2 E4:1@3 F4:1@4 G4:4@5 G4:1@5 F4:1@4 E4:1@3 D4:1@2 C4:4@1' }]),
  lesson('1-4', 1, 4, 'Petits sauts : Do, Mi, Sol', 'Sauter une touche sans bouger la main.',
    "La main ne bouge pas : seuls les doigts 1, 3 et 5 se lèvent et s'abaissent.",
    70, [{ hand: 'R', src: 'C4:1@1 E4:1@3 G4:2@5 G4:1@5 E4:1@3 C4:2@1 C4:1@1 D4:1@2 E4:1@3 F4:1@4 G4:1@5 E4:1@3 C4:2@1' }]),
  lesson('1-5', 1, 5, 'Rondes, blanches et noires', 'Tenir chaque note le bon nombre de temps.',
    'Une note longue sur l\'écran se tient longtemps : garde la touche enfoncée tant que la note passe sur la ligne.',
    70, [{ hand: 'R', src: 'C4:4@1 D4:2@2 E4:2@3 F4:1@4 G4:1@5 F4:1@4 E4:1@3 D4:2@2 C4:2@1 E4:1@3 E4:1@3 D4:1@2 D4:1@2 C4:4@1' }]),
  lesson('1-6', 1, 6, 'La main gauche', 'Placer la main gauche en position de Do, une octave plus bas.',
    "À gauche, c'est l'inverse : l'auriculaire (5) est sur Do, le pouce (1) sur Sol.",
    70, [{ hand: 'L', src: 'C3:1@5 D3:1@4 E3:1@3 F3:1@2 G3:4@1 G3:1@1 F3:1@2 E3:1@3 D3:1@4 C3:4@5' }]),
  lesson('1-7', 1, 7, 'Main gauche : Do, Mi, Sol', 'Sauter des touches avec la main gauche.',
    'Doigts 5, 3 et 1. Ta main gauche est souvent plus timide : prends ton temps, le mode attente est là pour ça.',
    70, [{ hand: 'L', src: 'C3:1@5 E3:1@3 G3:2@1 G3:1@1 E3:1@3 C3:2@5 C3:1@5 D3:1@4 E3:1@3 F3:1@2 G3:1@1 E3:1@3 C3:2@5' }]),
  lesson('1-8', 1, 8, 'Au clair de la lune', 'Un premier vrai morceau, en position de Do.',
    'Tout se joue avec les doigts 1, 2 et 3 de la main droite.',
    80, [{ hand: 'R', pos: 'C4', src: 'C4:1 C4:1 C4:1 D4:1 E4:2 D4:2 C4:1 E4:1 D4:1 D4:1 C4:4 C4:1 C4:1 C4:1 D4:1 E4:2 D4:2 C4:1 E4:1 D4:1 D4:1 C4:4' }]),

  lesson('1-9', 1, 9, 'Mi, Fa, Sol', 'Réveiller les doigts 3, 4 et 5.',
    "Les doigts 4 et 5 sont les plus faibles : appuie bien jusqu'au fond de la touche, sans écraser.",
    70, [{ hand: 'R', pos: 'C4', src: 'E4:1 F4:1 G4:2 G4:1 F4:1 E4:2 E4:1 G4:1 F4:1 E4:1 F4:2 G4:2 E4:1 F4:1 G4:1 F4:1 E4:4' }]),
  lesson('1-10', 1, 10, 'Les touches noires', 'Repérer les groupes de deux et de trois touches noires.',
    "Les touches noires vont par 2 et par 3. Le Do est toujours juste à gauche d'un groupe de deux.",
    70, [{ hand: 'R', src: 'C#4:1@2 D#4:1@3 C#4:1@2 D#4:1@3 F#4:1@2 G#4:1@3 A#4:1@4 G#4:1@3 F#4:2@2 R:2 C#4:1@2 D#4:1@3 F#4:1@2 G#4:1@3 A#4:2@4 F#4:2@2' }]),
  lesson('1-11', 1, 11, 'Les croches', 'Deux notes par temps : plus vite, sans se presser.',
    'Compte « 1 et 2 et » : une croche sur le chiffre, une sur le « et ».',
    70, [{ hand: 'R', pos: 'C4', src: 'C4:1 C4:1 C4:0.5 C4:0.5 C4:1 D4:1 D4:1 D4:0.5 D4:0.5 D4:1 E4:0.5 E4:0.5 F4:0.5 F4:0.5 G4:1 G4:1 G4:0.5 F4:0.5 E4:0.5 D4:0.5 C4:2' }]),
  lesson('1-12', 1, 12, 'Les silences', 'Lever la main pendant les silences, puis repartir à temps.',
    'Un silence se compte comme une note : la main se lève, mais tu continues de compter.',
    70, [{ hand: 'R', pos: 'C4', src: 'C4:1 R:1 E4:1 R:1 G4:1 R:1 E4:2 D4:1 R:1 F4:1 R:1 E4:1 D4:1 C4:2' }]),
  lesson('1-13', 1, 13, 'Doigts indépendants', 'Alterner les doigts 1-3, 2-4 et 3-5.',
    'Les doigts qui ne jouent pas restent posés sur leurs touches, sans appuyer.',
    70, [{ hand: 'R', pos: 'C4', src: 'C4:1 E4:1 C4:1 E4:1 D4:1 F4:1 D4:1 F4:1 E4:1 G4:1 E4:1 G4:1 F4:1 D4:1 E4:1 C4:1 C4:4' }]),
  lesson('1-14', 1, 14, 'Ode à la joie (main droite)', 'La célèbre mélodie de Beethoven, à une main.',
    'Toute la mélodie tient dans la position de Do : la main ne bouge pas.',
    80, [{ hand: 'R', pos: 'C4', src: ODE_RH }]),
  lesson('1-15', 1, 15, 'Petits pains chauds', 'Une comptine anglaise sur trois notes.',
    'Mi-Ré-Do, deux fois, puis des croches répétées : garde les doigts près des touches.',
    80, [{ hand: 'R', pos: 'C4', src: 'E4:1 D4:1 C4:2 E4:1 D4:1 C4:2 C4:0.5 C4:0.5 C4:0.5 C4:0.5 D4:0.5 D4:0.5 D4:0.5 D4:0.5 E4:1 D4:1 C4:2' }]),
  lesson('1-16', 1, 16, 'Marie avait un petit agneau', 'Une comptine sur Do, Ré, Mi et Sol.',
    'Pour le Sol, le doigt 5 se tend sans que la main bouge.',
    90, [{ hand: 'R', pos: 'C4', src: MARIE_RH }]),
  lesson('1-17', 1, 17, 'Main gauche : la marche des doigts', 'Les doigts de la main gauche, un pas en avant, un demi-pas en arrière.',
    'Do-Mi-Ré-Fa-Mi-Sol : doigts 5-3-4-2-3-1. Regarde ta main gauche avant de commencer.',
    70, [{ hand: 'L', pos: 'C3', src: 'C3:1 E3:1 D3:1 F3:1 E3:1 G3:3 G3:1 E3:1 F3:1 D3:1 E3:1 C3:3' }]),
  lesson('1-18', 1, 18, 'Main gauche : Au clair de la lune', 'La comptine, cette fois à la main gauche.',
    "À gauche, Do est sous l'auriculaire (5), Ré sous l'annulaire (4), Mi sous le majeur (3).",
    80, [{ hand: 'L', pos: 'C3', src: CLAIR_RH.replace(/4:/g, '3:') }]),
  lesson('1-19', 1, 19, 'La position de Sol', 'Déplacer la main droite : le pouce sur Sol.',
    'Même forme de main qu\'en position de Do, décalée : pouce sur Sol, auriculaire sur Ré.',
    70, [{ hand: 'R', pos: 'G4', src: 'G4:1 A4:1 B4:1 C5:1 D5:2 C5:1 B4:1 A4:1 B4:1 G4:2 D5:1 B4:1 G4:1 B4:1 A4:1 B4:1 G4:2' }]),
  lesson('1-20', 1, 20, 'Hänschen klein', 'Un air populaire allemand, en position de Do.',
    'Écoute-le d\'abord en mode écoute : la mélodie descend souvent par petits pas.',
    90, [{ hand: 'R', pos: 'C4', src: HANS_RH }]),

  // ------------------------------------------------------------------ Niveau 2
  lesson('2-1', 2, 1, 'Chacun son tour', 'Passer de la main gauche à la main droite.',
    "Prépare la main qui va jouer pendant que l'autre joue encore : regarde la couleur des notes (orange = gauche, bleu = droite).",
    70, [
      { hand: 'L', src: 'C3:1@5 D3:1@4 E3:2@3 R:4 C3:1@5 E3:1@3 G3:2@1 R:4' },
      { hand: 'R', src: 'R:4 C4:1@1 D4:1@2 E4:2@3 R:4 C4:1@1 E4:1@3 G4:2@5' },
    ]),
  lesson('2-2', 2, 2, 'Le miroir', 'Les deux mains ensemble, en s\'éloignant puis en se rapprochant.',
    'Les deux pouces partent du milieu : la main droite monte, la gauche descend. Les deux mains utilisent le même doigt en même temps.',
    65, [
      { hand: 'R', src: 'C4:1@1 D4:1@2 E4:1@3 F4:1@4 G4:4@5 F4:1@4 E4:1@3 D4:2@2 C4:4@1' },
      { hand: 'L', src: 'C3:1@1 B2:1@2 A2:1@3 G2:1@4 F2:4@5 G2:1@4 A2:1@3 B2:2@2 C3:4@1' },
    ]),
  lesson('2-3', 2, 3, 'En parallèle', 'Les deux mains dans la même direction.',
    "Plus difficile que le miroir : les doigts ne sont plus les mêmes des deux côtés. Joue lentement d'abord (vitesse 50 %).",
    65, [
      { hand: 'R', src: 'C4:1@1 D4:1@2 E4:1@3 F4:1@4 G4:4@5 F4:1@4 E4:1@3 D4:2@2 C4:4@1' },
      { hand: 'L', src: 'C3:1@5 D3:1@4 E3:1@3 F3:1@2 G3:4@1 F3:1@2 E3:1@3 D3:2@4 C3:4@5' },
    ]),
  lesson('2-4', 2, 4, "Une main tient, l'autre joue", 'Garder une note enfoncée pendant que l\'autre main bouge.',
    "La main gauche reste appuyée pendant que la droite joue : c'est le début de l'indépendance des mains.",
    70, [
      { hand: 'L', src: 'C3:4@5 E3:4@3 G3:4@1 C3:4@5' },
      { hand: 'R', src: 'C4:1@1 D4:1@2 E4:1@3 F4:1@4 G4:1@5 F4:1@4 E4:1@3 D4:1@2 E4:1@3 F4:1@4 G4:2@5 E4:1@3 D4:1@2 C4:2@1' },
    ]),
  lesson('2-5', 2, 5, 'Ode à la joie (deux mains)', 'Une mélodie à droite, des notes longues à gauche.',
    'Beethoven, en position de Do. La main gauche ne joue que Do et Sol : regarde surtout la main droite.',
    80, [
      { hand: 'R', pos: 'C4', src: 'E4:1 E4:1 F4:1 G4:1 G4:1 F4:1 E4:1 D4:1 C4:1 C4:1 D4:1 E4:1 E4:1.5 D4:0.5 D4:2 E4:1 E4:1 F4:1 G4:1 G4:1 F4:1 E4:1 D4:1 C4:1 C4:1 D4:1 E4:1 D4:1.5 C4:0.5 C4:2' },
      { hand: 'L', pos: 'C3', src: 'C3:4 G3:4 C3:4 G3:4 C3:4 G3:4 C3:4 G3:2 C3:2' },
    ]),
  lesson('2-6', 2, 6, 'Frère Jacques (deux mains)', 'Un changement de position à la main droite.',
    'À « Ding, dang, dong », la main droite descend sur Sol : fais glisser la main, le pouce va sur Sol.',
    90, [
      { hand: 'R', src: 'C4:1@1 D4:1@2 E4:1@3 C4:1@1 C4:1@1 D4:1@2 E4:1@3 C4:1@1 E4:1@3 F4:1@4 G4:2@5 E4:1@3 F4:1@4 G4:2@5 ' +
        'G4:0.5@4 A4:0.5@5 G4:0.5@4 F4:0.5@3 E4:1@2 C4:1@1 G4:0.5@4 A4:0.5@5 G4:0.5@4 F4:0.5@3 E4:1@2 C4:1@1 ' +
        'C4:1@4 G3:1@1 C4:2@4 C4:1@4 G3:1@1 C4:2@4' },
      { hand: 'L', pos: 'C3', src: 'C3:2 G3:2 C3:2 G3:2 C3:2 G3:2 C3:2 G3:2 C3:2 G3:2 C3:2 G3:2 C3:2 G3:2 C3:4' },
    ]),
  lesson('2-7', 2, 7, 'Ah ! vous dirai-je, maman', 'La mélodie à droite, une basse qui change à gauche.',
    'Mozart a écrit des variations sur cet air. Ici, la main gauche suit les accords : Do, Fa, Sol.',
    90, [
      { hand: 'R', src: 'C4:1 C4:1 G4:1 G4:1 A4:1 A4:1 G4:2 F4:1 F4:1 E4:1 E4:1 D4:1 D4:1 C4:2 G4:1 G4:1 F4:1 F4:1 E4:1 E4:1 D4:2 G4:1 G4:1 F4:1 F4:1 E4:1 E4:1 D4:2 C4:1 C4:1 G4:1 G4:1 A4:1 A4:1 G4:2 F4:1 F4:1 E4:1 E4:1 D4:1 D4:1 C4:2' },
      { hand: 'L', src: 'C3:4@5 F3:2@2 C3:2@5 F3:2@2 C3:2@5 G3:2@1 C3:2@5 C3:2@5 F3:2@2 C3:2@5 G3:2@1 C3:2@5 F3:2@2 C3:2@5 G3:2@1 C3:4@5 F3:2@2 C3:2@5 F3:2@2 C3:2@5 G3:2@1 C3:2@5' },
    ]),

  lesson('2-8', 2, 8, 'Marie avait un petit agneau (deux mains)', 'La comptine avec des notes longues à gauche.',
    'La main gauche ne joue que Do et Sol, une note par mesure : laisse-la sonner pendant que la droite chante.',
    90, [
      { hand: 'R', pos: 'C4', src: MARIE_RH },
      { hand: 'L', pos: 'C3', src: 'C3:4 C3:4 G3:4 C3:4 C3:4 C3:4 G3:4 C3:4' },
    ]),
  lesson('2-9', 2, 9, 'Au clair de la lune (deux mains)', 'La première comptine, accompagnée.',
    'La main gauche change de note au milieu de certaines mesures : compte « 1-2-3-4 » à voix haute.',
    80, [
      { hand: 'R', pos: 'C4', src: CLAIR_RH },
      { hand: 'L', pos: 'C3', src: 'C3:4 C3:2 G3:2 C3:2 G3:2 C3:4 C3:4 C3:2 G3:2 C3:2 G3:2 C3:4' },
    ]),
  lesson('2-10', 2, 10, "Le jeu de l'écho", 'La main gauche répète ce que vient de jouer la droite.',
    'Écoute bien la droite : la gauche doit jouer exactement le même dessin, une octave plus bas.',
    70, [
      { hand: 'R', src: 'C4:1@1 D4:1@2 E4:2@3 R:4 E4:1@3 F4:1@4 G4:2@5 R:4 G4:1@5 F4:1@4 E4:1@3 D4:1@2 R:4 C4:4@1 R:4' },
      { hand: 'L', src: 'R:4 C3:1@5 D3:1@4 E3:2@3 R:4 E3:1@3 F3:1@2 G3:2@1 R:4 G3:1@1 F3:1@2 E3:1@3 D3:1@4 R:4 C3:4@5' },
    ]),
  lesson('2-11', 2, 11, 'Petits pains chauds (mains alternées)', 'Une phrase à droite, la réponse à gauche.',
    'Les deux mains sont en position de Do, à une octave d\'écart. Prépare la main qui va répondre.',
    80, [
      { hand: 'R', src: 'E4:1@3 D4:1@2 C4:2@1 R:4 C4:0.5@1 C4:0.5@1 C4:0.5@1 C4:0.5@1 D4:0.5@2 D4:0.5@2 D4:0.5@2 D4:0.5@2 R:4' },
      { hand: 'L', src: 'R:4 E3:1@3 D3:1@4 C3:2@5 R:4 E3:1@3 D3:1@4 C3:2@5' },
    ]),
  lesson('2-12', 2, 12, 'Hänschen klein (deux mains)', 'La mélodie et une basse Do – Sol.',
    'La main gauche joue une note par mesure : Do, ou Sol quand la mélodie descend sur Ré.',
    90, [
      { hand: 'R', pos: 'C4', src: HANS_RH },
      { hand: 'L', pos: 'C3', src: 'C3:4 G3:4 C3:4 C3:4 C3:4 G3:4 C3:4 C3:4' },
    ]),
  lesson('2-13', 2, 13, 'Joyeux anniversaire', 'La chanson de tous les anniversaires, à trois temps.',
    'Elle commence par une levée : deux notes avant le premier temps. La main gauche joue une basse par mesure.',
    100, [
      { hand: 'R', src: BIRTHDAY_RH },
      { hand: 'L', src: 'R:3 C3:3@1 G2:3@5 G2:3@5 C3:3@1 C3:3@1 F2:3@5 G2:3@4 C3:3@1' },
    ], 3),
  lesson('2-14', 2, 14, 'Oh When the Saints', 'Un air de jazz de La Nouvelle-Orléans.',
    'Chaque phrase commence après un silence : Do-Mi-Fa, puis Sol tenu longtemps.',
    110, [
      { hand: 'R', pos: 'C4', src: 'R:1 C4:1 E4:1 F4:1 G4:4 R:1 C4:1 E4:1 F4:1 G4:4 R:1 C4:1 E4:1 F4:1 G4:2 E4:2 C4:2 E4:2 D4:4 R:1 E4:1 E4:1 D4:1 C4:3 C4:1 E4:2 G4:2 G4:1 F4:3 R:1 C4:1 E4:1 F4:1 G4:2 E4:2 C4:2 D4:2 C4:4' },
      { hand: 'L', pos: 'C3', src: 'C3:4 C3:4 C3:4 C3:4 C3:4 C3:4 C3:4 G3:4 C3:4 C3:4 C3:4 F3:4 C3:4 C3:4 C3:2 G3:2 C3:4' },
    ]),
  lesson('2-15', 2, 15, 'London Bridge', 'Une ronde anglaise, avec un rythme pointé.',
    'Le premier Sol est long, le La qui suit est court : « taaa-ta ». Le La se joue avec le doigt 5 tendu.',
    100, [
      { hand: 'R', pos: 'C4', src: 'G4:1.5 A4:0.5 G4:1 F4:1 E4:1 F4:1 G4:2 D4:1 E4:1 F4:2 E4:1 F4:1 G4:2 G4:1.5 A4:0.5 G4:1 F4:1 E4:1 F4:1 G4:2 D4:2 G4:2 E4:1 C4:3' },
      { hand: 'L', pos: 'C3', src: 'C3:4 C3:4 G3:4 C3:4 C3:4 C3:4 G3:4 C3:4' },
    ]),
  lesson('2-16', 2, 16, 'Yankee Doodle', 'Un air américain très connu, qui descend sous le Do.',
    'La main droite descend jusqu\'au Sol grave : laisse le pouce glisser vers la gauche.',
    110, [
      { hand: 'R', pos: 'B3', src: 'C4:1 C4:1 D4:1 E4:1 C4:1 E4:1 D4:1 G3:1 C4:1 C4:1 D4:1 E4:1 C4:2 B3:2 C4:1 C4:1 D4:1 E4:1 F4:1 E4:1 D4:1 C4:1 B3:1 G3:1 A3:1 B3:1 C4:2 C4:2' },
      { hand: 'L', src: 'C3:4@1 C3:2@1 G2:2@5 C3:4@1 C3:2@1 G2:2@5 C3:4@1 F2:4@5 G2:4@4 C3:4@1' },
    ]),
  lesson('2-17', 2, 17, 'Old MacDonald', 'La ferme de Old MacDonald, avec une basse qui bouge.',
    'La main gauche change deux fois par ligne : Fa puis Do, Do puis Sol.',
    110, [
      { hand: 'R', src: 'C4:1@3 C4:1@3 C4:1@3 G3:1@1 A3:1@2 A3:1@2 G3:2@1 E4:1@5 E4:1@5 D4:1@4 D4:1@4 C4:3@3 G3:1@1 C4:1@3 C4:1@3 C4:1@3 G3:1@1 A3:1@2 A3:1@2 G3:2@1 E4:1@5 E4:1@5 D4:1@4 D4:1@4 C4:4@3' },
      { hand: 'L', src: 'C3:4@1 F2:2@4 C3:2@1 C3:2@1 G2:2@3 C3:4@1 C3:4@1 F2:2@4 C3:2@1 C3:2@1 G2:2@3 C3:4@1' },
    ]),
  lesson('2-18', 2, 18, 'Rame, rame, rame ta barque', 'Une comptine à 6/8 : on compte en deux grands temps.',
    'Chaque temps se divise en trois : « 1-2-3, 4-5-6 ». Les notes répétées se jouent légèrement.',
    180, [
      { hand: 'R', pos: 'C4', src: 'C4:3 C4:3 C4:2 D4:1 E4:3 E4:2 D4:1 E4:2 F4:1 G4:6 C5:1@5 C5:1@5 C5:1@5 G4:1 G4:1 G4:1 E4:1 E4:1 E4:1 C4:1 C4:1 C4:1 G4:2 F4:1 E4:2 D4:1 C4:6' },
      { hand: 'L', src: 'C3:6@5 C3:6@5 C3:6@5 C3:6@5 C3:6@5 C3:6@5 G3:6@1 C3:6@5' },
    ], 6),
  lesson('2-19', 2, 19, 'La main gauche bat la mesure', 'Une pulsation régulière à gauche sous la mélodie.',
    'La main gauche joue à chaque temps, comme un métronome : Do, Sol, Do, Sol. Ne t\'arrête pas pour la droite.',
    80, [
      { hand: 'R', pos: 'C4', src: CLAIR_RH },
      { hand: 'L', src: 'C3:1@5 G3:1@1 '.repeat(16) },
    ]),
  lesson('2-20', 2, 20, 'Amazing Grace', 'Un chant ancien, à trois temps, avec une basse.',
    'La mélodie monte et descend beaucoup : suis les doigtés, ils évitent de lever la main.',
    90, [
      { hand: 'R', src: GRACE_RH },
      { hand: 'L', src: 'R:3 C3:3@5 C3:3@5 F3:3@2 C3:3@5 C3:3@5 C3:3@5 G3:3@1 G3:3@1 C3:3@5 C3:3@5 F3:3@2 C3:3@5 C3:3@5 G3:3@1 C3:3@5' },
    ], 3),

  // ------------------------------------------------------------------ Niveau 3
  lesson('3-1', 3, 1, 'Le passage du pouce', 'Faire passer le pouce sous la main pour continuer à monter.',
    'Après Mi (doigt 3), le pouce glisse sous la main pour jouer Fa. Le poignet reste souple et ne se tord pas.',
    66, [{ hand: 'R', src: 'C4:1@1 D4:1@2 E4:1@3 F4:1@1 G4:4@2 C4:1@1 D4:1@2 E4:1@3 F4:1@1 G4:1@2 A4:1@3 B4:1@4 C5:1@5 C5:4@5' }]),
  lesson('3-2', 3, 2, 'Le passage du 3e doigt', 'En descendant, le majeur passe par-dessus le pouce.',
    "C'est le mouvement inverse : après Fa (pouce), le doigt 3 enjambe le pouce pour jouer Mi.",
    66, [{ hand: 'R', src: 'G4:1@2 F4:1@1 E4:1@3 D4:1@2 C4:4@1 C5:1@5 B4:1@4 A4:1@3 G4:1@2 F4:1@1 E4:1@3 D4:1@2 C4:1@1 C4:4@1' }]),
  lesson('3-3', 3, 3, 'Gamme de Do (main droite)', 'La gamme complète, en montant puis en descendant.',
    'Doigté : 1-2-3, pouce, 1-2-3-4-5. En descendant : 5-4-3-2-1, le 3 passe, 3-2-1.',
    72, [{ hand: 'R', src: run(['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'], [1, 2, 3, 1, 2, 3, 4, 5], 1, 1) + ' ' + run(['B4', 'A4', 'G4', 'F4', 'E4', 'D4', 'C4'], [4, 3, 2, 1, 3, 2, 1], 1, 2) }]),
  lesson('3-4', 3, 4, 'Gamme de Do (main gauche)', 'La gamme à la main gauche.',
    'À gauche : 5-4-3-2-1, puis le 3 passe par-dessus le pouce, 3-2-1. En descendant, c\'est le pouce qui passe dessous.',
    72, [{ hand: 'L', src: run(['C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3', 'C4'], [5, 4, 3, 2, 1, 3, 2, 1], 1, 1) + ' ' + run(['B3', 'A3', 'G3', 'F3', 'E3', 'D3', 'C3'], [2, 3, 1, 2, 3, 4, 5], 1, 2) }]),
  lesson('3-5', 3, 5, 'Changer de position', 'Passer de la position de Do à celle de Sol.',
    'Pendant le silence, déplace toute la main : le pouce va sur Sol. Les doigts gardent la même forme.',
    72, [{ hand: 'R', src: 'C4:1@1 D4:1@2 E4:1@3 F4:1@4 G4:2@5 R:2 G4:1@1 A4:1@2 B4:1@3 C5:1@4 D5:2@5 R:2 D5:1@5 C5:1@4 B4:1@3 A4:1@2 G4:4@1' }]),
  lesson('3-6', 3, 6, 'Gamme de Sol (main droite)', 'Une gamme avec une touche noire : Fa dièse.',
    'Même doigté que la gamme de Do. Le Fa# est la touche noire juste à droite de Fa, jouée avec le doigt 4.',
    72, [{ hand: 'R', src: run(['G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F#5', 'G5'], [1, 2, 3, 1, 2, 3, 4, 5], 1, 1) + ' ' + run(['F#5', 'E5', 'D5', 'C5', 'B4', 'A4', 'G4'], [4, 3, 2, 1, 3, 2, 1], 1, 2) }]),
  lesson('3-7', 3, 7, 'Jingle Bells', 'Un rythme entraînant, à deux mains.',
    'La main droite reste en position de Do du début à la fin. Attention aux notes pointées (longue-courte).',
    100, [
      { hand: 'R', pos: 'C4', src: JINGLE_RH },
      { hand: 'L', pos: 'C3', src: 'C3:4 C3:4 C3:4 C3:4 F3:4 C3:4 D3:4 G3:4 C3:4 C3:4 C3:4 C3:4 F3:4 C3:4 G3:4 C3:4' },
    ]),
  lesson('3-8', 3, 8, 'Menuet en Sol (main droite)', 'Une danse à trois temps, du Petit livre d\'Anna Magdalena Bach.',
    'Œuvre de Christian Petzold, longtemps attribuée à Bach. Compte « 1-2-3 » : une mesure = trois temps.',
    100, [{ hand: 'R', src: MENUET_RH }], 3),

  lesson('3-9', 3, 9, 'Gamme de Fa (main droite)', 'Une gamme avec Si bémol, et un doigté différent.',
    'Doigté 1-2-3-4, 1-2-3-4 : le pouce passe après le Si bémol (doigt 4), pas après le La.',
    72, [{ hand: 'R', src: run(['F4', 'G4', 'A4', 'Bb4', 'C5', 'D5', 'E5', 'F5'], [1, 2, 3, 4, 1, 2, 3, 4], 1, 1) + ' ' + run(['E5', 'D5', 'C5', 'Bb4', 'A4', 'G4', 'F4'], [3, 2, 1, 4, 3, 2, 1], 1, 2) }]),
  lesson('3-10', 3, 10, 'Gamme de Ré (main droite)', 'Deux touches noires : Fa dièse et Do dièse.',
    'Même doigté que Do. Les dièses sont joués par les doigts 3 et 4 : avance légèrement la main vers le fond des touches.',
    72, [{ hand: 'R', src: run(['D4', 'E4', 'F#4', 'G4', 'A4', 'B4', 'C#5', 'D5'], [1, 2, 3, 1, 2, 3, 4, 5], 1, 1) + ' ' + run(['C#5', 'B4', 'A4', 'G4', 'F#4', 'E4', 'D4'], [4, 3, 2, 1, 3, 2, 1], 1, 2) }]),
  lesson('3-11', 3, 11, 'Gamme de Sol (main gauche)', 'La gamme de Sol à la main gauche, avec Fa dièse.',
    'À gauche : 5-4-3-2-1, le 3 passe par-dessus le pouce, 3-2-1. Le Fa# est sous le doigt 2.',
    72, [{ hand: 'L', src: run(['G2', 'A2', 'B2', 'C3', 'D3', 'E3', 'F#3', 'G3'], [5, 4, 3, 2, 1, 3, 2, 1], 1, 1) + ' ' + run(['F#3', 'E3', 'D3', 'C3', 'B2', 'A2', 'G2'], [2, 3, 1, 2, 3, 4, 5], 1, 2) }]),
  lesson('3-12', 3, 12, 'Gamme de La mineur (main droite)', 'La gamme mineure naturelle : les touches blanches de La à La.',
    'Même doigté que Do majeur. Écoute la différence : la même suite de touches blanches sonne plus triste.',
    72, [{ hand: 'R', src: run(['A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G5', 'A5'], [1, 2, 3, 1, 2, 3, 4, 5], 1, 1) + ' ' + run(['G5', 'F5', 'E5', 'D5', 'C5', 'B4', 'A4'], [4, 3, 2, 1, 3, 2, 1], 1, 2) }]),
  lesson('3-13', 3, 13, 'La gamme en croches', 'La gamme de Do, deux fois plus vite, deux fois de suite.',
    'Le pouce se prépare sous la main pendant que les doigts 2 et 3 jouent : aucun à-coup au passage.',
    72, [{ hand: 'R', src: (run(['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'], [1, 2, 3, 1, 2, 3, 4, 5], 0.5, 0.5) + ' ' + run(['B4', 'A4', 'G4', 'F4', 'E4', 'D4', 'C4'], [4, 3, 2, 1, 3, 2, 1], 0.5, 0.5) + ' R:0.5 ').repeat(2) + 'C4:4@1' }]),
  lesson('3-14', 3, 14, 'Frère Jacques en canon', 'Les deux mains jouent le même air, décalé de deux mesures.',
    'La main gauche commence quand la droite attaque « Dormez-vous ? ». Joue d\'abord chaque main seule.',
    90, [
      { hand: 'R', src: FRERE_RH + ' R:8' },
      { hand: 'L', src: 'R:8 ' + FRERE_LH },
    ]),
  lesson('3-15', 3, 15, 'Ode à la joie (complète)', 'Le thème entier, avec le passage du milieu qui descend sous le Do.',
    'Au milieu, la main droite va chercher le Sol grave avec le pouce, puis revient en position de Do.',
    90, [{ hand: 'R', pos: 'C4', src: ODE_RH + ' D4:1 D4:1 E4:1 C4:1 D4:1 E4:0.5 F4:0.5 E4:1 C4:1 D4:1 E4:0.5 F4:0.5 E4:1 D4:1 C4:1@2 D4:1@3 G3:2@1 E4:1 E4:1 F4:1 G4:1 G4:1 F4:1 E4:1 D4:1 C4:1 C4:1 D4:1 E4:1 D4:1.5 C4:0.5 C4:2' }]),
  lesson('3-16', 3, 16, "Ce n'est qu'un au revoir", "L'air écossais « Auld Lang Syne », sur une octave.",
    'Le rythme pointé (long-court) revient à chaque mesure. La main se déplace du Sol grave au La.',
    90, [{ hand: 'R', pos: 'C4', src: 'R:3 G3:1@1 C4:1.5 C4:0.5 C4:1 E4:1 D4:1.5 C4:0.5 D4:1 E4:1 C4:1.5 C4:0.5 E4:1 G4:1 A4:3@5 A4:1@5 G4:1.5 E4:0.5 E4:1 C4:1 D4:1.5 C4:0.5 D4:1 E4:0.5 D4:0.5 C4:1.5 A3:0.5@2 A3:1@2 G3:1@1 C4:3 R:1' }]),
  lesson('3-17', 3, 17, 'Douce nuit (main droite)', 'Le chant de Noël de Franz Gruber, à trois temps.',
    'Les phrases sont longues et calmes. La main monte jusqu\'au Fa aigu à la fin : déplace-la pendant les notes tenues.',
    80, [{ hand: 'R', src: NUIT_RH }], 3),
  lesson('3-18', 3, 18, 'Au matin (Grieg)', 'Le début de « Peer Gynt », un motif qui se balance.',
    'Six croches par mesure, toutes égales. Le même motif revient, puis monte un peu plus haut.',
    66, [{ hand: 'R', pos: 'C4', src: 'G4:0.5 E4:0.5 D4:0.5 C4:0.5 D4:0.5 E4:0.5 G4:0.5 E4:0.5 D4:0.5 C4:0.5 D4:0.5 E4:0.5 D4:0.5 E4:0.5 G4:0.5 E4:0.5 G4:0.5 A4:0.5@5 E4:0.5 A4:0.5@5 G4:0.5 E4:0.5 D4:0.5 C4:0.5 C4:3' }], 3),
  lesson('3-19', 3, 19, 'Do, Sol, Fa : trois positions', 'Changer de position sans regarder ses mains.',
    'Pendant chaque silence, la main se pose sur la nouvelle position : pouce sur Do, puis Sol, puis Fa.',
    72, [{ hand: 'R', src: 'C4:1@1 E4:1@3 G4:1@5 E4:1@3 C4:2@1 R:2 G4:1@1 B4:1@3 D5:1@5 B4:1@3 G4:2@1 R:2 F4:1@1 A4:1@3 C5:1@5 A4:1@3 F4:2@1 R:2 C4:1@1 E4:1@3 G4:1@5 E4:1@3 C4:4@1' }]),
  lesson('3-20', 3, 20, "Sauts d'octave", 'Le même dessin, une octave plus haut puis plus bas.',
    'La main garde sa forme et saute d\'un bloc. Regarde la touche d\'arrivée avant de sauter.',
    72, [{ hand: 'R', pos: 'C4', src: 'C4:1 D4:1 E4:1 G4:1 C5:1@1 D5:1@2 E5:1@3 G5:1@5 C4:1 D4:1 E4:1 G4:1 C5:1@1 D5:1@2 E5:1@3 G5:1@5 E5:1@3 D5:1@2 C5:2@1 E4:1 D4:1 C4:2' }]),

  // ------------------------------------------------------------------ Niveau 4
  lesson('4-1', 4, 1, 'Accords de la main droite', 'Plaquer trois notes en même temps.',
    "Les trois doigts descendent ensemble, comme un seul. Do-Mi-Sol avec 1-3-5, puis les accords voisins sans lever la main.",
    70, [{ hand: 'R', src: 'C4+E4+G4:2@1+3+5 C4+E4+G4:2@1+3+5 C4+F4+A4:2@1+3+5 C4+F4+A4:2@1+3+5 C4+E4+G4:2@1+3+5 C4+E4+G4:2@1+3+5 B3+D4+G4:2@1+2+5 B3+D4+G4:2@1+2+5 C4+E4+G4:4@1+3+5' }]),
  lesson('4-2', 4, 2, 'Accords de la main gauche', 'Les trois accords de base : Do, Fa et Sol.',
    'Doigts 5-3-1. Toute la main se déplace d\'un accord à l\'autre en gardant la même forme.',
    70, [{ hand: 'L', src: 'C3+E3+G3:4@5+3+1 F2+A2+C3:4@5+3+1 G2+B2+D3:4@5+3+1 C3+E3+G3:4@5+3+1' }]),
  lesson('4-3', 4, 3, 'Do, Fa, Sol à deux mains', 'Accords à droite, basses à gauche.',
    'La base de milliers de chansons. La main gauche joue la note qui donne son nom à l\'accord.',
    70, [
      { hand: 'R', src: 'C4+E4+G4:2@1+3+5 C4+E4+G4:2@1+3+5 C4+F4+A4:2@1+3+5 C4+F4+A4:2@1+3+5 B3+D4+G4:2@1+2+5 B3+D4+G4:2@1+2+5 C4+E4+G4:4@1+3+5' },
      { hand: 'L', src: 'C3:4@5 F2:4@5 G2:4@5 C3:4@5' },
    ]),
  lesson('4-4', 4, 4, "L'accord égrené", "Jouer les notes d'un accord l'une après l'autre à la main gauche.",
    "Bas-milieu-haut-milieu : 5-3-1-3. La main ne bouge pas pendant chaque accord, elle glisse au suivant.",
    80, [
      { hand: 'L', src: 'C3:1@5 E3:1@3 G3:1@1 E3:1@3 C3:1@5 E3:1@3 G3:1@1 E3:1@3 F2:1@5 A2:1@3 C3:1@1 A2:1@3 F2:1@5 A2:1@3 C3:1@1 A2:1@3 G2:1@5 B2:1@3 D3:1@1 B2:1@3 G2:1@5 B2:1@3 D3:1@1 B2:1@3 C3:1@5 E3:1@3 G3:1@1 E3:1@3 C3:4@5' },
      { hand: 'R', pos: 'C4', src: 'E4:8 F4:8 D4:8 C4:8' },
    ]),
  lesson('4-5', 4, 5, "La basse d'Alberti", 'Le motif de main gauche des sonates de Mozart.',
    "Bas-haut-milieu-haut : 5-1-3-1. Le poignet bascule doucement, la main ne saute pas.",
    80, [
      { hand: 'L', src: 'C3:0.5@5 G3:0.5@1 E3:0.5@3 G3:0.5@1 '.repeat(4) + 'B2:0.5@5 G3:0.5@1 D3:0.5@3 G3:0.5@1 '.repeat(4) + 'C3:0.5@5 G3:0.5@1 E3:0.5@3 G3:0.5@1 '.repeat(4) },
      { hand: 'R', pos: 'C4', src: 'E4:4 G4:4 D4:4 F4:4 E4:4 C4:4' },
    ]),
  lesson('4-6', 4, 6, 'Gamme de Do à deux mains', 'Les deux gammes en même temps, sur une octave.',
    'Les pouces ne passent pas au même moment : main droite après Mi, main gauche après Sol. Commence à 50 % de vitesse.',
    66, [
      { hand: 'R', src: run(['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'], [1, 2, 3, 1, 2, 3, 4, 5], 1, 1) + ' ' + run(['B4', 'A4', 'G4', 'F4', 'E4', 'D4', 'C4'], [4, 3, 2, 1, 3, 2, 1], 1, 2) },
      { hand: 'L', src: run(['C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3', 'C4'], [5, 4, 3, 2, 1, 3, 2, 1], 1, 1) + ' ' + run(['B3', 'A3', 'G3', 'F3', 'E3', 'D3', 'C3'], [2, 3, 1, 2, 3, 4, 5], 1, 2) },
    ]),
  lesson('4-7', 4, 7, 'Canon de Pachelbel', 'Une basse qui se répète, une mélodie qui descend.',
    'En Ré majeur (Fa# et Do#). La main gauche répète toujours les mêmes huit notes : apprends-la d\'abord seule.',
    66, [
      { hand: 'R', src: 'F#5:2 E5:2 D5:2 C#5:2 B4:2 A4:2 B4:2 C#5:2 D5:2 C#5:2 B4:2 A4:2 G4:2 F#4:2 G4:2 E4:2' },
      { hand: 'L', src: 'D3:2 A2:2 B2:2 F#2:2 G2:2 D2:2 G2:2 A2:2 D3:2 A2:2 B2:2 F#2:2 G2:2 D2:2 G2:2 A2:2' },
    ]),
  lesson('4-8', 4, 8, 'Greensleeves (main droite)', 'Une mélodie anglaise ancienne, à trois temps.',
    'En La mineur. Le Sol# (touche noire à droite de Sol) donne la couleur mélancolique.',
    90, [{ hand: 'R', src: 'A4:1 C5:2 D5:1 E5:1.5 F5:0.5 E5:1 D5:2 B4:1 G4:1.5 A4:0.5 B4:1 C5:2 A4:1 A4:1.5 G#4:0.5 A4:1 B4:2 G#4:1 E4:2 A4:1 C5:2 D5:1 E5:1.5 F5:0.5 E5:1 D5:2 B4:1 G4:1.5 A4:0.5 B4:1 C5:1.5 B4:0.5 A4:1 G#4:1.5 F#4:0.5 G#4:1 A4:3' }], 3),
  lesson('4-9', 4, 9, 'La Lettre à Élise (début)', 'Les mains qui se passent le relais.',
    'Beethoven. La main gauche joue juste après la droite, sans jamais la chevaucher. Commence à 50 % de vitesse.',
    150, [{ hand: 'R', src: ELISE_RH }, { hand: 'L', src: ELISE_LH }], 3),

  lesson('4-10', 4, 10, "Les renversements de l'accord de Do", "Le même accord, dans trois positions différentes.",
    "Do-Mi-Sol, Mi-Sol-Do, Sol-Do-Mi : ce sont les mêmes notes, empilées autrement. La main monte d'un bloc.",
    70, [{ hand: 'R', src: 'C4+E4+G4:2@1+3+5 E4+G4+C5:2@1+2+5 G4+C5+E5:2@1+3+5 C5+E5+G5:2@1+3+5 G4+C5+E5:2@1+3+5 E4+G4+C5:2@1+2+5 C4+E4+G4:4@1+3+5' }]),
  lesson('4-11', 4, 11, 'Les accords en Sol', 'Sol, Do et Ré 7 à la main gauche, sans sauter.',
    "La main gauche garde le Sol grave sous l'auriculaire ; seuls les doigts 2 et 3 bougent d'un accord à l'autre.",
    72, [
      { hand: 'L', src: 'G2+B2+D3:4@5+3+1 G2+C3+E3:4@5+2+1 F#2+C3+D3:4@5+2+1 G2+B2+D3:4@5+3+1 G2+B2+D3:4@5+3+1 G2+C3+E3:4@5+2+1 F#2+C3+D3:4@5+2+1 G2+B2+D3:4@5+3+1' },
      { hand: 'R', pos: 'G4', src: 'B4:4 C5:4 A4:4 B4:4 D5:4 C5:4 A4:4 G4:4' },
    ]),
  lesson('4-12', 4, 12, 'Joyeux anniversaire (avec accords)', 'La mélodie et des accords à la main gauche.',
    "Accords de Do, Sol 7 et Fa : la main gauche se déplace à peine d'un accord à l'autre.",
    100, [
      { hand: 'R', src: BIRTHDAY_RH },
      { hand: 'L', src: 'R:3 ' + chordsL([[LC, 3], [LG7, 3], [LG7, 3], [LC, 3], [LC, 3], [LF, 3], [LG7, 3], [LC, 3]], FL) },
    ], 3),
  lesson('4-13', 4, 13, 'Amazing Grace (avec accords)', 'La mélodie et des accords tenus.',
    "Accords de Do, Fa et Sol : chaque accord tient une mesure entière, la main droite chante par-dessus.",
    90, [
      { hand: 'R', src: GRACE_RH },
      { hand: 'L', src: 'R:3 ' + chordsL([[LC, 3], [LC, 3], [LF, 3], [LC, 3], [LC, 3], [LC, 3], [LG, 3], [LG, 3], [LC, 3], [LC, 3], [LF, 3], [LC, 3], [LC, 3], [LG, 3], [LC, 3]], FL) },
    ], 3),
  lesson('4-14', 4, 14, 'La valse : « boum-tchac-tchac »', "L'accompagnement de valse : une basse, puis deux accords.",
    "Le premier temps est grave et appuyé, les deux suivants légers. La main gauche bascule entre la basse et l'accord.",
    120, [
      { hand: 'L', src: (() => {
        const C = 'C3:1@5 E3+G3:1@3+1 E3+G3:1@3+1 ';
        const G7 = 'G2:1@5 B2+F3:1@4+1 B2+F3:1@4+1 ';
        return C + C + G7 + G7 + C + C + G7 + C;
      })() },
      { hand: 'R', pos: 'C4', src: 'E4:3 G4:3 F4:3 D4:3 E4:3 C4:3 D4:3 C4:3' },
    ], 3),
  lesson('4-15', 4, 15, 'Les accords mineurs', 'La mineur, Ré mineur et Mi : la couleur triste.',
    "Les accords mineurs ont la note du milieu un demi-ton plus bas. Mi majeur (avec Sol#) ramène vers La mineur.",
    70, [
      { hand: 'R', src: 'A3+C4+E4:2@1+3+5 A3+C4+E4:2@1+3+5 A3+D4+F4:2@1+3+5 A3+D4+F4:2@1+3+5 G#3+B3+E4:2@1+2+5 G#3+B3+E4:2@1+2+5 A3+C4+E4:4@1+3+5' },
      { hand: 'L', src: 'A2:4@5 D3:4@2 E3:4@1 A2:4@5' },
    ]),
  lesson('4-16', 4, 16, 'Accords égrenés à la main droite', 'Do, La m, Fa, Sol : la main droite égrène, la gauche tient la basse.',
    "Un motif de huit croches par accord. La main droite garde sa forme d'accord et la fait onduler.",
    80, [
      { hand: 'R', src: [
        'C4:0.5@1 E4:0.5@2 G4:0.5@3 C5:0.5@5 G4:0.5@3 E4:0.5@2 G4:0.5@3 E4:0.5@2',
        'C4:0.5@1 E4:0.5@2 A4:0.5@4 C5:0.5@5 A4:0.5@4 E4:0.5@2 A4:0.5@4 E4:0.5@2',
        'C4:0.5@1 F4:0.5@2 A4:0.5@4 C5:0.5@5 A4:0.5@4 F4:0.5@2 A4:0.5@4 F4:0.5@2',
        'B3:0.5@1 D4:0.5@2 G4:0.5@4 B4:0.5@5 G4:0.5@4 D4:0.5@2 G4:0.5@4 D4:0.5@2',
      ].join(' ').repeat(1) + ' ' + 'C4+E4+G4:4@1+3+5' },
      { hand: 'L', src: 'C3:4@1 A2:4@3 F2:4@5 G2:4@4 C3:4@1' },
    ]),
  lesson('4-17', 4, 17, 'Douce nuit (avec accords)', 'Le chant de Noël, avec des accords à la main gauche.',
    "Do, Sol, Fa : un accord par mesure, tenu les trois temps. Joue chaque main seule avant de les assembler.",
    80, [
      { hand: 'R', src: NUIT_RH },
      { hand: 'L', src: chordsL([[LC, 3], [LC, 3], [LC, 3], [LC, 3], [LG, 3], [LG, 3], [LC, 3], [LC, 3], [LF, 3], [LF, 3], [LC, 3], [LC, 3], [LF, 3], [LF, 3], [LC, 3], [LC, 3], [LG, 3], [LG7, 3], [LC, 3], [LC, 3], [LC, 3], [LG7, 3], [LC, 6]], FL) },
    ], 3),
  lesson('4-18', 4, 18, 'Ode à la joie (avec accords)', 'La mélodie et des accords plaqués.',
    "Deux accords suffisent : Do et Sol. Ils changent au rythme de la mélodie, une fois par mesure.",
    80, [
      { hand: 'R', pos: 'C4', src: ODE_RH },
      { hand: 'L', src: chordsL([[LC, 4], [LG, 4], [LC, 4], [LG, 4], [LC, 4], [LG, 4], [LC, 4], [LG, 2], [LC, 2]], FL) },
    ]),
  lesson('4-19', 4, 19, 'Le blues en Do', 'Les 12 mesures du blues, avec une basse qui balance.',
    "La main gauche alterne quinte et sixte (Do-Sol, Do-La) : c'est la basse « boogie ». Les accords de droite ont une couleur bluesy.",
    100, [
      { hand: 'L', src: [
        'C3+G3:1@5+2 C3+A3:1@5+1 '.repeat(8), 'F2+C3:1@5+2 F2+D3:1@5+1 '.repeat(4), 'C3+G3:1@5+2 C3+A3:1@5+1 '.repeat(4),
        'G2+D3:1@5+2 G2+E3:1@5+1 '.repeat(2), 'F2+C3:1@5+2 F2+D3:1@5+1 '.repeat(2), 'C3+G3:1@5+2 C3+A3:1@5+1 '.repeat(2), 'G2+D3:1@5+2 G2+E3:1@5+1 '.repeat(2),
      ].join('') },
      { hand: 'R', src: 'E4+G4+Bb4:4@1+2+4 '.repeat(4) + 'Eb4+F4+A4:4@1+2+4 '.repeat(2) + 'E4+G4+Bb4:4@1+2+4 '.repeat(2) + 'D4+F4+B4:4@1+2+5 Eb4+F4+A4:4@1+2+4 E4+G4+Bb4:4@1+2+4 D4+F4+B4:4@1+2+5' },
    ]),
  lesson('4-20', 4, 20, 'Do – Sol – La m – Fa', "Les quatre accords de milliers de chansons pop.",
    "Accords serrés à droite (la main bouge à peine), basse à gauche. Une fois à l'aise, chante une chanson que tu connais dessus.",
    90, [
      { hand: 'R', src: ('C4+E4+G4:1@1+3+5 '.repeat(4) + 'B3+D4+G4:1@1+2+5 '.repeat(4) + 'C4+E4+A4:1@1+2+5 '.repeat(4) + 'C4+F4+A4:1@1+3+5 '.repeat(4)).repeat(2) },
      { hand: 'L', src: 'C3:4@1 G2:4@5 A2:4@4 F2:4@5 C3:4@1 G2:4@5 A2:4@4 F2:4@5' },
    ]),

  // ------------------------------------------------------------------ Niveau 5
  lesson('5-1', 5, 1, 'Gamme de Do sur 2 octaves (droite)', 'Deux passages du pouce à la suite, en croches.',
    'Doigté : 1-2-3, 1-2-3-4, 1-2-3, 1-2-3-4-5. Le pouce se prépare sous la main avant d\'être utilisé.',
    80, [{ hand: 'R', src: run(twoOctaves(4), [1, 2, 3, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 5], 0.5, 1) + ' ' + run(twoOctaves(4).reverse().slice(1), [4, 3, 2, 1, 3, 2, 1, 4, 3, 2, 1, 3, 2, 1], 0.5, 1.5) }]),
  lesson('5-2', 5, 2, 'Gamme de Do sur 2 octaves (gauche)', 'La même chose à la main gauche.',
    'Doigté : 5-4-3-2-1, 3-2-1, 4-3-2-1, 3-2-1. Le doigt 4 passe par-dessus le pouce au milieu.',
    80, [{ hand: 'L', src: run(twoOctaves(2), [5, 4, 3, 2, 1, 3, 2, 1, 4, 3, 2, 1, 3, 2, 1], 0.5, 1) + ' ' + run(twoOctaves(2).reverse().slice(1), [2, 3, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 5], 0.5, 1.5) }]),
  lesson('5-3', 5, 3, 'Gamme de Do sur 2 octaves (deux mains)', 'Les deux mains ensemble, à une octave d\'écart.',
    "Le grand classique des pianistes. Va lentement : la régularité compte plus que la vitesse.",
    72, [
      { hand: 'R', src: run(twoOctaves(4), [1, 2, 3, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 5], 0.5, 1) + ' ' + run(twoOctaves(4).reverse().slice(1), [4, 3, 2, 1, 3, 2, 1, 4, 3, 2, 1, 3, 2, 1], 0.5, 1.5) },
      { hand: 'L', src: run(twoOctaves(3), [5, 4, 3, 2, 1, 3, 2, 1, 4, 3, 2, 1, 3, 2, 1], 0.5, 1) + ' ' + run(twoOctaves(3).reverse().slice(1), [2, 3, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 5], 0.5, 1.5) },
    ]),
  lesson('5-4', 5, 4, 'Arpège de Do (droite)', "Les notes de l'accord sur deux octaves.",
    'Doigté 1-2-3, 1-2-3-5. Le pouce passe sous le 3 avec un écart plus grand que dans la gamme.',
    80, [{ hand: 'R', src: (run(['C4', 'E4', 'G4', 'C5', 'E5', 'G5', 'C6'], [1, 2, 3, 1, 2, 3, 5], 0.5, 1) + ' ' + run(['G5', 'E5', 'C5', 'G4', 'E4', 'C4'], [3, 2, 1, 3, 2, 1], 0.5, 1.5) + ' ').repeat(2) }]),
  lesson('5-5', 5, 5, 'Arpège de Do (gauche)', "L'arpège à la main gauche.",
    'Doigté 5-4-2-1, 4-2-1. En descendant, le 4 passe par-dessus le pouce.',
    80, [{ hand: 'L', src: (run(['C2', 'E2', 'G2', 'C3', 'E3', 'G3', 'C4'], [5, 4, 2, 1, 4, 2, 1], 0.5, 1) + ' ' + run(['G3', 'E3', 'C3', 'G2', 'E2', 'C2'], [2, 4, 1, 2, 4, 5], 0.5, 1.5) + ' ').repeat(2) }]),
  lesson('5-6', 5, 6, 'Gamme de La mineur harmonique', 'Une gamme mineure, avec Sol dièse.',
    "Même doigté que Do majeur. L'écart Fa – Sol# est plus grand : les doigts 3 et 4 s'écartent un peu.",
    72, [{ hand: 'R', src: run(['A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G#5', 'A5'], [1, 2, 3, 1, 2, 3, 4, 5], 1, 1) + ' ' + run(['G#5', 'F5', 'E5', 'D5', 'C5', 'B4', 'A4'], [4, 3, 2, 1, 3, 2, 1], 1, 2) }]),
  lesson('5-7', 5, 7, 'Les octaves', 'Jouer deux Do à une octave d\'écart, pouce et auriculaire.',
    'La main reste ouverte et ferme, comme une pince. Le mouvement vient du poignet, pas des doigts.',
    70, [{ hand: 'R', src: 'C4+C5:1@1+5 D4+D5:1@1+5 E4+E5:1@1+5 F4+F5:1@1+5 G4+G5:4@1+5 F4+F5:1@1+5 E4+E5:1@1+5 D4+D5:2@1+5 C4+C5:4@1+5' }]),
  lesson('5-8', 5, 8, 'Do – La m – Fa – Sol', 'La progression de très nombreuses chansons pop, en rythme.',
    'Les accords de la main droite bougent le moins possible : seul un ou deux doigts changent de touche à chaque fois.',
    90, [
      { hand: 'R', src: ('C4+E4+G4:1@1+3+5 '.repeat(4) + 'C4+E4+A4:1@1+2+5 '.repeat(4) + 'C4+F4+A4:1@1+3+5 '.repeat(4) + 'B3+D4+G4:1@1+2+5 '.repeat(4)).repeat(2) },
      { hand: 'L', src: 'C3:4@5 A2:4@5 F2:4@5 G2:4@5 C3:4@5 A2:4@5 F2:4@5 G2:4@5' },
    ]),
  lesson('5-9', 5, 9, 'Menuet en Sol (deux mains)', 'Le menuet complet, avec une main gauche simple.',
    'La main gauche joue une note par mesure : laisse-la sonner les trois temps.',
    100, [
      { hand: 'R', src: MENUET_RH },
      { hand: 'L', src: 'G3:3 B3:3 C4:3 B3:3 A3:3 G3:3 D4:3 D3:3 G3:3 B3:3 C4:3 B3:3 A3:3 G3:3 D3:3 G2:3' },
    ], 3),
  lesson('5-10', 5, 10, 'Prélude en Do (Bach, début)', 'Des accords égrenés, partagés entre les deux mains.',
    'Jean-Sébastien Bach. Chaque demi-mesure répète le même dessin : deux notes à gauche, trois à droite. Tiens bien les notes de gauche.',
    60, [], 4,
    [
      ...preludeBar(0, 60, 'C4', 'E4', ['G4', 'C5', 'E5']),
      ...preludeBar(4, 60, 'C4', 'D4', ['A4', 'D5', 'F5']),
      ...preludeBar(8, 60, 'B3', 'D4', ['G4', 'D5', 'F5']),
      ...preludeBar(12, 60, 'C4', 'E4', ['G4', 'C5', 'E5']),
    ]),

  lesson('5-11', 5, 11, 'Gamme de Sol sur 2 octaves (droite)', 'Deux octaves avec Fa dièse, en croches.',
    'Même doigté que Do sur deux octaves. Le Fa# tombe toujours sur le doigt 4.',
    80, [{ hand: 'R', src: run(['G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F#5', 'G5', 'A5', 'B5', 'C6', 'D6', 'E6', 'F#6', 'G6'], [1, 2, 3, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 5], 0.5, 1) + ' ' + run(['F#6', 'E6', 'D6', 'C6', 'B5', 'A5', 'G5', 'F#5', 'E5', 'D5', 'C5', 'B4', 'A4', 'G4'], [4, 3, 2, 1, 3, 2, 1, 4, 3, 2, 1, 3, 2, 1], 0.5, 1.5) }]),
  lesson('5-12', 5, 12, 'Gamme de Fa sur 2 octaves (droite)', 'Le doigté de Fa : le 4 sur Si bémol à chaque octave.',
    'Doigté 1-2-3-4, 1-2-3, 1-2-3-4, 1-2-3-4. Le pouce ne joue jamais une touche noire.',
    80, [{ hand: 'R', src: run(['F4', 'G4', 'A4', 'Bb4', 'C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'Bb5', 'C6', 'D6', 'E6', 'F6'], [1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 1, 2, 3, 4], 0.5, 1) + ' ' + run(['E6', 'D6', 'C6', 'Bb5', 'A5', 'G5', 'F5', 'E5', 'D5', 'C5', 'Bb4', 'A4', 'G4', 'F4'], [3, 2, 1, 4, 3, 2, 1, 3, 2, 1, 4, 3, 2, 1], 0.5, 1.5) }]),
  lesson('5-13', 5, 13, 'La gamme chromatique', 'Toutes les touches, blanches et noires, de Do à Do.',
    'Doigt 3 sur chaque touche noire, pouce sur les blanches, et 2 sur Fa et Do. La main glisse sans sauter.',
    72, [{ hand: 'R', src: run(['C4', 'C#4', 'D4', 'D#4', 'E4', 'F4', 'F#4', 'G4', 'G#4', 'A4', 'A#4', 'B4', 'C5'], [1, 3, 1, 3, 1, 2, 3, 1, 3, 1, 3, 1, 2], 0.5, 1) + ' ' + run(['B4', 'A#4', 'A4', 'G#4', 'G4', 'F#4', 'F4', 'E4', 'D#4', 'D4', 'C#4', 'C4'], [1, 3, 1, 3, 1, 3, 2, 1, 3, 1, 3, 1], 0.5, 3.5) }]),
  lesson('5-14', 5, 14, 'Arpège de La mineur (droite)', "L'accord de La mineur sur deux octaves.",
    'Même doigté que l\'arpège de Do : 1-2-3, 1-2-3-5. Le passage du pouce se fait après le Mi.',
    80, [{ hand: 'R', src: (run(['A4', 'C5', 'E5', 'A5', 'C6', 'E6', 'A6'], [1, 2, 3, 1, 2, 3, 5], 0.5, 1) + ' ' + run(['E6', 'C6', 'A5', 'E5', 'C5', 'A4'], [3, 2, 1, 3, 2, 1], 0.5, 1.5) + ' ').repeat(2) }]),
  lesson('5-15', 5, 15, 'Gymnopédie n° 1 (Satie, début)', "Une valse lente et rêveuse : basse, accord, et une mélodie suspendue.",
    'Lent et douloureux, dit Satie. La main gauche alterne une basse grave et un accord : déplace-la tôt, sans précipiter.',
    72, [
      { hand: 'L', src: 'G2:3@5 D2:3@5 '.repeat(6) },
      { hand: 'L', src: 'R:1 B3+D4+F#4:2@3+2+1 R:1 A3+C#4+F#4:2@4+2+1 '.repeat(6) },
      { hand: 'R', src: 'R:12 R:1 F#5:1@2 A5:1@4 G5:1@3 F#5:1@2 C#5:1@1 B4:1@1 C#5:1@2 D5:1@3 A4:3@1 F#4:12@1' },
    ], 3),
  lesson('5-16', 5, 16, 'Sonate « Clair de lune » (Beethoven, début)', 'Des triolets réguliers sur des octaves graves.',
    'Trois notes par temps, toujours égales et douces. Les octaves de la main gauche sont tenues toute la mesure.',
    54, [
      { hand: 'R', src: [
        triplets(['G#3', 'C#4', 'E4'], 4), triplets(['G#3', 'C#4', 'E4'], 4),
        triplets(['A3', 'C#4', 'E4'], 2), triplets(['A3', 'D4', 'F#4'], 2),
        triplets(['G#3', 'C4', 'F#4'], 1), triplets(['G#3', 'C#4', 'E4'], 1), triplets(['G#3', 'C#4', 'D#4'], 1), triplets(['F#3', 'C4', 'D#4'], 1),
        'G#3+C#4+E4:4@1+2+3',
      ].join(' ') },
      { hand: 'L', src: 'C#2+C#3:4@5+1 B1+B2:4@5+1 A1+A2:2@5+1 F#1+F#2:2@5+1 G#1+G#2:4@5+1 C#2+C#3:4@5+1' },
    ]),
  lesson('5-17', 5, 17, 'Prélude en Do (Bach, suite)', 'Les mesures 5 à 11 du prélude, le même dessin sur d\'autres accords.',
    'Chaque mesure garde le même mouvement : repère d\'abord les cinq notes de chaque accord, puis joue.',
    60, [], 4,
    [
      ...preludeBar(0, 60, 'C4', 'E4', ['A4', 'E5', 'A5']),
      ...preludeBar(4, 60, 'C4', 'D4', ['F#4', 'A4', 'D5']),
      ...preludeBar(8, 60, 'B3', 'D4', ['G4', 'D5', 'G5']),
      ...preludeBar(12, 60, 'B3', 'C4', ['E4', 'G4', 'C5']),
      ...preludeBar(16, 60, 'A3', 'C4', ['E4', 'G4', 'C5']),
      ...preludeBar(20, 60, 'D3', 'A3', ['D4', 'F#4', 'C5']),
      ...preludeBar(24, 60, 'G3', 'B3', ['D4', 'G4', 'B4']),
      ...preludeBar(28, 60, 'C4', 'E4', ['G4', 'C5', 'E5']),
    ]),
  lesson('5-18', 5, 18, 'Arpèges de Fa et de Sol (droite)', 'Deux autres arpèges, même doigté que Do.',
    'Fa-La-Do et Sol-Si-Ré : 1-2-3, 1-2-3-5. Le poignet accompagne le pouce, il ne se tord pas.',
    80, [{ hand: 'R', src: run(['F4', 'A4', 'C5', 'F5', 'A5', 'C6', 'F6'], [1, 2, 3, 1, 2, 3, 5], 0.5, 1) + ' ' + run(['C6', 'A5', 'F5', 'C5', 'A4', 'F4'], [3, 2, 1, 3, 2, 1], 0.5, 1.5) + ' ' + run(['G4', 'B4', 'D5', 'G5', 'B5', 'D6', 'G6'], [1, 2, 3, 1, 2, 3, 5], 0.5, 1) + ' ' + run(['D6', 'B5', 'G5', 'D5', 'B4', 'G4'], [3, 2, 1, 3, 2, 1], 0.5, 1.5) }]),
  lesson('5-19', 5, 19, 'Hanon n° 1 (début)', "L'exercice de doigts le plus célèbre, aux deux mains.",
    'Doubles croches égales, doigts arrondis. Commence à 50 % de vitesse : la régularité d\'abord.',
    60, [
      { hand: 'R', src: hanon(4, 'R', 7) + ' C5:2@1' },
      { hand: 'L', src: hanon(3, 'L', 7) + ' C4:2@4' },
    ]),
  lesson('5-20', 5, 20, 'Gamme de Do en mouvement contraire', 'Les deux mains partent du Do central et s\'écartent.',
    'Les deux pouces sur le même Do : les mains font exactement les mêmes doigts en même temps, comme dans un miroir.',
    72, [
      { hand: 'R', src: run(['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'], [1, 2, 3, 1, 2, 3, 4, 5], 1, 1) + ' ' + run(['B4', 'A4', 'G4', 'F4', 'E4', 'D4', 'C4'], [4, 3, 2, 1, 3, 2, 1], 1, 2) },
      { hand: 'L', src: run(['C4', 'B3', 'A3', 'G3', 'F3', 'E3', 'D3', 'C3'], [1, 2, 3, 1, 2, 3, 4, 5], 1, 1) + ' ' + run(['D3', 'E3', 'F3', 'G3', 'A3', 'B3', 'C4'], [4, 3, 2, 1, 3, 2, 1], 1, 2) },
    ]),
];
