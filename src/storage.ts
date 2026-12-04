import type { Patch } from './synth';
import { DEFAULT_SETTINGS, type Settings, type Song } from './types';

const K_SONGS = 'pr.songs.v1';
const K_BEST = 'pr.best.v1';
const K_SETTINGS = 'pr.settings.v1';
const K_SOUNDS = 'pr.sounds.v1';

/** Sons créés dans l'éditeur de sons */
export interface CustomSound {
  id: string; // « c:… »
  name: string;
  patch: Patch;
}

export function loadCustomSounds(): CustomSound[] {
  return read<CustomSound[]>(K_SOUNDS, []).filter((x) => x && typeof x.id === 'string' && x.id.startsWith('c:'));
}

export function saveCustomSounds(list: CustomSound[]): boolean {
  return write(K_SOUNDS, list);
}

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

// Format compact pour économiser l'espace : [midi, time, dur, hand]
type Packed = Omit<Song, 'notes' | 'backing' | 'heard'> & { c?: [number, string][]; h?: [number, number, number][] } & { n: [number, number, number, 0 | 1][]; b?: number[][] };

export function loadUserSongs(): Song[] {
  return read<Packed[]>(K_SONGS, []).map(({ n, b, c, h, ...s }) => ({
    ...s,
    ...(c ? { chords: c.map(([time, name]) => ({ time, name })) } : {}),
    ...(h ? { heard: h.map(([midi, time, dur]) => ({ midi, time, dur })) } : {}),
    notes: n.map(([midi, time, dur, h]) => ({ midi, time, dur, hand: h ? 'R' : 'L' })),
    ...(b ? { backing: b.map(([midi, time, dur, vel, tr]) => ({ midi, time, dur, vel, ...(tr !== undefined ? { tr } : {}) })) } : {}),
  }));
}

export function saveUserSongs(songs: Song[]): boolean {
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  const r2 = (x: number) => Math.round(x * 100) / 100;
  const packed: Packed[] = songs.map(({ notes, backing, chords, heard, ...s }) => ({
    ...s,
    ...(chords?.length ? { c: chords.map((x) => [r3(x.time), x.name] as [number, string]) } : {}),
    ...(heard?.length ? { h: heard.map((x) => [x.midi, r2(x.time), r2(x.dur)] as [number, number, number]) } : {}),
    n: notes.map((x) => [x.midi, r3(x.time), r3(x.dur), x.hand === 'R' ? 1 : 0]),
    ...(backing?.length ? { b: backing.map((x) => [x.midi, r3(x.time), r3(x.dur), x.vel ?? 70, ...(x.tr !== undefined ? [x.tr] : [])]) } : {}),
  }));
  return write(K_SONGS, packed);
}

export interface Best {
  stars: number;
  score: number;
  accuracy: number;
}

export function loadBest(): Record<string, Best> {
  return read(K_BEST, {});
}

export function saveBest(key: string, b: Best): boolean {
  const all = loadBest();
  const prev = all[key];
  if (prev && prev.score >= b.score && prev.stars >= b.stars) return false;
  all[key] = { stars: Math.max(b.stars, prev?.stars ?? 0), score: Math.max(b.score, prev?.score ?? 0), accuracy: Math.max(b.accuracy, prev?.accuracy ?? 0) };
  write(K_BEST, all);
  return true;
}

const K_MUTED = 'pr.muted.v1';

/** Pistes d'accompagnement coupées, par morceau */
export function loadMuted(songId: string): number[] {
  return read<Record<string, number[]>>(K_MUTED, {})[songId] ?? [];
}

export function saveMuted(songId: string, tracks: number[]) {
  const all = read<Record<string, number[]>>(K_MUTED, {});
  if (tracks.length) all[songId] = tracks;
  else delete all[songId];
  write(K_MUTED, all);
}

export function loadSettings(): Settings {
  return { ...DEFAULT_SETTINGS, ...read<Partial<Settings>>(K_SETTINGS, {}) };
}

export function saveSettings(s: Settings) {
  write(K_SETTINGS, s);
}
