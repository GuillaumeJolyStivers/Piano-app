/**
 * Import de fichiers MIDI.
 *
 * Un MIDI d'orchestre ou de groupe contient souvent une dizaine d'instruments. Les mettre tous sur
 * le clavier rend le morceau injouable. On analyse donc chaque piste pour deviner son rôle :
 *   - mélodie (main droite), basse (main gauche),
 *   - accompagnement (joué automatiquement par l'app, sans être affiché),
 *   - ignorée (batterie, ou choix de l'utilisateur).
 * Les rôles devinés sont proposés dans une fenêtre où l'on peut les changer.
 * Le tempo est celui du fichier (exact, temps par temps), pas une estimation.
 */
import { Midi } from '@tonejs/midi';
import { analyze, arrangeSong } from './analysis';
import { accompany, ACCOMP_STYLES, type AccompStyle } from './accomp';
import { estimateLevel, limitPolyphony, splitHands, type Difficulty, type RawNote } from './arrange';
import { soundForProgram } from './synth';
import type { BackingNote, BackingTrack, Note, Song } from './types';

export type TrackRole = 'R' | 'L' | 'both' | 'acc' | 'off';
export type MidiDifficulty = 'original' | Difficulty;

export interface MidiTrackInfo {
  id: number;
  label: string;
  percussion: boolean;
  /** Instrument General MIDI (0 à 127) */
  program: number;
  notes: RawNote[];
  lo: number;
  hi: number;
  median: number;
  /** Part des débuts de notes où la piste ne joue qu'une seule note */
  mono: number;
  /** Part de la durée du morceau où la piste joue */
  coverage: number;
  /** Piste qui joue (presque) les mêmes notes, éventuellement à l'octave */
  doubleOf?: number;
  melodyScore: number;
  bassScore: number;
}

export interface ParsedMidi {
  title: string;
  /** Instants de chaque temps (noire), en secondes, d'après le tempo du fichier */
  beats: number[];
  beatsPerBar: number;
  bpm: number;
  duration: number;
  tracks: MidiTrackInfo[];
  /** Simple partition de piano (une ou deux pistes de piano) */
  pianoScore: boolean;
}

const FAMILY_FR: Record<string, string> = {
  piano: 'Piano', 'chromatic percussion': 'Percussion mélodique', organ: 'Orgue', guitar: 'Guitare', bass: 'Basse',
  strings: 'Cordes', ensemble: 'Ensemble', brass: 'Cuivres', reed: 'Anches', pipe: 'Flûtes', 'synth lead': 'Synthé lead',
  'synth pad': 'Synthé nappe', 'synth effects': 'Effets synthé', world: 'Instrument du monde', ethnic: 'Instrument du monde',
  percussive: 'Percussions', 'sound effects': 'Effets sonores', drums: 'Batterie',
};

// instruments qui portent souvent la mélodie, et ceux qui accompagnent plutôt
const LEAD_WORDS = ['violin', 'fiddle', 'flute', 'piccolo', 'recorder', 'whistle', 'ocarina', 'sax', 'trumpet', 'oboe', 'clarinet', 'english horn', 'lead', 'voice', 'vox', 'shakuhachi', 'pan flute', 'erhu', 'shamisen', 'koto', 'sitar'];
const BACK_WORDS = ['pad', 'ensemble', 'choir', 'strings', 'harp', 'timpani', 'fx', 'sweep', 'atmosphere', 'halo'];

export async function parseMidiFile(file: File): Promise<ParsedMidi> {
  let midi: Midi;
  try {
    midi = new Midi(await file.arrayBuffer());
  } catch {
    throw new Error('Ce fichier MIDI est illisible.');
  }
  const raw = midi.tracks
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => t.notes.length > 0);
  if (!raw.some(({ t }) => !t.instrument.percussion)) throw new Error('Ce fichier MIDI ne contient aucune note jouable.');
  const duration = midi.duration;

  // temps de chaque noire, d'après les changements de tempo du fichier
  const ppq = midi.header.ppq || 480;
  const lastTick = Math.max(...midi.tracks.flatMap((t) => t.notes.map((n) => n.ticks + n.durationTicks)), ppq);
  const beats: number[] = [];
  for (let k = 0; k * ppq <= lastTick + ppq * 2; k++) beats.push(midi.header.ticksToSeconds(k * ppq));
  const bpm = Math.round((60 * (beats.length - 1)) / (beats[beats.length - 1] - beats[0]));
  const ts = midi.header.timeSignatures[0]?.timeSignature ?? [4, 4];
  const beatsPerBar = ts[1] === 8 && ts[0] % 3 === 0 ? ts[0] / 3 : ts[0] || 4; // 6/8 → 2 temps

  const tracks: MidiTrackInfo[] = raw.map(({ t, i }) => {
    const notes: RawNote[] = t.notes.map((n) => ({ midi: n.midi, time: n.time, dur: n.duration, amp: n.velocity }));
    notes.sort((a, b) => a.time - b.time || a.midi - b.midi);
    const ps = notes.map((n) => n.midi).sort((a, b) => a - b);
    // une seule note à la fois ?
    let single = 0;
    for (let k = 0; k < notes.length; k++) {
      const n = notes[k];
      const together = notes.filter((m) => m !== n && m.time < n.time + 0.02 && m.time + m.dur > n.time + 0.02).length;
      if (!together) single++;
    }
    // durée couverte
    let cov = 0;
    let ce = -1;
    for (const n of notes) {
      const e = n.time + n.dur;
      if (n.time > ce) { cov += e - n.time; ce = e; }
      else if (e > ce) { cov += e - ce; ce = e; }
    }
    const family = FAMILY_FR[t.instrument.family] ?? t.instrument.family;
    const name = t.name?.trim();
    const label = t.instrument.percussion
      ? 'Batterie'
      : `${family} · ${t.instrument.name}${name ? ` « ${name} »` : ''}`;
    return {
      id: i, label, percussion: t.instrument.percussion, program: t.instrument.number, notes,
      lo: ps[0], hi: ps[ps.length - 1], median: ps[Math.floor(ps.length / 2)],
      mono: single / notes.length, coverage: duration > 0 ? cov / duration : 0,
      melodyScore: 0, bassScore: 0,
    };
  });

  // doublures : une piste qui joue les mêmes notes (même classe de hauteur, même instant) qu'une autre
  const pitched = tracks.filter((t) => !t.percussion);
  for (const b of pitched) {
    for (const a of pitched) {
      if (a === b || a.doubleOf === b.id || a.notes.length < b.notes.length * 0.8) continue;
      const times = new Map<number, Set<number>>();
      for (const n of a.notes) {
        const k = Math.round(n.time * 50);
        for (const kk of [k - 1, k, k + 1]) {
          if (!times.has(kk)) times.set(kk, new Set());
          times.get(kk)!.add(n.midi % 12);
        }
      }
      const same = b.notes.filter((n) => times.get(Math.round(n.time * 50))?.has(n.midi % 12)).length;
      if (same / b.notes.length >= 0.8 && (a.notes.length > b.notes.length || (a.notes.length === b.notes.length && a.median > b.median))) {
        b.doubleOf = a.id;
        break;
      }
    }
  }

  // scores de « mélodie » et de « basse »
  for (const t of pitched) {
    const name = t.label.toLowerCase();
    const lead = LEAD_WORDS.some((w) => name.includes(w)) ? 0.15 : 0;
    const back = BACK_WORDS.some((w) => name.includes(w)) ? 0.15 : 0;
    const height = Math.max(0, 1 - Math.abs(t.median - 72) / 18);
    // un arpège rapide (beaucoup de notes par seconde) accompagne plus qu'il ne chante
    const rate = t.notes.length / Math.max(1, t.coverage * duration);
    const arp = rate > 6 ? 0.2 : rate > 4 ? 0.1 : 0;
    t.melodyScore = 0.35 * t.coverage + 0.3 * t.mono + 0.25 * height + lead - back - arp - (t.doubleOf !== undefined ? 0.3 : 0);
    t.bassScore = t.median < 52 ? 0.5 * t.coverage + 0.3 * t.mono + 0.2 * (1 - t.median / 52) + (name.includes('bass') || name.includes('basse') ? 0.3 : 0) : -1;
  }

  const pianoScore = pitched.length <= 2 && pitched.every((t) => t.label.startsWith('Piano'));
  const title = decodeTitle(midi.name) || file.name.replace(/\.(mid|midi)$/i, '').replace(/[_-]+/g, ' ').trim() || 'Morceau MIDI';
  return { title, beats, beatsPerBar, bpm, duration, tracks, pianoScore };
}

/**
 * Les titres des fichiers MIDI sont des octets bruts : souvent de l'ASCII, parfois de l'UTF-8 ou du
 * Shift-JIS (fichiers japonais). La bibliothèque les lit comme du Latin-1 : on les redécode.
 */
function decodeTitle(name: string | undefined): string {
  const t = (name ?? '').replace(/\0/g, '').trim();
  if (!t || /^[\x20-\x7e]*$/.test(t)) return t;
  const bytes = Uint8Array.from(t, (c) => c.charCodeAt(0) & 0xff);
  for (const enc of ['utf-8', 'shift_jis']) {
    try {
      const d = new TextDecoder(enc, { fatal: true }).decode(bytes).replace(/\s+/g, ' ').trim();
      if (d && !/[\x00-\x1f]/.test(d)) return d;
    } catch {
      // encodage suivant
    }
  }
  return '';
}

/** Rôles proposés pour chaque piste. */
export function guessRoles(p: ParsedMidi): Map<number, TrackRole> {
  const roles = new Map<number, TrackRole>();
  // batterie, ou piste parasite : notes hors des 88 touches, ou presque aucune note par rapport au reste
  const total = p.tracks.reduce((s, t) => s + (t.percussion ? 0 : t.notes.length), 0);
  const junk = (t: MidiTrackInfo) => t.percussion || t.median < 21 || t.median > 108 || t.notes.length < Math.min(8, total * 0.01);
  const pitched = p.tracks.filter((t) => !junk(t));
  // la batterie est jouée par l'app avec l'accompagnement
  for (const t of p.tracks) roles.set(t.id, t.percussion ? 'acc' : junk(t) ? 'off' : 'acc');
  if (p.pianoScore) {
    // partition de piano : une piste par main, ou une seule piste pour les deux mains
    if (pitched.length === 1) roles.set(pitched[0].id, 'both');
    else {
      const [hi, lo] = [...pitched].sort((a, b) => b.median - a.median);
      roles.set(hi.id, 'R');
      roles.set(lo.id, 'L');
    }
    return roles;
  }
  const bass = [...pitched].sort((a, b) => b.bassScore - a.bassScore)[0];
  const melody = [...pitched].filter((t) => t !== bass || pitched.length === 1).sort((a, b) => b.melodyScore - a.melodyScore)[0];
  if (melody) {
    roles.set(melody.id, 'R');
    // une autre « mélodie » qui joue en même temps (harmonie à deux voix) : à la main droite aussi,
    // la voix du haut sera gardée
    for (const t of pitched) {
      if (t === melody || t === bass || t.doubleOf !== undefined || t.melodyScore < melody.melodyScore - 0.1) continue;
      const starts = new Set(melody.notes.map((n) => Math.round(n.time * 50)));
      const together = t.notes.filter((n) => starts.has(Math.round(n.time * 50))).length / t.notes.length;
      if (together >= 0.6) roles.set(t.id, 'R');
    }
  }
  if (bass && bass.bassScore > 0 && bass !== melody) roles.set(bass.id, 'L');
  return roles;
}

/** Ligne du haut (mélodie) ou du bas (basse) : une note à la fois. */
function line(notes: RawNote[], top: boolean): RawNote[] {
  const sorted = [...notes].sort((a, b) => a.time - b.time || (top ? b.midi - a.midi : a.midi - b.midi));
  const out: RawNote[] = [];
  for (const n of sorted) {
    const p = out[out.length - 1];
    if (p && Math.abs(p.time - n.time) < 0.02) continue; // même instant : on garde la plus haute / la plus basse
    out.push(n);
  }
  return out;
}

export interface MidiBuild {
  song: Song;
  playable: number;
  backing: number;
}

/** Construit le morceau : clavier (mains) + accompagnement automatique. */
export function buildMidiSong(
  p: ParsedMidi,
  roles: Map<number, TrackRole>,
  difficulty: MidiDifficulty,
  easyKey: boolean,
  title: string,
  accomp?: { style: AccompStyle; guide: boolean },
): MidiBuild {
  if (accomp) return buildMidiAccomp(p, roles, easyKey, title, accomp);
  const of = (r: TrackRole) => p.tracks.filter((t) => roles.get(t.id) === r && !t.percussion).flatMap((t) => t.notes);
  const right = of('R');
  const left = of('L');
  const both = of('both');
  const acc = of('acc');
  if (!right.length && !left.length && !both.length) throw new Error('Choisis au moins une piste pour la main droite ou la main gauche.');

  const all = [...right, ...left, ...both, ...acc].sort((a, b) => a.time - b.time);
  const melody = line([...right, ...both.filter((n) => n.midi >= 60)], true);
  const bass = line([...left, ...both.filter((n) => n.midi < 60)], false);
  const a = analyze(all, { vocals: melody.length ? melody : undefined, bass: bass.length ? bass : undefined }, { beats: p.beats, trusted: true });
  const toMusic = a.toMusic!;
  const warp = (n: RawNote) => {
    const t = toMusic(n.time);
    return { t, d: Math.max(0.05, toMusic(n.time + n.dur) - t) };
  };

  let notes: Note[];
  let shift = 0;
  // accompagnement : chaque piste garde son instrument (et la batterie)
  const trackOf = (r: TrackRole) => p.tracks.filter((t) => roles.get(t.id) === r);
  let backingTracks = trackOf('acc');
  if (difficulty === 'original') {
    // toutes les notes des pistes choisies, telles quelles (au plus 4 notes ensemble par main)
    const hand = (ns: RawNote[], h: 'R' | 'L'): Note[] => ns.map((n) => { const w = warp(n); return { midi: n.midi, time: w.t, dur: w.d, hand: h }; });
    notes = limitPolyphony([...hand(right, 'R'), ...hand(left, 'L'), ...splitHands(both).map((n) => {
      const w = warp(n);
      return { ...n, time: w.t, dur: w.d };
    })], 4);
  } else {
    const arr = arrangeSong(a, { difficulty, easyKey });
    notes = arr.notes;
    shift = arr.transpose;
    // en facile, la main gauche ne joue pas : la basse passe dans l'accompagnement
    if (difficulty === 'easy') backingTracks = [...backingTracks, ...trackOf('L')];
  }
  if (!notes.length) throw new Error("Aucune note jouable avec ces choix de pistes.");

  const tracks: BackingTrack[] = backingTracks.map((t) => ({
    name: t.percussion ? 'Batterie' : t.label.replace(/^[^·]*· /, ''),
    sound: t.percussion ? 'drums' : soundForProgram(t.program),
  }));
  // deux pistes du même nom : on les numérote pour les distinguer dans le menu
  const names = tracks.map((t) => t.name);
  tracks.forEach((t, i) => {
    if (names.filter((n) => n === names[i]).length > 1) t.name = `${names[i]} (${names.slice(0, i).filter((n) => n === names[i]).length + 1})`;
  });
  let backing: BackingNote[] = backingTracks.flatMap((t, tr) =>
    t.notes.map((n) => {
      const w = warp(n);
      return { midi: n.midi + (t.percussion ? 0 : shift), time: w.t, dur: w.d, vel: Math.round((n.amp ?? 0.7) * 100), tr };
    }),
  );
  // on démarre au premier temps de la mesure de la première note
  const bar = (60 / a.bpm) * p.beatsPerBar;
  const first = Math.min(notes[0].time, ...notes.map((n) => n.time));
  const barStart = Math.max(0, a.downbeat + Math.floor((first - a.downbeat + 0.02) / bar) * bar);
  notes = notes.map((n) => ({ ...n, time: n.time - barStart })).sort((x, y) => x.time - y.time || x.midi - y.midi);
  backing = backing
    .map((n) => ({ ...n, time: n.time - barStart }))
    .filter((n) => n.time + n.dur > 0)
    .map((n) => (n.time < 0 ? { ...n, dur: n.dur + n.time, time: 0 } : n))
    .sort((x, y) => x.time - y.time);

  const label = { original: 'original', easy: 'facile', medium: 'moyen', full: 'complet' }[difficulty];
  return {
    song: {
      id: `midi-${Date.now()}`,
      title,
      subtitle: `MIDI · ${label}${backing.length ? ' · avec accompagnement' : ''} · ${a.bpm} BPM`,
      level: estimateLevel(notes),
      bpm: a.bpm,
      beatsPerBar: p.beatsPerBar,
      notes,
      backing,
      ...(tracks.length ? { tracks } : {}),
      source: 'midi',
      createdAt: Date.now(),
    },
    playable: notes.length,
    backing: backing.length,
  };
}

/**
 * Accompagnement pour chanter : les accords sont lus dans les notes du fichier (fiables), puis
 * l'accompagnement est écrit dans le style choisi. La mélodie (pistes « main droite ») peut être
 * jouée doucement par l'app comme guide.
 */
function buildMidiAccomp(
  p: ParsedMidi,
  roles: Map<number, TrackRole>,
  easyKey: boolean,
  title: string,
  accomp: { style: AccompStyle; guide: boolean },
): MidiBuild {
  const used = p.tracks.filter((t) => !t.percussion && roles.get(t.id) !== 'off');
  const all = used.flatMap((t) => t.notes).sort((a, b) => a.time - b.time);
  if (!all.length) throw new Error('Aucune piste à analyser : garde au moins un instrument.');
  const melody = line(used.filter((t) => roles.get(t.id) === 'R' || roles.get(t.id) === 'both').flatMap((t) => t.notes), true);
  const a = analyze(all, { vocals: melody.length ? melody : undefined }, { beats: p.beats, trusted: true });
  const r = accompany(a, accomp.style, easyKey, accomp.guide && melody.length > 0, p.beatsPerBar);
  if (!r.notes.length) throw new Error("Impossible d'écrire un accompagnement pour ce fichier.");
  const bar = (60 / a.bpm) * (accomp.style === 'waltz' ? 3 : p.beatsPerBar);
  const first = r.notes[0].time;
  const barStart = Math.max(0, a.downbeat + Math.floor((first - a.downbeat + 0.02) / bar) * bar);
  const notes = r.notes.map((n) => ({ ...n, time: n.time - barStart }));
  const backing = r.backing.map((n) => ({ ...n, time: n.time - barStart })).filter((n) => n.time >= 0);
  const chords = r.chords.map((c) => ({ ...c, time: c.time - barStart })).filter((c) => c.time > -bar);
  const st = ACCOMP_STYLES.find((s) => s.id === accomp.style)!;
  return {
    song: {
      id: `midi-${Date.now()}`,
      title,
      subtitle: `MIDI · accompagnement ${st.label.toLowerCase()} · ${a.bpm} BPM`,
      level: ({ Débutant: 2, Élémentaire: 3, Intermédiaire: 4, Avancé: 5 } as Record<string, number>)[st.level] ?? 3,
      bpm: a.bpm,
      beatsPerBar: accomp.style === 'waltz' ? 3 : p.beatsPerBar,
      notes,
      ...(backing.length ? { backing } : {}),
      chords,
      source: 'midi',
      createdAt: Date.now(),
    },
    playable: notes.length,
    backing: backing.length,
  };
}
