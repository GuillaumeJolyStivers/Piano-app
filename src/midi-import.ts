import { Midi } from '@tonejs/midi';
import { estimateLevel, limitPolyphony, splitHands, type RawNote } from './arrange';
import type { Note, Song } from './types';

export async function importMidiFile(file: File): Promise<Song> {
  const midi = new Midi(await file.arrayBuffer());
  const tracks = midi.tracks.filter((t) => t.notes.length > 0 && !t.instrument.percussion);
  if (!tracks.length) throw new Error('Ce fichier MIDI ne contient aucune note jouable.');

  const toRaw = (t: (typeof tracks)[number]): RawNote[] =>
    t.notes.map((n) => ({ midi: n.midi, time: n.time, dur: n.duration, amp: n.velocity }));

  let notes: Note[];
  // Cas typique d'une partition de piano : 2 pistes (main droite / main gauche)
  if (tracks.length === 2) {
    const avg = (t: (typeof tracks)[number]) => t.notes.reduce((s, n) => s + n.midi, 0) / t.notes.length;
    const [hiT, loT] = avg(tracks[0]) >= avg(tracks[1]) ? [tracks[0], tracks[1]] : [tracks[1], tracks[0]];
    notes = [
      ...toRaw(hiT).map((n) => ({ midi: n.midi, time: n.time, dur: n.dur, hand: 'R' as const })),
      ...toRaw(loT).map((n) => ({ midi: n.midi, time: n.time, dur: n.dur, hand: 'L' as const })),
    ];
    notes = limitPolyphony(notes, 4);
  } else {
    notes = splitHands(tracks.flatMap(toRaw));
  }
  notes.sort((a, b) => a.time - b.time || a.midi - b.midi);

  // On démarre à la première note
  const first = notes[0]?.time ?? 0;
  for (const n of notes) n.time -= first;

  const bpm = Math.round(midi.header.tempos[0]?.bpm ?? 120);
  const ts = midi.header.timeSignatures[0]?.timeSignature ?? [4, 4];
  const title = (midi.name || file.name.replace(/\.(mid|midi)$/i, '')).trim() || 'Morceau MIDI';

  return {
    id: `midi-${Date.now()}`,
    title,
    subtitle: 'Importé depuis un fichier MIDI',
    level: estimateLevel(notes),
    bpm,
    beatsPerBar: ts[0] || 4,
    notes,
    source: 'midi',
    createdAt: Date.now(),
  };
}
