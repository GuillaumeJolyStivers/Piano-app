export type Hand = 'L' | 'R';

export interface Note {
  /** Numéro de note MIDI (60 = Do central) */
  midi: number;
  /** Début en secondes */
  time: number;
  /** Durée en secondes */
  dur: number;
  hand: Hand;
}

export interface Song {
  id: string;
  title: string;
  subtitle?: string;
  level: number; // 1 à 5
  bpm: number;
  beatsPerBar: number;
  notes: Note[];
  source: 'builtin' | 'midi' | 'audio';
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
}

export const DEFAULT_SETTINGS: Settings = {
  hands: 'R',
  wait: true,
  speed: 0.75,
  labels: true,
  mySound: false,
  accompaniment: true,
};
