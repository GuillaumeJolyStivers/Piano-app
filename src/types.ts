import type { SoundId, TrackSound } from './synth';

export type Hand = 'L' | 'R';

export interface Note {
  /** Numéro de note MIDI (60 = Do central) */
  midi: number;
  /** Début en secondes */
  time: number;
  /** Durée en secondes */
  dur: number;
  hand: Hand;
  /** Doigté conseillé : 1 = pouce … 5 = auriculaire */
  finger?: number;
}

/** Note d'accompagnement : jouée automatiquement par l'app, ni affichée ni à jouer */
export interface BackingNote {
  midi: number;
  time: number;
  dur: number;
  vel?: number;
  /** Piste d'origine (indice dans Song.tracks) */
  tr?: number;
}

/** Piste d'accompagnement (MIDI importé, ou feuille de l'éditeur) : son nom et l'instrument qui la joue */
export interface BackingTrack {
  name: string;
  /** instrument de la piste ; absent : le son choisi dans le jeu */
  sound?: TrackSound;
}

export interface Song {
  id: string;
  title: string;
  subtitle?: string;
  level: number; // 1 à 5
  bpm: number;
  beatsPerBar: number;
  notes: Note[];
  /** Accompagnement (instruments qui ne sont pas sur le clavier, pour un MIDI à plusieurs pistes) */
  backing?: BackingNote[];
  /** Pistes de l'accompagnement (MIDI) : on peut les couper une par une pendant le jeu */
  tracks?: BackingTrack[];
  /** Noms des accords à afficher au-dessus des notes (accompagnement) */
  chords?: { time: number; name: string }[];
  /** Notes entendues à la conversion (secondes, transposées comme le morceau) : l'éditeur les propose
   *  pour corriger une note fausse */
  heard?: { midi: number; time: number; dur: number }[];
  /** Son du morceau dans le jeu (feuille jouée au clavier) ; absent : le son choisi dans le jeu */
  sound?: SoundId;
  /** Nom de la feuille jouée au clavier (éditeur) */
  partName?: string;
  source: 'builtin' | 'midi' | 'audio' | 'edit';
  createdAt?: number;
}

export type HandsMode = 'R' | 'L' | 'both';

export interface Settings {
  hands: HandsMode;
  wait: boolean;
  speed: number; // 0.25 à 1.5
  labels: boolean;
  mySound: boolean; // l'app joue aussi le son des touches (utile sans piano)
  accompaniment: boolean; // l'app joue la main qui n'est pas travaillée
  keyboard: 'fit' | 'full'; // zone ajustée au morceau, ou toutes les touches du clavier de l'élève
  locate: boolean; // repérage des touches extrêmes avant de jouer
  sound: SoundId; // sonorité de l'app (accompagnement et « Son de l'app »)
  pianoOut: boolean; // l'accompagnement et le mode écoute sont joués par le piano (MIDI)
  fingers: boolean; // afficher les doigtés conseillés
  keys: 'auto' | number; // nombre de touches du clavier MIDI (auto : d'après son nom)
  midiSounds: boolean; // chaque piste d'accompagnement d'un MIDI joue avec son instrument (sinon : le son choisi)
  controls: boolean; // barre des réglages du jeu affichée (masquable pour mieux voir)
}

export const DEFAULT_SETTINGS: Settings = {
  hands: 'R',
  wait: true,
  speed: 0.75,
  labels: true,
  mySound: false,
  accompaniment: true,
  keyboard: 'fit',
  locate: true,
  sound: 'grand',
  pianoOut: false,
  fingers: true,
  midiSounds: true,
  keys: 'auto',
  controls: true,
};
