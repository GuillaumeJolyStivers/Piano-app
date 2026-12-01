import { arrange, estimateLevel, estimateTempo, type Difficulty, type RawNote } from './arrange';
import type { Song } from './types';

export type Progress = (stage: string, pct: number) => void;

const SAMPLE_RATE = 22050; // fréquence attendue par Basic Pitch

async function decodeToMono22k(file: File): Promise<Float32Array> {
  const buf = await file.arrayBuffer();
  const ctx = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(buf);
  } catch {
    throw new Error("Impossible de lire ce fichier audio. Essaie un MP3, M4A ou WAV.");
  } finally {
    void ctx.close();
  }
  const length = Math.ceil(decoded.duration * SAMPLE_RATE);
  const off = new OfflineAudioContext(1, length, SAMPLE_RATE);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const rendered = await off.startRendering();
  return rendered.getChannelData(0);
}

/**
 * Convertit un fichier audio en chanson jouable :
 * 1. décodage + rééchantillonnage, 2. transcription (Basic Pitch, IA de Spotify),
 * 3. nettoyage + arrangement selon la difficulté.
 */
export async function convertAudio(
  file: File,
  title: string,
  difficulty: Difficulty,
  onProgress: Progress,
): Promise<Song> {
  onProgress('Lecture du fichier…', 0.02);
  const audio = await decodeToMono22k(file);
  const seconds = audio.length / SAMPLE_RATE;
  if (seconds > 8 * 60) throw new Error('Le morceau est trop long (8 minutes maximum).');

  onProgress("Chargement de l'IA de transcription…", 0.05);
  const { BasicPitch, outputToNotesPoly, noteFramesToTime } = await import('@spotify/basic-pitch');
  const modelUrl = new URL('basic-pitch/model.json', document.baseURI).href;
  const bp = new BasicPitch(modelUrl);

  const frames: number[][] = [];
  const onsets: number[][] = [];
  const contours: number[][] = [];
  await bp.evaluateModel(
    audio,
    (f, o, c) => {
      frames.push(...f);
      onsets.push(...o);
      contours.push(...c);
    },
    (p) => onProgress('Écoute du morceau et détection des notes…', 0.08 + p * 0.82),
  );

  onProgress('Création des pistes jouables…', 0.92);
  const events = noteFramesToTime(outputToNotesPoly(frames, onsets, 0.5, 0.3, 11, true));
  let raw: RawNote[] = events
    .filter((e) => e.pitchMidi >= 33 && e.pitchMidi <= 100)
    .map((e) => ({ midi: e.pitchMidi, time: e.startTimeSeconds, dur: e.durationSeconds, amp: e.amplitude }))
    .sort((a, b) => a.time - b.time);
  if (!raw.length) throw new Error("Aucune note n'a été détectée dans ce fichier.");

  // ignorer les notes très faibles (bruit, réverbération)
  const amps = raw.map((r) => r.amp ?? 0).sort((a, b) => a - b);
  const floor = amps[Math.floor(amps.length * 0.25)] * 0.9;
  raw = raw.filter((r) => (r.amp ?? 0) >= floor);

  const { bpm, offset } = estimateTempo(raw);
  const notes = arrange(raw, bpm, offset, difficulty);
  if (!notes.length) throw new Error("La conversion n'a pas donné de notes jouables.");

  const first = notes[0].time;
  for (const n of notes) n.time -= first;
  // on garde l'alignement sur la grille de mesure
  const beat = 60 / bpm;
  const shift = ((first - offset) / beat) % 1;
  const lead = shift > 0.01 ? shift * beat : 0;
  for (const n of notes) n.time += lead;

  onProgress('Terminé !', 1);
  const label = { easy: 'facile', medium: 'moyen', full: 'complet' }[difficulty];
  return {
    id: `audio-${Date.now()}`,
    title,
    subtitle: `Converti depuis l'audio · ${label} · ~${bpm} BPM`,
    level: estimateLevel(notes),
    bpm,
    beatsPerBar: 4,
    notes,
    source: 'audio',
    createdAt: Date.now(),
  };
}
