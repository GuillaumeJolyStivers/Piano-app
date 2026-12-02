/**
 * Parcours d'apprentissage : 5 niveaux, de la première note aux gammes et arpèges sur deux octaves.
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
];
