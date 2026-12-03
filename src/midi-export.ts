/**
 * Export d'un morceau en fichier MIDI (.mid) : main droite, main gauche et pistes d'accompagnement
 * (avec leur instrument General MIDI, la batterie sur le canal 10). Lisible par GarageBand,
 * MuseScore, un piano numérique…
 */
import { Midi } from '@tonejs/midi';
import { customPatch, type TrackSound } from './synth';
import { FACTORY } from './factory-sounds';
import type { Song } from './types';

/** Instrument General MIDI le plus proche de chaque sonorité de l'app */
const PROGRAM: Partial<Record<Exclude<TrackSound, 'drums'>, number>> = {
  grand: 0, snes: 0, epiano: 4, harpsichord: 6, guitar: 24, harp: 46, musicbox: 10, marimba: 12,
  strings: 48, flute: 73, organ: 16, lead: 81, pad: 89, retro: 80, opn26k: 81, opna86: 81, bass: 33, brass: 61,
  supersaw: 81, synthbrass: 62, polysynth: 50, darkpad: 95, pluck80: 81, synthbass: 38, fmbell: 98,
  c64: 80, beeper: 80, atarist: 80, gameboy: 80, adlib: 80, amiga: 50, msx: 80,
};

/** Instrument General MIDI d'une sonorité (sons créés : d'après leurs réglages) */
function programOf(sound: Exclude<TrackSound, 'drums'>): number {
  if (sound.startsWith('c:f-')) {
    const f = FACTORY.find((x) => `c:f-${x.key}` === sound);
    if (f) return f.gm;
  }
  if (sound.startsWith('c:')) {
    const p = customPatch(sound);
    if (!p) return 0;
    if (p.fm > 1.5) return 98; // cloches, cristal
    if (p.attack > 0.3) return 89; // nappe
    if (p.sub > 0.3 || p.oct1 < 0) return 38; // basse synthé
    return p.wave1 === 'square' || p.wave1.startsWith('pulse') ? 80 : 81; // leads carré / dent de scie
  }
  return PROGRAM[sound] ?? 0;
}

export function songToMidi(song: Song): Uint8Array {
  const midi = new Midi();
  midi.name = song.title;
  midi.header.setTempo(song.bpm);
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: [song.beatsPerBar || 4, 4] });
  midi.header.update();
  let channel = 0;
  const nextChannel = () => {
    const c = channel++;
    return c === 9 ? channel++ : c; // le canal 10 (indice 9) est réservé à la batterie
  };
  for (const [hand, name] of [['R', 'Main droite'], ['L', 'Main gauche']] as const) {
    const notes = song.notes.filter((n) => n.hand === hand);
    if (!notes.length) continue;
    const t = midi.addTrack();
    t.name = name;
    t.channel = nextChannel();
    t.instrument.number = song.sound ? programOf(song.sound) : 0;
    for (const n of notes) t.addNote({ midi: n.midi, time: n.time, duration: Math.max(0.03, n.dur), velocity: 0.8 });
  }
  const backing = song.backing ?? [];
  if (backing.length) {
    const tracks = song.tracks?.length ? song.tracks : [{ name: 'Accompagnement', sound: 'grand' as TrackSound }];
    tracks.forEach((info, i) => {
      const notes = backing.filter((b) => (song.tracks?.length ? b.tr === i : true));
      if (!notes.length) return;
      const t = midi.addTrack();
      t.name = info.name;
      if (info.sound === 'drums') {
        t.channel = 9;
      } else {
        t.channel = nextChannel();
        t.instrument.number = info.sound ? programOf(info.sound) : 0;
      }
      for (const n of notes) t.addNote({ midi: n.midi, time: n.time, duration: Math.max(0.03, n.dur), velocity: Math.min(1, (n.vel ?? 70) / 127) });
    });
  }
  return midi.toArray();
}

/** Télécharge le morceau en .mid */
export function downloadMidi(song: Song) {
  const blob = new Blob([songToMidi(song).slice().buffer as ArrayBuffer], { type: 'audio/midi' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${song.title.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'morceau'}.mid`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
