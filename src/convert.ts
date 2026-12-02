import { analyze, arrangeSong, keyName, notesFromModel, type Analysis } from './analysis';
import { estimateLevel, type Difficulty } from './arrange';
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

export interface AudioAnalysis {
  frames: number[][];
  onsets: number[][];
  sensitivity: number;
  analysis: Analysis;
}

/**
 * Étape lente, faite une seule fois : décodage + transcription par l'IA + analyse musicale
 * (tonalité, tempo, accords). Le résultat permet ensuite de réarranger instantanément.
 */
export async function analyzeAudio(file: File, onProgress: Progress): Promise<AudioAnalysis> {
  onProgress('Lecture du fichier…', 0.02);
  const audio = await decodeToMono22k(file);
  const seconds = audio.length / SAMPLE_RATE;
  if (seconds > 8 * 60) throw new Error('Le morceau est trop long (8 minutes maximum).');

  onProgress("Chargement de l'IA de transcription…", 0.05);
  const { transcribe } = await import('./transcribe');
  const { frames, onsets, backend } = await transcribe(audio, (p, slow) =>
    onProgress(
      slow
        ? 'Détection des notes (mode de secours sur le processeur, plus lent)…'
        : 'Écoute du morceau et détection des notes…',
      0.08 + p * 0.85,
    ),
  );
  console.info(`Transcription terminée (calcul : ${backend})`);
  onProgress('Analyse musicale (tonalité, accords, mélodie)…', 0.95);
  const result = reanalyze({ frames, onsets, sensitivity: 0.5 } as AudioAnalysis, 0.5);
  onProgress('Terminé !', 1);
  return result;
}

/** Relance l'analyse avec une autre sensibilité (rapide : l'IA n'est pas relancée). */
export function reanalyze(a: Pick<AudioAnalysis, 'frames' | 'onsets'>, sensitivity: number): AudioAnalysis {
  const raw = notesFromModel(a.frames, a.onsets, sensitivity);
  if (!raw.length) throw new Error("Aucune note n'a été détectée dans ce fichier.");
  return { frames: a.frames, onsets: a.onsets, sensitivity, analysis: analyze(raw) };
}

/** Étape instantanée : arrangement jouable selon les choix, recalé sur les mesures. */
export function songFromAnalysis(
  a: Analysis,
  title: string,
  difficulty: Difficulty,
  easyKey: boolean,
): Song {
  const { notes, transpose } = arrangeSong(a, { difficulty, easyKey });
  if (!notes.length) throw new Error("La conversion n'a pas donné de notes jouables.");
  // on démarre au premier temps de la mesure de la première note
  const bar = (60 / a.bpm) * 4;
  const first = notes[0].time;
  const barStart = a.downbeat + Math.floor((first - a.downbeat + 0.02) / bar) * bar;
  for (const n of notes) n.time = Math.max(0, n.time - barStart);

  const label = { easy: 'facile', medium: 'moyen', full: 'complet' }[difficulty];
  const keyTxt = transpose ? `${keyName(a.key)} → ${keyName(a.key, transpose)}` : keyName(a.key);
  return {
    id: `audio-${Date.now()}`,
    title,
    subtitle: `Converti · ${label} · ${keyTxt} · ${a.bpm} BPM`,
    level: estimateLevel(notes),
    bpm: a.bpm,
    beatsPerBar: 4,
    notes,
    source: 'audio',
    createdAt: Date.now(),
  };
}
