import { analyze, arrangeSong, keyName, lowAttacks, notesFromModel, stemSensitivity, type Analysis } from './analysis';
import { estimateLevel, type Difficulty, type RawNote } from './arrange';
import { accompany, ACCOMP_STYLES, type AccompStyle } from './accomp';
import type { Song } from './types';
import { beatSalience } from './beat-net';
import type { NetsResult } from './nets-config';
import { resample, toMono } from './resample';

export type Progress = (stage: string, pct: number) => void;

const SAMPLE_RATE = 22050; // fréquence attendue par Basic Pitch

async function decodeFile(file: File): Promise<AudioBuffer> {
  const buf = await file.arrayBuffer();
  // décodage à 44,1 kHz (fréquence de la plupart des MP3 et du modèle de séparation) : pas de
  // rééchantillonnage inutile ; le navigateur choisit sinon la fréquence de la carte son
  let ctx: AudioContext;
  try {
    ctx = new AudioContext({ sampleRate: 44100 });
  } catch {
    ctx = new AudioContext();
  }
  try {
    return await ctx.decodeAudioData(buf);
  } catch {
    throw new Error("Impossible de lire ce fichier audio. Essaie un MP3, M4A ou WAV.");
  } finally {
    void ctx.close();
  }
}

/** Mono, rééchantillonné proprement (voir resample.ts : pas l'interpolation linéaire du navigateur) */
function monoAt(buffer: AudioBuffer, rate: number): Float32Array {
  return resample(toMono(buffer), buffer.sampleRate, rate);
}

function monoTo22k(data: Float32Array, rate: number, target = SAMPLE_RATE): Float32Array {
  return resample(data, rate, target);
}

/** Temps et accords par les petits réseaux (facultatif : ce qui échoue revient à null) */
async function netsOf(audio: Float32Array, onProgress: Progress, from: number, to: number): Promise<NetsResult> {
  const { runNets } = await import('./nets');
  return runNets(audio, (p) =>
    onProgress(p < 0.4 ? 'Repérage des temps de la musique…' : 'Reconnaissance des accords…', from + p * (to - from)),
  );
}

interface ModelOutput {
  frames: number[][];
  onsets: number[][];
}

export interface AudioAnalysis extends ModelOutput {
  sensitivity: number;
  analysis: Analysis;
  /** Sorties de l'IA pour les pistes séparées (chant, basse), si la séparation a été faite */
  stems?: { vocals: ModelOutput; bass: ModelOutput; voice?: RawNote[] };
  /** Sorties des réseaux des temps et des accords (null : indisponible, on se rabat sur les notes) */
  nets?: NetsResult;
  /** Attaques dans le grave (grosse caisse, basse) toutes les 10 ms : rythme de la main gauche */
  low?: Float32Array;
  /** Attaques de la piste basse séparée toutes les 10 ms : basse à contretemps */
  bassLow?: Float32Array;
}

/**
 * Étape lente, faite une seule fois : décodage, séparation des instruments (facultative),
 * transcription par l'IA et analyse musicale. Le résultat permet ensuite de réarranger
 * instantanément.
 */
export async function analyzeAudio(file: File, onProgress: Progress, separateStems = false): Promise<AudioAnalysis> {
  onProgress('Lecture du fichier…', 0.01);
  const decoded = await decodeFile(file);
  if (decoded.duration > 8 * 60) throw new Error('Le morceau est trop long (8 minutes maximum).');
  const { transcribe } = await import('./transcribe');
  const listen = (from: number, to: number, label: string) => (p: number, slow: boolean) =>
    onProgress(slow ? `${label} (mode de secours, plus lent)…` : `${label}…`, from + p * (to - from));

  if (!separateStems) {
    const audio = monoAt(decoded, SAMPLE_RATE);
    onProgress("Chargement de l'IA de transcription…", 0.05);
    const out = await transcribe(audio, listen(0.08, 0.88, 'Écoute du morceau et détection des notes'));
    console.info(`Transcription terminée (calcul : ${out.backend})`);
    const nets = await netsOf(audio, onProgress, 0.88, 0.97);
    onProgress('Analyse musicale (tonalité, accords, mélodie)…', 0.98);
    const result = reanalyze({ frames: out.frames, onsets: out.onsets, nets, low: lowAttacks(audio, SAMPLE_RATE) }, 0.5);
    onProgress('Terminé !', 1);
    return result;
  }

  // --- Séparation des instruments
  const { separate, SEPARATION_RATE, isModelCached, releaseSeparator } = await import('./separate');
  const cached = await isModelCached();
  const sepFrom = cached ? 0.04 : 0.3;
  const chan = (c: number) => resample(decoded.getChannelData(Math.min(c, decoded.numberOfChannels - 1)), decoded.sampleRate, SEPARATION_RATE);
  const left = chan(0);
  const right = chan(1);
  const stems = await separate(left, right, (stage, p, detail) => {
    if (stage === 'download') onProgress(`Téléchargement du modèle de séparation (une seule fois) : ${detail}`, 0.02 + p * 0.27);
    else if (stage === 'load') onProgress('Préparation du modèle de séparation…', sepFrom - 0.01);
    else onProgress(`Séparation des instruments : segment ${detail}…`, sepFrom + p * (0.7 - sepFrom));
  });
  console.info(`Séparation terminée (calcul : ${stems.device})`);
  // modèle de séparation libéré tout de suite (il est sur le disque, rechargé en quelques secondes à la
  // prochaine conversion) : la mémoire va aux étapes suivantes (chant, GAME), utile sur un Mac de 8 Go
  await releaseSeparator();

  // mélange sans batterie, pour la tonalité, le tempo et les accords
  const noDrums = new Float32Array(stems.vocals.length);
  for (let i = 0; i < noDrums.length; i++) noDrums[i] = stems.vocals[i] + stems.bass[i] + stems.other[i];
  // batterie = mélange − (chant + basse + autres) : ses attaques graves sont celles de la grosse caisse,
  // plus nettes que dans le mélange où la basse attaque aussi entre les temps
  const drums = new Float32Array(noDrums.length);
  for (let i = 0; i < drums.length; i++) drums[i] = (left[i] + right[i]) / 2 - noDrums[i];
  const low = lowAttacks(drums, SEPARATION_RATE);
  const bassLow = lowAttacks(stems.bass, SEPARATION_RATE, 300);
  // voix isolée plus finement (Kim_Vocal_2), pour transcrire le chant ; à défaut, celle de HTDemucs
  const { runMdxVocals } = await import('./mdx');
  const fineVocals = await runMdxVocals(left, right, (p) => onProgress('Isolation fine du chant…', 0.7 + p * 0.06));
  const mix = await transcribe(monoTo22k(noDrums, SEPARATION_RATE), listen(0.76, 0.82, 'Détection des notes (tous les instruments sauf la batterie)'));
  const vocals = await transcribe(monoTo22k(stems.vocals, SEPARATION_RATE), listen(0.82, 0.87, 'Détection de la mélodie chantée'));
  const bass = await transcribe(monoTo22k(stems.bass, SEPARATION_RATE), listen(0.87, 0.91, 'Détection de la ligne de basse'));
  // mélodie chantée : GAME (notes chantées directement, plus complètes) ; à défaut, suivi de la voix
  // SwiftF0 puis découpage en notes
  const { runGame } = await import('./game-voice');
  let voice = (await runGame(fineVocals ?? stems.vocals, (p) => onProgress('Transcription du chant (GAME)…', 0.91 + p * 0.02))) ?? undefined;
  if (!voice) {
    const { trackVoice, voiceNotes } = await import('./voice');
    const track = await trackVoice(monoTo22k(stems.vocals, SEPARATION_RATE, 16000), (p) =>
      onProgress('Suivi de la voix (mélodie chantée)…', 0.91 + p * 0.02),
    );
    voice = track ? voiceNotes(track) : undefined;
  }
  const nets = await netsOf(monoAt(decoded, SAMPLE_RATE), onProgress, 0.93, 0.98);
  onProgress('Analyse musicale (tonalité, accords, mélodie)…', 0.97);
  const result = reanalyze(
    {
      frames: mix.frames,
      onsets: mix.onsets,
      stems: { vocals: { frames: vocals.frames, onsets: vocals.onsets }, bass: { frames: bass.frames, onsets: bass.onsets }, voice },
      nets,
      low,
      bassLow,
    },
    0.5,
  );
  onProgress('Terminé !', 1);
  return result;
}

/** Relance l'analyse avec une autre sensibilité (rapide : l'IA n'est pas relancée). */
export function reanalyze(a: Pick<AudioAnalysis, 'frames' | 'onsets' | 'stems' | 'nets' | 'low' | 'bassLow'>, sensitivity: number): AudioAnalysis {
  const raw = notesFromModel(a.frames, a.onsets, sensitivity);
  if (!raw.length) throw new Error("Aucune note n'a été détectée dans ce fichier.");
  const stems = a.stems
    ? {
        vocals: notesFromModel(a.stems.vocals.frames, a.stems.vocals.onsets, stemSensitivity(sensitivity, 'vocals')),
        bass: notesFromModel(a.stems.bass.frames, a.stems.bass.onsets, stemSensitivity(sensitivity, 'bass')),
        voice: a.stems.voice,
      }
    : {};
  const analysis = analyze(raw, stems, {
    chordLogits: a.nets?.chordLogits ?? undefined,
    flux: a.nets?.beatLogits ? beatSalience(a.nets.beatLogits) : undefined,
    downbeat: a.nets?.downLogits ?? undefined,
    low: a.low,
    bassLow: a.bassLow,
  });
  return { frames: a.frames, onsets: a.onsets, stems: a.stems, nets: a.nets, low: a.low, bassLow: a.bassLow, sensitivity, analysis };
}

/** Étape instantanée : arrangement jouable selon les choix, recalé sur les mesures. */
/** Accompagnement : style choisi et mélodie guide (jouée par l'app pour chanter dessus) */
export interface AccompChoice {
  style: AccompStyle;
  guide: boolean;
}

export function songFromAnalysis(
  a: Analysis,
  title: string,
  difficulty: Difficulty,
  easyKey: boolean,
  accomp?: AccompChoice,
  offbeat = false,
): Song {
  let notes;
  let transpose;
  let backing: Song['backing'] = [];
  let chords: Song['chords'];
  if (accomp) {
    const r = accompany(a, accomp.style, easyKey, accomp.guide, a.beatsPerBar);
    ({ notes, transpose, backing, chords } = r);
  } else {
    ({ notes, transpose } = arrangeSong(a, { difficulty, easyKey, offbeat }));
  }
  if (!notes.length) throw new Error("La conversion n'a pas donné de notes jouables.");
  // on démarre au premier temps de la mesure de la première note
  const bar = (60 / a.bpm) * (accomp?.style === 'waltz' ? 3 : 4);
  const first = notes[0].time;
  const barStart = a.downbeat + Math.floor((first - a.downbeat + 0.02) / bar) * bar;
  for (const n of notes) n.time = Math.max(0, n.time - barStart);
  backing = (backing ?? []).map((n) => ({ ...n, time: n.time - barStart })).filter((n) => n.time >= 0);
  chords = chords?.map((c) => ({ ...c, time: c.time - barStart })).filter((c) => c.time > -bar);
  // notes entendues (mélange et voix) : propositions de correction dans l'éditeur
  const heard = [...a.raw, ...(a.melodySrc ?? [])]
    .filter((n) => n.time - barStart >= 0 && n.dur >= 0.05 && n.midi >= 36 && n.midi <= 96)
    .map((n) => ({ midi: n.midi + (transpose ?? 0), time: +(n.time - barStart).toFixed(3), dur: +n.dur.toFixed(3) }));

  const label = accomp
    ? `accompagnement ${ACCOMP_STYLES.find((s) => s.id === accomp.style)?.label.toLowerCase()}`
    : { easy: 'facile', medium: 'moyen', full: 'complet' }[difficulty];
  const keyTxt = transpose ? `${keyName(a.key)} → ${keyName(a.key, transpose)}` : keyName(a.key);
  return {
    id: `audio-${Date.now()}`,
    title,
    subtitle: `Converti · ${label} · ${keyTxt} · ${a.bpm} BPM`,
    // pour un accompagnement, le niveau dépend du style (il y a forcément beaucoup d'accords)
    level: accomp
      ? ({ Débutant: 2, Élémentaire: 3, Intermédiaire: 4, Avancé: 5 } as Record<string, number>)[ACCOMP_STYLES.find((s) => s.id === accomp.style)!.level] ?? 3
      : estimateLevel(notes),
    bpm: a.bpm,
    beatsPerBar: accomp?.style === 'waltz' ? 3 : a.beatsPerBar,
    notes,
    ...(backing.length ? { backing } : {}),
    ...(chords?.length ? { chords } : {}),
    ...(heard.length ? { heard } : {}),
    source: 'audio',
    createdAt: Date.now(),
  };
}
