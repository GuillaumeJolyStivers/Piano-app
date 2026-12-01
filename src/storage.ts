import { DEFAULT_SETTINGS, type Settings, type Song } from './types';

const K_SONGS = 'pr.songs.v1';
const K_BEST = 'pr.best.v1';
const K_SETTINGS = 'pr.settings.v1';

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
type Packed = Omit<Song, 'notes'> & { n: [number, number, number, 0 | 1][] };

export function loadUserSongs(): Song[] {
  return read<Packed[]>(K_SONGS, []).map(({ n, ...s }) => ({
    ...s,
    notes: n.map(([midi, time, dur, h]) => ({ midi, time, dur, hand: h ? 'R' : 'L' })),
  }));
}

export function saveUserSongs(songs: Song[]): boolean {
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  const packed: Packed[] = songs.map(({ notes, ...s }) => ({
    ...s,
    n: notes.map((x) => [x.midi, r3(x.time), r3(x.dur), x.hand === 'R' ? 1 : 0]),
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

export function loadSettings(): Settings {
  return { ...DEFAULT_SETTINGS, ...read<Partial<Settings>>(K_SETTINGS, {}) };
}

export function saveSettings(s: Settings) {
  write(K_SETTINGS, s);
}
