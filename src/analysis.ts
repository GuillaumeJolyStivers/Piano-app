/**
 * Analyse musicale d'une transcription audio, puis arrangement jouable pour le piano.
 * Module pur (sans navigateur) pour pouvoir être testé et mesuré.
 *
 * Étapes :
 * 1. notes brutes de l'IA → nettoyage (harmoniques fantômes, notes trop faibles)
 * 2. tempo et grille de temps
 * 3. tonalité (profils de Krumhansl-Schmuckler)
 * 4. accords, deux temps par deux temps, lissés
 * 5. mélodie suivie de façon continue (programmation dynamique)
 * 6. arrangement selon la difficulté, avec transposition facultative dans une tonalité facile
 */
import { chordsFromLogits } from './chord-net';
import { noteFramesToTime, outputToNotesPoly } from '@spotify/basic-pitch/esm/toMidi.js';
import { nearestBass, placeOctaves, simplifyRhythm, unifyRepeats } from './arranger';
import type { Difficulty, RawNote } from './arrange';
import { averageBpm, estimateTempo, makeWarp, trackBeats } from './tempo';
import type { Hand, Note } from './types';
import { melodyFeatures, melodyProb, type MelodyModel } from './melody-features';

const FR = ['Do', 'Do#', 'Ré', 'Mib', 'Mi', 'Fa', 'Fa#', 'Sol', 'Lab', 'La', 'Sib', 'Si'];

export interface Key {
  tonic: number; // classe de hauteur 0..11
  minor: boolean;
  confidence: number; // 0..1
}

export type ChordQuality = 'maj' | 'min' | '7' | 'm7' | 'maj7' | '5';

export interface Chord {
  root: number;
  minor: boolean;
  quality?: ChordQuality;
  start: number; // secondes
  end: number;
}

export interface Analysis {
  raw: RawNote[];
  bpm: number;
  offset: number;
  key: Key;
  chords: Chord[];
  duration: number;
  /** Instant d'un premier temps de mesure (les mesures sont tous les beatsPerBar temps à partir d'ici) */
  downbeat: number;
  /** Temps par mesure (détecté : 4, 3, 2, 6…) */
  beatsPerBar: number;
  /** Scores du détecteur de mesure (banc d'essai) */
  meterScores?: Record<string, number>;
  /** Retour du temps musical (régulier) au temps de l'enregistrement */
  toAudio?: (t: number) => number;
  /** Passage du temps de l'enregistrement au temps musical régulier */
  toMusic?: (t: number) => number;
  /** Notes exactes (MIDI) : mélodie et basse prises telles quelles */
  trusted?: boolean;
  /** Mélodie et basse venant de pistes séparées (séparation des instruments), si disponibles */
  melodySrc?: RawNote[];
  bassSrc?: RawNote[];
  /** Part de la piste basse séparée par rapport au mélange (seuil de confiance, banc d'essai) */
  bassShare?: number;
  /** Force de l'attaque dans le grave (grosse caisse, basse) autour d'un instant musical (≈ 1 pour une attaque franche) */
  lowAt?: (t: number) => number;
  /** Force de l'attaque de la piste basse séparée autour d'un instant musical (basse à contretemps) */
  bassAt?: (t: number) => number;
}

export interface ArrangeOptions {
  difficulty: Difficulty;
  easyKey: boolean;
  /** Complet : basse à contretemps (fondamentale sur le temps, octave entre les temps) là où la basse du morceau attaque régulièrement entre les temps */
  offbeat?: boolean;
}

export interface Arrangement {
  notes: Note[];
  transpose: number;
}

export const keyName = (k: Key, shift = 0) => `${FR[(k.tonic + shift + 120) % 12]} ${k.minor ? 'mineur' : 'majeur'}`;
const QUALITY_SUFFIX: Record<string, string> = { maj: '', min: 'm', '7': '7', m7: 'm7', maj7: 'maj7', '5': '5' };
export const chordName = (c: { root: number; minor: boolean; quality?: string }) =>
  `${FR[(c.root + 120) % 12]}${c.quality ? QUALITY_SUFFIX[c.quality] ?? '' : c.minor ? 'm' : ''}`;

// ---------------------------------------------------------------------------
// 1. Notes brutes
// ---------------------------------------------------------------------------

/** Sortie du modèle → notes, avec un seuil réglable (sensibilité). */
export function notesFromModel(frames: number[][], onsets: number[][], sensitivity = 0.5): RawNote[] {
  // sensibilité 0 = strict (peu de notes), 1 = sensible (beaucoup de notes)
  const onsetThresh = 0.65 - sensitivity * 0.3;
  const frameThresh = 0.4 - sensitivity * 0.15;
  const evs = outputToNotesPoly(frames, onsets, onsetThresh, frameThresh, 11, true);
  const timed = noteFramesToTime(evs);
  // force d'attaque lue directement à la trame de début (pas de conversion temps → trame)
  const attack = (frame: number, midi: number) => {
    let o = 0;
    for (let k = -2; k <= 2; k++) o = Math.max(o, onsets[frame + k]?.[midi - 21] ?? 0);
    return o;
  };
  return timed
    .map((e, i) => ({
      midi: e.pitchMidi,
      time: e.startTimeSeconds,
      dur: e.durationSeconds,
      amp: e.amplitude,
      onset: attack(evs[i].startFrame, e.pitchMidi),
    }))
    .filter((e) => e.midi >= 28 && e.midi <= 100)
    .sort((a, b) => a.time - b.time || a.midi - b.midi);
}

/**
 * Retire les harmoniques « fantômes » : l'IA entend souvent l'octave (ou la quinte de l'octave)
 * au-dessus d'une note forte. Une note est retirée si une note plus grave d'une octave, d'une
 * douzième ou de deux octaves démarre en même temps et est au moins aussi forte.
 */
/** Réglages du nettoyage des notes brutes (ajustés au banc de test) */
export const CLEAN = { ghostOct: 0.85, ghostOther: 0.7, mergeOnset: 0.78, mergeGap: 0.035, quiet: 0.2 };

export function removeGhosts(raw: RawNote[]): RawNote[] {
  const sorted = [...raw].sort((a, b) => a.time - b.time);
  const ghost = new Set<RawNote>();
  for (let i = 0; i < sorted.length; i++) {
    const n = sorted[i];
    for (let j = i - 1; j >= 0 && n.time - sorted[j].time < 0.07; j--) check(n, sorted[j]);
    for (let j = i + 1; j < sorted.length && sorted[j].time - n.time < 0.07; j++) check(n, sorted[j]);
  }
  function check(n: RawNote, m: RawNote) {
    const d = n.midi - m.midi;
    // une harmonique est nettement plus faible que sa fondamentale
    const ratio = d === 12 ? CLEAN.ghostOct : CLEAN.ghostOther;
    if ((d === 12 || d === 19 || d === 24) && (n.amp ?? 1) < (m.amp ?? 1) * ratio && m.dur >= n.dur * 0.5) ghost.add(n);
  }
  return sorted.filter((n) => !ghost.has(n));
}

/**
 * Recolle les fragments d'une même note : avec du vibrato (voix, violon…), l'IA coupe souvent une
 * note tenue en plusieurs morceaux qui se touchent. Deux morceaux de même hauteur sans silence
 * entre eux, et sans nouvelle attaque plus forte, redeviennent une seule note.
 */
export function mergeFragments(raw: RawNote[]): RawNote[] {
  const byPitch = new Map<number, RawNote[]>();
  for (const n of raw) {
    const l = byPitch.get(n.midi) ?? [];
    l.push({ ...n });
    byPitch.set(n.midi, l);
  }
  const out: RawNote[] = [];
  for (const list of byPitch.values()) {
    list.sort((a, b) => a.time - b.time);
    let cur = list[0];
    for (let i = 1; i < list.length; i++) {
      const n = list[i];
      const gap = n.time - (cur.time + cur.dur);
      // attaque faible = suite de la même note ; attaque forte = note rejouée
      const weakAttack = n.onset !== undefined ? n.onset < CLEAN.mergeOnset : (n.amp ?? 1) <= (cur.amp ?? 1) * 1.08;
      if (gap < CLEAN.mergeGap && weakAttack) {
        cur.dur = Math.max(cur.dur, n.time + n.dur - cur.time);
        cur.amp = Math.max(cur.amp ?? 1, n.amp ?? 1);
      } else {
        out.push(cur);
        cur = n;
      }
    }
    out.push(cur);
  }
  return out.sort((a, b) => a.time - b.time || a.midi - b.midi);
}

export function dropQuiet(raw: RawNote[]): RawNote[] {
  if (raw.length < 10) return raw;
  const amps = raw.map((r) => r.amp ?? 0).sort((a, b) => a - b);
  const floor = amps[Math.floor(amps.length * CLEAN.quiet)] * 0.9;
  return raw.filter((r) => (r.amp ?? 0) >= floor && r.dur >= 0.06);
}

// ---------------------------------------------------------------------------
// 3. Tonalité
// ---------------------------------------------------------------------------

const KS_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KS_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function chroma(notes: RawNote[], weightBass = false): number[] {
  const c = new Array(12).fill(0);
  for (const n of notes) {
    const w = Math.min(n.dur, 2) * (n.amp ?? 1) * (weightBass && n.midi < 55 ? 1.5 : 1);
    c[((n.midi % 12) + 12) % 12] += w;
  }
  return c;
}

function pearson(a: number[], b: number[]): number {
  const ma = a.reduce((s, x) => s + x, 0) / a.length;
  const mb = b.reduce((s, x) => s + x, 0) / b.length;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

export function detectKey(notes: RawNote[]): Key {
  const c = chroma(notes, true);
  let best: Key = { tonic: 0, minor: false, confidence: 0 };
  let bestR = -2;
  let second = -2;
  for (let t = 0; t < 12; t++) {
    for (const minor of [false, true]) {
      const prof = minor ? KS_MINOR : KS_MAJOR;
      const rot = c.map((_, i) => c[(i + t) % 12]);
      const r = pearson(rot, prof);
      if (r > bestR) { second = bestR; bestR = r; best = { tonic: t, minor, confidence: 0 }; }
      else if (r > second) second = r;
    }
  }
  best.confidence = Math.max(0, Math.min(1, (bestR - Math.max(0, second)) * 4 + bestR * 0.5));
  return best;
}

export function scaleOf(k: Key): Set<number> {
  const steps = k.minor ? [0, 2, 3, 5, 7, 8, 10, 11] : [0, 2, 4, 5, 7, 9, 11];
  return new Set(steps.map((s) => (k.tonic + s) % 12));
}

/** Accords diatoniques (sur lesquels on penche légèrement en cas d'hésitation). */
function diatonic(k: Key): { root: number; minor: boolean }[] {
  const t = k.tonic;
  const list: [number, boolean][] = k.minor
    ? [[0, true], [3, false], [5, true], [7, true], [7, false], [8, false], [10, false]]
    : [[0, false], [2, true], [4, true], [5, false], [7, false], [9, true]];
  return list.map(([s, minor]) => ({ root: (t + s) % 12, minor }));
}

// ---------------------------------------------------------------------------
// 4. Accords
// ---------------------------------------------------------------------------

/**
 * Réglages de la détection d'accords, choisis en comparant aux accords de vrais morceaux (MIDI) :
 * la basse pèse fort (en pop, elle joue presque toujours la fondamentale), les accords de septième
 * et sans tierce sont reconnus, mais un accord simple est préféré à score égal.
 */
/** Choix de la note de basse (main gauche) sans piste de basse séparée */
/**
 * Réglages de la basse : poids de la fondamentale (repli sur les accords), part du début du créneau où
 * l'on mesure la présence d'une note de la piste basse, part minimale de la piste basse (par rapport au
 * mélange) pour s'en servir, ligne de basse rendue monophonique (1) ou non (0), force du candidat
 * « fondamentale de l'accord » face aux notes de la piste basse (0 : jamais préféré), durée (en temps)
 * du début de partie de mesure où le repli sur les accords écoute les notes graves, notes du mélange
 * sous cette hauteur prises comme piste de basse quand il n'y en a pas (0 : non).
 */
export const BASS = { rootW: 1.3, early: 0.5, share: 0.25, mono: 0, prior: 0, fbWin: 99, mixLow: 0, pulse: 1, pulseThr: 0.35, pulseWin: 4, pulseRec: 0.5, pulseAlone: 0.8, offThr: 0.35, offRec: 0.65, offMin: 0.17 };

/**
 * Attaques dans le grave (grosse caisse, basse) : montée de l'énergie sous 150 Hz, toutes les 10 ms,
 * ramenée à ≈ 1 pour une attaque franche. Sert à donner à la main gauche le rythme du morceau
 * (une note répétée est rejouée sur chaque coup au lieu d'être tenue).
 */
export function lowAttacks(audio: Float32Array, sampleRate: number, cutoff = 150): Float32Array {
  // passe-bas du 4e ordre (deux biquads de Butterworth à 150 Hz)
  const w = (2 * Math.PI * cutoff) / sampleRate;
  const al = Math.sin(w) / (2 * Math.SQRT1_2);
  const cw = Math.cos(w);
  const a0 = 1 + al;
  const b0 = (1 - cw) / 2 / a0, b1 = (1 - cw) / a0, a1 = (-2 * cw) / a0, a2 = (1 - al) / a0;
  const hop = Math.round(sampleRate * 0.01);
  const nFr = Math.floor(audio.length / hop);
  const lev = new Float32Array(nFr);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, u1 = 0, u2 = 0, z1 = 0, z2 = 0;
  for (let f = 0; f < nFr; f++) {
    let e = 0;
    for (let i = f * hop; i < (f + 1) * hop; i++) {
      const x = audio[i];
      const y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      const z = b0 * y + b1 * u1 + b0 * u2 - a1 * z1 - a2 * z2;
      u2 = u1; u1 = y; z2 = z1; z1 = z;
      e += z * z;
    }
    lev[f] = Math.log10(e / hop + 1e-9);
  }
  // montée sur 20 ms (une attaque de grosse caisse dure quelques trames)
  const out = new Float32Array(nFr);
  for (let f = 2; f < nFr; f++) out[f] = Math.max(0, lev[f] - lev[f - 2]);
  const sorted = Array.from(out).filter((v) => v > 0).sort((p, q) => p - q);
  const ref = sorted[Math.floor(sorted.length * 0.995)] || 1;
  for (let f = 0; f < nFr; f++) out[f] /= ref;
  return out;
}

/**
 * Une basse ne joue qu'une note à la fois : l'IA, elle, entend souvent en plus les harmoniques de la
 * note (octave, octave + quinte, deux octaves au-dessus) et les donne comme des notes. Une note qui sonne
 * en même temps qu'une note plus grave dont elle est une harmonique est fondue dans celle-ci (qui garde
 * la force la plus grande) ; deux notes sans ce lien se partagent le temps : la plus récente coupe
 * l'autre, sauf si elle est nettement plus faible et brève (elle est alors retirée).
 */
export function monoBass(notes: RawNote[]): RawNote[] {
  const s = [...notes].sort((a, b) => a.time - b.time || a.midi - b.midi).map((n) => ({ ...n }));
  const gone = new Set<RawNote>();
  const overlap = (a: RawNote, b: RawNote) => Math.min(a.time + a.dur, b.time + b.dur) - Math.max(a.time, b.time);
  for (let i = 0; i < s.length; i++) {
    const a = s[i];
    if (gone.has(a)) continue;
    for (let j = i + 1; j < s.length && s[j].time < a.time + a.dur; j++) {
      const b = s[j];
      if (gone.has(b)) continue;
      const ov = overlap(a, b);
      if (ov <= 0.02) continue;
      const lo = a.midi <= b.midi ? a : b;
      const hi = lo === a ? b : a;
      const d = hi.midi - lo.midi;
      // harmonique de la note grave : on la fond (sauf si la note grave est presque inaudible)
      if ((d === 12 || d === 19 || d === 24) && ov >= 0.5 * Math.min(a.dur, b.dur) && (lo.amp ?? 1) >= 0.4 * (hi.amp ?? 1)) {
        lo.amp = Math.max(lo.amp ?? 1, hi.amp ?? 1);
        if (hi.time < lo.time - 0.02) { lo.dur += lo.time - hi.time; lo.time = hi.time; }
        gone.add(hi);
        if (hi === a) break;
        continue;
      }
      if (d === 0) {
        // même hauteur : une seule note
        a.dur = Math.max(a.dur, b.time + b.dur - a.time);
        a.amp = Math.max(a.amp ?? 1, b.amp ?? 1);
        gone.add(b);
        continue;
      }
      // note plus récente, faible et brève, pendant une note tenue : un reste
      if ((b.amp ?? 1) < 0.6 * (a.amp ?? 1) && b.dur < 0.5 * a.dur && b.time > a.time + 0.03) { gone.add(b); continue; }
      // sinon la plus récente coupe la précédente
      if (b.time > a.time + 0.03) a.dur = Math.max(0.03, b.time - a.time);
      else if ((b.amp ?? 1) * b.dur > (a.amp ?? 1) * a.dur) { gone.add(a); break; }
      else gone.add(b);
    }
  }
  return s.filter((n) => !gone.has(n));
}

/** Notes d'un accord (classes de hauteur), septième comprise quand l'accord en a une */
function chordTones(c: { root: number; minor: boolean; quality?: ChordQuality }): number[] {
  const iv = QUALITIES.find((q) => q.q === c.quality)?.iv ?? [0, c.minor ? 3 : 4, 7];
  return iv.map((i) => (c.root + i) % 12);
}
export const CH = { bassW: 0.6, change: 0.35, sevenths: true, power: true, extPenalty: 0.06, dia: 0.08, voiceW: 0.3 };

/** Qualités d'accords reconnues : intervalles depuis la fondamentale */
const QUALITIES: { q: ChordQuality; iv: number[]; minor: boolean }[] = [
  { q: 'maj', iv: [0, 4, 7], minor: false },
  { q: 'min', iv: [0, 3, 7], minor: true },
  { q: '7', iv: [0, 4, 7, 10], minor: false },
  { q: 'm7', iv: [0, 3, 7, 10], minor: true },
  { q: 'maj7', iv: [0, 4, 7, 11], minor: false },
  { q: '5', iv: [0, 7], minor: false },
];

export function detectChords(notes: RawNote[], bpm: number, offset: number, key: Key, duration: number): Chord[] {
  const step = 60 / bpm; // une décision par temps (Viterbi évite les changements inutiles)
  const nWin = Math.max(1, Math.ceil((duration - offset) / step));
  const dia = diatonic(key);
  const quals = QUALITIES.filter((q) => (CH.sevenths || q.iv.length === 3 || q.q === '5') && (CH.power || q.q !== '5'));
  const cands: { root: number; minor: boolean; q: ChordQuality; iv: number[] }[] = [];
  for (let r = 0; r < 12; r++) for (const q of quals) cands.push({ root: r, minor: q.minor, q: q.q, iv: q.iv });

  // score de chaque accord candidat dans chaque fenêtre
  const scores: number[][] = [];
  const energy: number[] = [];
  for (let w = 0; w < nWin; w++) {
    const a = offset + w * step;
    const b = a + step;
    const c = new Array(12).fill(0);
    const bass = new Array(12).fill(0); // énergie des notes graves : la basse donne souvent la fondamentale
    for (const n of notes) {
      if (n.time >= b) break;
      const ov = Math.min(b, n.time + n.dur) - Math.max(a, n.time);
      if (ov <= 0) continue;
      const wgt = ov * (n.amp ?? 1);
      c[n.midi % 12] += wgt * (n.midi < 55 ? 1.6 : 1);
      if (n.midi < 52) bass[n.midi % 12] += wgt;
    }
    const tot = c.reduce((s, x) => s + x, 0);
    const btot = bass.reduce((s, x) => s + x, 0);
    energy.push(tot);
    scores.push(
      cands.map((ch) => {
        if (tot <= 1e-6) return 0;
        const tones = ch.iv.map((i) => (ch.root + i) % 12);
        let inS = 0;
        for (const p of tones) inS += c[p];
        let s = (inS - (tot - inS) * 0.45) / tot;
        // chaque note caractéristique doit être présente (tierce, septième)
        for (let k = 1; k < tones.length; k++) if (ch.iv[k] !== 7 && c[tones[k]] < tot * 0.03) s -= 0.12;
        if (ch.iv.length === 4) s -= CH.extPenalty; // à score égal, on préfère l'accord simple
        if (ch.q === '5') s -= 0.1; // sans tierce : seulement si rien d'autre ne convient
        if (dia.some((d) => d.root === ch.root && d.minor === ch.minor)) s += CH.dia;
        if (btot > 0) s += CH.bassW * (bass[ch.root] / btot);
        return s;
      }),
    );
  }

  // Viterbi : on évite de changer d'accord sans raison
  const CHANGE = CH.change;
  const n = cands.length;
  let prev = scores[0].slice();
  const back: number[][] = [];
  for (let w = 1; w < nWin; w++) {
    const cur = new Array(n).fill(-1e9);
    const bp = new Array(n).fill(0);
    let bestPrev = 0;
    for (let j = 1; j < n; j++) if (prev[j] > prev[bestPrev]) bestPrev = j;
    for (let i = 0; i < n; i++) {
      const stay = prev[i];
      const move = prev[bestPrev] - CHANGE;
      cur[i] = scores[w][i] + Math.max(stay, move);
      bp[i] = stay >= move ? i : bestPrev;
    }
    back.push(bp);
    prev = cur;
  }
  let idx = 0;
  for (let j = 1; j < n; j++) if (prev[j] > prev[idx]) idx = j;
  const path = new Array(nWin).fill(0);
  path[nWin - 1] = idx;
  for (let w = nWin - 2; w >= 0; w--) path[w] = back[w][path[w + 1]];

  const chords: Chord[] = [];
  for (let w = 0; w < nWin; w++) {
    if (energy[w] <= 1e-6) continue; // silence : pas d'accord
    const ch = cands[path[w]];
    const start = offset + w * step;
    const last = chords[chords.length - 1];
    if (last && last.root === ch.root && last.quality === ch.q && Math.abs(last.end - start) < 1e-6) last.end = start + step;
    else chords.push({ root: ch.root, minor: ch.minor, quality: ch.q, start, end: start + step });
  }
  return chords;
}

// ---------------------------------------------------------------------------
// Analyse complète
// ---------------------------------------------------------------------------

export interface StemNotes {
  vocals?: RawNote[];
  bass?: RawNote[];
  /** Notes chantées trouvées par le suivi de la voix (SwiftF0) sur la piste chant */
  voice?: RawNote[];
}

/** Réglages de l'usage de la voix suivie (SwiftF0) */
export const VOX = { share: 0.3, use: true, fill: false, snap: true };

/**
 * Notes chantées hors de la gamme : ramenées sur la note de la gamme voisine, du côté où la voix
 * penchait (un chanteur un peu haut ou un peu bas tombe sinon sur la note d'à côté). Les mélodies
 * de pop sortent très rarement de leur gamme.
 */
function snapToScale(notes: RawNote[], scale: Set<number>): RawNote[] {
  return notes.map((n) => {
    if (scale.has(((n.midi % 12) + 12) % 12)) return n;
    const up = scale.has((((n.midi + 1) % 12) + 12) % 12);
    const down = scale.has((((n.midi - 1) % 12) + 12) % 12);
    if (!up && !down) return n;
    const dir = up && down ? ((n.bend ?? 0) >= 0 ? 1 : -1) : up ? 1 : -1;
    return { ...n, midi: n.midi + dir };
  });
}

/**
 * Mélodie chantée complétée : là où le suivi de la voix n'a rien trouvé (voix noyée dans les
 * chœurs), on reprend les notes que Basic Pitch entend sur la piste chant.
 */
function fillVoice(voice: RawNote[], vocals: RawNote[]): RawNote[] {
  const sorted = [...voice].sort((a, b) => a.time - b.time);
  const covered = (t: number) => sorted.some((n) => n.time - 0.06 <= t && n.time + n.dur + 0.06 >= t);
  const add = vocals.filter((n) => !covered(n.time) && !covered(n.time + Math.min(n.dur, 0.2) * 0.5));
  return [...voice, ...add].sort((a, b) => a.time - b.time);
}

/** Part du temps couverte par les notes franches d'une piste, rapportée à celle du mélange. */
export function stemShare(stem: RawNote[], mix: RawNote[]): number {
  const cover = (ns: RawNote[]) => {
    const iv = ns.filter((n) => (n.amp ?? 1) >= 0.5 && n.dur >= 0.12).map((n) => [n.time, n.time + n.dur]).sort((a, b) => a[0] - b[0]);
    let tot = 0;
    let cs = -1;
    let ce = -1;
    for (const [a, b] of iv) {
      if (a > ce) { tot += Math.max(0, ce - cs); cs = a; ce = b; }
      else ce = Math.max(ce, b);
    }
    return tot + Math.max(0, ce - cs);
  };
  const m = cover(mix);
  return m > 0 ? cover(stem) / m : 0;
}

/**
 * Nettoyage d'une piste séparée : elle est propre (un seul instrument), donc on ne retire que les
 * notes vraiment très faibles, pour ne pas créer de trous.
 */
function cleanStem(notes: RawNote[]): RawNote[] {
  const merged = removeGhosts(mergeFragments(notes));
  if (merged.length < 10) return merged;
  const amps = merged.map((n) => n.amp ?? 0).sort((x, y) => x - y);
  const floor = amps[Math.floor(amps.length * 0.05)] * 0.9;
  return merged.filter((n) => (n.amp ?? 0) >= floor && n.dur >= 0.06);
}

/** Les pistes séparées étant propres, l'IA peut y être plus sensible sans fausses notes. */
export function stemSensitivity(base: number, stem: 'vocals' | 'bass'): number {
  return Math.min(1, base + (stem === 'bass' ? 0.3 : 0.2));
}

export interface AnalyzeOptions {
  /** Temps connus d'avance (fichier MIDI) : pas d'estimation du tempo */
  beats?: number[];
  /** Notes exactes (fichier MIDI) : pas de nettoyage, pistes mélodie/basse prises telles quelles */
  trusted?: boolean;
  /** Probabilité d'un temps toutes les 10 ms (réseau Beat This!, voir beat-net.ts), pour mieux trouver les temps */
  flux?: Float32Array;
  /** Sorties du réseau d'accords ChordNet ([trames × 170], temps de l'enregistrement) */
  chordLogits?: Float32Array;
  /** Premiers temps de mesure du réseau Beat This! (logits toutes les 20 ms, temps de l'enregistrement) */
  downbeat?: Float32Array;
  /** Temps par mesure connus d'avance (fichier MIDI) */
  beatsPerBar?: number;
  /** Attaques dans le grave toutes les 10 ms (lowAttacks, temps de l'enregistrement) */
  low?: Float32Array;
  /** Attaques de la piste basse séparée toutes les 10 ms (lowAttacks, temps de l'enregistrement) */
  bassLow?: Float32Array;
}

export function analyze(rawIn: RawNote[], stems: StemNotes = {}, opts: AnalyzeOptions = {}): Analysis {
  let raw = opts.trusted ? [...rawIn] : dropQuiet(removeGhosts(mergeFragments(rawIn)));
  if (!raw.length) raw = rawIn;
  // tempo, suivi des temps, puis remise de toutes les notes à tempo constant
  let beats = opts.beats;
  if (!beats || beats.length < 4) {
    const est = estimateTempo(raw, opts.flux);
    beats = trackBeats(raw, est.bpm, est.offset, opts.flux);
  }
  const bpm = averageBpm(beats);
  const warp = makeWarp(beats, bpm);
  const spb = 60 / bpm;
  const firstMusic = Math.min(0, ...[raw, stems.vocals ?? [], stems.bass ?? [], stems.voice ?? []].map((l) => (l.length ? warp.toMusic(l[0].time) : 0)));
  const lead = Math.ceil(-firstMusic / spb) * spb; // décalage d'un nombre entier de temps
  const toRegular = (ns: RawNote[]) =>
    ns.map((n) => {
      const t = warp.toMusic(n.time) + lead;
      return { ...n, time: t, dur: Math.max(0.03, warp.toMusic(n.time + n.dur) + lead - t) };
    });
  raw = toRegular(raw).sort((a, b) => a.time - b.time);
  if (stems.vocals) stems = { ...stems, vocals: toRegular(stems.vocals) };
  if (stems.bass) stems = { ...stems, bass: toRegular(stems.bass) };
  if (stems.voice) stems = { ...stems, voice: toRegular(stems.voice) };
  const offset = 0; // les temps tombent maintenant sur 0, spb, 2 spb…
  const key = detectKey(raw);
  // notes hors tonalité, courtes et faibles : probablement du bruit (batterie, harmoniques)
  const scale = scaleOf(key);
  const meanAmp = raw.reduce((s, n) => s + (n.amp ?? 1), 0) / raw.length;
  if (key.confidence > 0.3 && !opts.trusted) {
    raw = raw.filter((n) => scale.has(n.midi % 12) || (n.amp ?? 1) > meanAmp * 1.1 || n.dur > 60 / bpm);
  }
  const duration = raw.reduce((m, n) => Math.max(m, n.time + n.dur), 0);
  // Avec la piste chant séparée : les notes chantées (notes de passage, ornements) brouillent les
  // accords. On les reconnaît dans le mélange (même note, même instant) et on les compte moins.
  let vocalsOk: RawNote[] | undefined;
  if (stems.vocals && !opts.trusted) {
    const v = cleanStem(stems.vocals).filter((n) => n.midi >= 45);
    if (stemShare(v, raw) >= 0.3) vocalsOk = v;
  }
  // voix suivie par SwiftF0 : plus complète que Basic Pitch sur le chant ; elle remplace la
  // mélodie chantée si elle couvre assez le morceau
  let voiceOk: RawNote[] | undefined;
  if (VOX.use && stems.voice?.length && !opts.trusted) {
    const v = stems.voice.filter((n) => n.midi >= 45);
    if (stemShare(v, raw) >= VOX.share) voiceOk = VOX.snap && key.confidence > 0.2 ? snapToScale(v, scale) : v;
  }
  const chordInput = vocalsOk ? lessVoice(raw, vocalsOk, CH.voiceW) : raw;
  let chords: Chord[];
  if (opts.chordLogits?.length) {
    chords = chordsFromLogits(opts.chordLogits, (t) => warp.toMusic(t) + lead, bpm, duration, (stems.bass?.length ? stems.bass : raw).filter((n) => n.midi < 52));
  } else {
    chords = detectChords(chordInput, bpm, offset, key, duration);
    resolveRelative(key, chords);
  }
  // mesure : connue (MIDI, le premier temps du fichier est un premier temps de mesure) ou détectée
  let downbeat: number;
  let beatsPerBar = opts.beatsPerBar ?? 4;
  let meterScores: Record<string, number> | undefined;
  let compound = false;
  if (opts.beats) downbeat = warp.toMusic(beats[0]) + lead;
  else {
    const dl = opts.downbeat;
    // probabilité d'un premier temps autour d'un instant musical (±40 ms dans l'enregistrement)
    const downAt = dl?.length
      ? (t: number) => {
          const f = Math.round(warp.toAudio(t - lead) / 0.02);
          let m = -Infinity;
          for (let k = f - 2; k <= f + 2; k++) if (k >= 0 && k < dl.length) m = Math.max(m, dl[k]);
          return m === -Infinity ? 0 : 1 / (1 + Math.exp(-m));
        }
      : undefined;
    const met = detectMeter(raw, chords, bpm, duration, downAt);
    downbeat = met.downbeat;
    beatsPerBar = met.beatsPerBar;
    meterScores = met.scores;
    // mesure composée : temps en croches (6/8 = 6 croches par mesure, deux pulsations)
    const sub = subdivision(raw, bpm);
    meterScores = { ...meterScores, tiers: sub.third, milieu: sub.half };
    if (sub.third > 0.12 && sub.third > METER.ternary * sub.half && beatsPerBar <= 4) {
      beatsPerBar = beatsPerBar === 3 ? 9 : 6;
      compound = true;
    }
  }
  const result: Analysis = {
    // mesure composée : le « temps » de l'app devient la croche (trois fois plus rapide)
    raw, bpm: compound ? bpm * 3 : bpm, offset, key, chords, duration, downbeat, beatsPerBar, meterScores,
    toAudio: (t) => warp.toAudio(t - lead),
    toMusic: (t) => warp.toMusic(t) + lead,
  };
  // force d'attaque autour d'un instant musical (±30 ms dans l'enregistrement)
  const attackAt = (low: Float32Array) => (t: number) => {
    const f = Math.round(warp.toAudio(t - lead) / 0.01);
    let m = 0;
    for (let k = f - 3; k <= f + 3; k++) if (k >= 0 && k < low.length) m = Math.max(m, low[k]);
    return m;
  };
  if (opts.low?.length) result.lowAt = attackAt(opts.low);
  if (opts.bassLow?.length) result.bassAt = attackAt(opts.bassLow);
  if (opts.trusted) {
    result.trusted = true;
    if (stems.vocals?.length) result.melodySrc = stems.vocals;
    if (stems.bass?.length) result.bassSrc = stems.bass;
    return result;
  }

  // Pistes séparées : chant → mélodie, basse → main gauche, seulement si elles sont fiables.
  // Sur un morceau sans chant, la piste « chant » ne contient que des restes d'autres instruments :
  // on la reconnaît à sa faible part de notes franches par rapport au mélange.
  if (voiceOk ?? vocalsOk) result.melodySrc = voiceOk && vocalsOk && VOX.fill ? fillVoice(voiceOk, vocalsOk) : voiceOk ?? vocalsOk;
  if (stems.bass) {
    const b = cleanStem(BASS.mono ? monoBass(stems.bass) : stems.bass).filter((n) => n.midi < 60);
    result.bassShare = stemShare(b, raw);
    if (result.bassShare >= BASS.share) result.bassSrc = b;
  }
  return result;
}

/** Notes du mélange qui sont aussi chantées (même hauteur, début proche) : poids réduit. */
function lessVoice(raw: RawNote[], vocals: RawNote[], w: number): RawNote[] {
  const byPitch = new Map<number, number[]>();
  for (const v of vocals) {
    if (!byPitch.has(v.midi)) byPitch.set(v.midi, []);
    byPitch.get(v.midi)!.push(v.time);
  }
  for (const a of byPitch.values()) a.sort((x, y) => x - y);
  const sung = (n: RawNote) => {
    const a = byPitch.get(n.midi);
    if (!a) return false;
    let lo = 0;
    let hi = a.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (a[m] < n.time - 0.08) lo = m + 1;
      else hi = m;
    }
    return lo < a.length && a[lo] <= n.time + 0.08;
  };
  return raw.map((n) => (sung(n) ? { ...n, amp: (n.amp ?? 1) * w } : n));
}

/**
 * Majeur ou mineur relatif (ex. Sol majeur / Mi mineur : mêmes notes) ? En cas de doute, on
 * regarde quel accord de tonique domine le morceau et lequel le termine.
 */
function resolveRelative(key: Key, chords: Chord[]) {
  if (key.confidence > 0.8 || !chords.length) return;
  const rel = key.minor ? { tonic: (key.tonic + 3) % 12, minor: false } : { tonic: (key.tonic + 9) % 12, minor: true };
  const weight = (t: number, minor: boolean) =>
    chords.filter((c) => c.root === t && c.minor === minor).reduce((s, c) => s + (c.end - c.start), 0);
  const last = chords[chords.length - 1];
  const total = chords.reduce((s, c) => s + (c.end - c.start), 0);
  const bonus = (t: number, minor: boolean) => (last.root === t && last.minor === minor ? total * 0.15 : 0);
  const cur = weight(key.tonic, key.minor) + bonus(key.tonic, key.minor);
  const alt = weight(rel.tonic, rel.minor) + bonus(rel.tonic, rel.minor);
  if (alt > cur * 1.1) {
    key.tonic = rel.tonic;
    key.minor = rel.minor;
  }
}

/** Réglages du détecteur de mesure (ajustés sur le banc d'essai) */
export const METER = {
  /** mesures possibles et préférence a priori (les mesures rares doivent être nettement meilleures) */
  prior: { 4: 0, 3: -0.05, 2: -0.08, 6: -0.1, 5: -0.25, 7: -0.25 } as Record<number, number>,
  /** poids des indices : premiers temps du réseau, changements d'accord, notes graves */
  wDown: 1,
  wChord: 0.6,
  wLow: 0.4,
  /** 2 temps trouvés mais 4 presque aussi bon : on écrit en 4 temps (plus lisible) */
  keep4: 0.75,
  /** 6 temps trouvés mais 3 presque aussi bon : c'est une mesure à 3 temps */
  divisor: 0.8,
  /** mesure composée (6/8…) : notes nettement plus souvent aux tiers qu'au milieu des temps */
  ternary: 1.5,
};

/**
 * Temps divisés en 3 (6/8, 9/8, 12/8) plutôt qu'en 2 ? On regarde où tombent les attaques entre
 * deux temps : au milieu (binaire) ou aux tiers (ternaire). Renvoie les deux parts (0..1).
 */
export function subdivision(raw: RawNote[], bpm: number): { half: number; third: number } {
  const beat = 60 / bpm;
  let half = 0;
  let third = 0;
  let tot = 0;
  for (const n of raw) {
    const w = (n.amp ?? 1) * Math.min(1, n.dur / (beat / 3));
    const f = (((n.time / beat) % 1) + 1) % 1;
    tot += w;
    if (Math.abs(f - 0.5) < 0.07) half += w;
    if (Math.abs(f - 1 / 3) < 0.06 || Math.abs(f - 2 / 3) < 0.06) third += w;
  }
  return tot ? { half: half / tot, third: third / tot } : { half: 0, third: 0 };
}

/**
 * Mesure du morceau (2, 3, 4, 5, 6 ou 7 temps) et son premier temps. Pour chaque mesure possible,
 * on cherche le calage où les « premiers temps » reviennent le plus nettement tous les N temps :
 * premiers temps repérés par le réseau Beat This!, changements d'accord, notes graves.
 * Temps musicaux réguliers (0, spb, 2 spb…).
 */
export function detectMeter(
  raw: RawNote[],
  chords: Chord[],
  bpm: number,
  duration: number,
  downAt?: (t: number) => number,
): { beatsPerBar: number; downbeat: number; scores: Record<number, number> } {
  const beat = 60 / bpm;
  const first = raw.length ? raw[0].time : 0;
  const k0 = Math.max(0, Math.floor(first / beat));
  const k1 = Math.max(k0 + 8, Math.floor(duration / beat));
  const n = k1 - k0;
  const D = new Float64Array(n);
  const C = new Float64Array(n);
  const L = new Float64Array(n);
  if (downAt) for (let i = 0; i < n; i++) D[i] = downAt((k0 + i) * beat);
  for (const c of chords.slice(1)) {
    const k = Math.round(c.start / beat) - k0;
    if (k >= 0 && k < n && Math.abs(c.start / beat - Math.round(c.start / beat)) < 0.25) C[k] += 1;
  }
  const lows = raw.filter((x) => x.midi < 57 && x.midi >= 36);
  const maxLow = Math.max(1e-6, ...lows.map((x) => (x.amp ?? 1) * Math.min(x.dur, beat)));
  for (const x of lows) {
    const kf = x.time / beat;
    const k = Math.round(kf) - k0;
    if (k >= 0 && k < n && Math.abs(kf - Math.round(kf)) < 0.25) L[k] += ((x.amp ?? 1) * Math.min(x.dur, beat)) / maxLow;
  }
  // chaque indice centré-réduit, puis combiné
  const z = (a: Float64Array) => {
    const m = a.reduce((s, v) => s + v, 0) / n;
    const sd = Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / n);
    return sd > 1e-9 ? Array.from(a, (v) => (v - m) / sd) : new Array(n).fill(0);
  };
  const zd = z(D);
  const zc = z(C);
  const zl = z(L);
  const F = zd.map((v, i) => (downAt ? METER.wDown * v : 0) + METER.wChord * zc[i] + METER.wLow * zl[i]);
  const wsum = (downAt ? METER.wDown : 0) + METER.wChord + METER.wLow;
  const scores: Record<number, number> = {};
  const phases: Record<number, number> = {};
  for (const M of Object.keys(METER.prior).map(Number)) {
    let best = -Infinity;
    let bp = 0;
    for (let p = 0; p < M; p++) {
      let a = 0;
      let na = 0;
      let b = 0;
      let nb = 0;
      for (let i = 0; i < n; i++) {
        if ((((k0 + i - p) % M) + M) % M === 0) { a += F[i]; na++; }
        else { b += F[i]; nb++; }
      }
      const s = (na ? a / na : 0) - (nb ? b / nb : 0);
      if (s > best) { best = s; bp = p; }
    }
    scores[M] = best / wsum;
    phases[M] = bp;
  }
  let M = 4;
  for (const m of Object.keys(scores).map(Number)) if (scores[m] + METER.prior[m] > scores[M] + METER.prior[M]) M = m;
  if (M === 2 && scores[4] >= METER.keep4 * scores[2]) M = 4;
  // une mesure double d'une autre (6 = 2 × 3) peut n'être qu'un motif sur deux mesures (accord qui
  // change toutes les 2 mesures) : on garde la plus courte si elle est presque aussi nette
  if (M === 6 && scores[3] >= METER.divisor * scores[6]) M = 3;
  let db = phases[M] * beat;
  while (db > first + 0.05) db -= M * beat;
  while (db + M * beat <= first + 0.05) db += M * beat;
  return { beatsPerBar: M, downbeat: db, scores };
}

/**
 * Premier temps de la mesure : parmi les 4 calages possibles, celui où tombent le plus de
 * changements d'accord et de notes graves fortes.
 */
export function detectDownbeat(raw: RawNote[], chords: Chord[], bpm: number, offset: number): number {
  const beat = 60 / bpm;
  const score = [0, 0, 0, 0];
  const beatIndex = (t: number) => Math.round((t - offset) / beat);
  const near = (t: number) => Math.abs((t - offset) / beat - beatIndex(t)) < 0.25;
  for (const c of chords.slice(1)) score[((beatIndex(c.start) % 4) + 4) % 4] += 1;
  const lows = raw.filter((n) => n.midi < 57 && n.midi >= 36);
  const maxLow = Math.max(1e-6, ...lows.map((n) => (n.amp ?? 1) * Math.min(n.dur, beat)));
  for (const n of lows) {
    if (!near(n.time)) continue;
    score[((beatIndex(n.time) % 4) + 4) % 4] += (0.5 * (n.amp ?? 1) * Math.min(n.dur, beat)) / maxLow;
  }
  let p = 0;
  for (let i = 1; i < 4; i++) if (score[i] > score[p]) p = i;
  let db = offset + p * beat;
  // on se place sur le premier temps juste avant la première note
  const first = raw.length ? raw[0].time : 0;
  while (db > first + 0.05) db -= beat * 4;
  while (db + beat * 4 <= first + 0.05) db += beat * 4;
  return db;
}

// ---------------------------------------------------------------------------
// 5. Mélodie
// ---------------------------------------------------------------------------

function quantizeTime(t: number, bpm: number, offset: number, div: number) {
  const step = 60 / bpm / div;
  return Math.max(0, Math.round((t - offset) / step) * step + offset);
}

/**
 * Réglages du choix de la mélodie : poids du volume relatif, du registre (aigu), de la durée, bonus
 * de la note la plus aiguë du moment dans le mélange (la mélodie est le plus souvent au-dessus,
 * même quand l'accompagnement est plus fort), seuils (mélange / piste séparée).
 */
export const MEL = { ampW: 0.6, regW: 0.3, durW: 0.2, top: 0.5, thrMix: 0.5, thrStem: 0.28, hold: 0.3, holdAmp: 1.3, rep: 0, under: 0, minHold: 0, pulse: 1, clf: 0 };

/** Classifieur de notes de mélodie (melody-features.ts) ; sans modèle, le sélecteur s'en passe */
let melModel: MelodyModel | null = null;
export function setMelodyModel(m: MelodyModel | null) {
  melModel = m;
}

/** Ligne mélodique continue : une note (ou aucune) par instant, en évitant les grands sauts. */
export function extractMelody(src: RawNote[], bpm: number, offset: number, div: number, fromStem: boolean, keepAll = false, pulse = 1): RawNote[] {
  // durée de référence des seuils (note qui sonne encore, saut après un silence, bonus de durée) : la
  // pulsation ; en mesure composée le « temps » de l'app est la croche, la pulsation en vaut trois
  const beat = (60 / bpm) * (MEL.pulse ? pulse : 1);
  const origOf = new Map<RawNote, RawNote>();
  const q = src
    .filter((n) => n.midi >= (fromStem ? 45 : 52))
    .map((n) => {
      const c = { ...n, time: quantizeTime(n.time, bpm, offset, div) };
      origOf.set(c, n);
      return c;
    })
    .sort((a, b) => a.time - b.time);
  if (!q.length) return [];
  const groups: RawNote[][] = [];
  for (const n of q) {
    const g = groups[groups.length - 1];
    if (g && Math.abs(g[0].time - n.time) < 1e-3) g.push(n);
    else groups.push([n]);
  }
  // force relative aux notes voisines (± 6 s) : un couplet chanté doucement n'est pas ignoré
  // parce qu'un refrain plus fort arrive ensuite
  const localMax = new Map<RawNote, number>();
  {
    let lo = 0;
    let hi = 0;
    const win: RawNote[] = [];
    for (const n of q) {
      while (hi < q.length && q[hi].time <= n.time + 6) win.push(q[hi++]);
      while (lo < hi && q[lo].time < n.time - 6) { win.splice(win.indexOf(q[lo]), 1); lo++; }
      localMax.set(n, Math.max(1e-6, ...win.map((x) => x.amp ?? 1)));
    }
  }
  // une piste séparée est propre : on peut être moins strict ; une piste MIDI est exacte : on garde tout
  const threshold = keepAll ? -10 : fromStem ? MEL.thrStem : MEL.thrMix;
  // probabilité d'être une note de mélodie, selon le classifieur appris (mélange seulement)
  const pMel = new Map<RawNote, number>();
  if (!fromStem && MEL.clf && melModel) {
    const kept = src.filter((n) => n.midi >= 52);
    const F = melodyFeatures(kept, 60 / bpm, offset);
    kept.forEach((n, i) => pMel.set(n, melodyProb(melModel!, F[i])));
  }
  // note la plus aiguë parmi celles qui sonnent à son début (mélange seulement)
  const topOf = new Set<RawNote>();
  if (!fromStem && MEL.top) {
    // balayage dans l'ordre du temps : notes qui sonnent au début de chacune (ou démarrent juste après)
    const byTime = [...src].sort((x, y) => x.time - y.time);
    let active: RawNote[] = [];
    let j = 0;
    for (const n of byTime) {
      const t0 = n.time;
      while (j < byTime.length && byTime[j].time <= t0 + 0.05) active.push(byTime[j++]);
      active = active.filter((m) => m.time + m.dur > t0 + 0.02);
      if (!active.some((m) => m !== n && m.midi > n.midi)) topOf.add(n);
    }
  }
  const base = (n: RawNote) =>
    ((n.amp ?? 1) / localMax.get(n)!) * MEL.ampW +
    MEL.regW * Math.max(0, Math.min(1, (n.midi - 55) / 24)) +
    MEL.durW * Math.min(1, n.dur / beat) +
    (topOf.has(origOf.get(n) ?? n) ? MEL.top : 0) +
    MEL.clf * ((pMel.get(origOf.get(n) ?? n) ?? 0.5) - 0.5) * 2 -
    threshold;

  // états : chaque note candidate du groupe, ou « rien » (qui garde la dernière hauteur)
  type St = { score: number; last: number | null; lastEnd: number; lastAmp: number; from: number; pick: RawNote | null };
  let prev: St[] = [{ score: 0, last: null, lastEnd: -1, lastAmp: 0, from: -1, pick: null }];
  const hist: St[][] = [];
  for (const g of groups) {
    const cur: St[] = [];
    const options: (RawNote | null)[] = [null, ...g];
    for (const opt of options) {
      let best: St | null = null;
      prev.forEach((p, pi) => {
        let s = p.score;
        if (opt) {
          s += base(opt);
          // après un silence (nouvelle phrase), le saut depuis la phrase précédente ne compte pas
          if (p.last !== null && opt.time - p.lastEnd < beat * 2) {
            const jump = Math.abs(opt.midi - p.last);
            s -= Math.max(0, jump - 2) * 0.025 + (jump > 12 ? 0.35 : 0);
            // la note de mélodie précédente sonne encore : on ne la coupe pas pour une note plus faible
            const sounding = p.lastEnd - opt.time;
            if (sounding > beat * 0.25 && (opt.amp ?? 1) < p.lastAmp * MEL.holdAmp) s -= MEL.hold;
            // même note rejouée alors qu'elle sonne encore : souvent l'accompagnement ou un écho de l'IA
            if (sounding > beat * 0.25 && opt.midi === p.last) s -= MEL.rep;
            // note qui attaque sous la note de mélodie qui sonne encore : l'accompagnement (accord sur
            // les temps faibles d'une valse, arpège sous une note tenue), même s'il est plus fort
            if (sounding > beat * 0.25 && p.last !== null && opt.midi < p.last) s -= MEL.under;
          }
        }
        if (!best || s > best.score)
          best = {
            score: s,
            last: opt ? opt.midi : p.last,
            // fin présumée : une note de piano qui s'éteint est souvent entendue plus courte qu'écrite
            lastEnd: opt ? Math.max(opt.time + opt.dur, opt.time + MEL.minHold * beat) : p.lastEnd,
            lastAmp: opt ? opt.amp ?? 1 : p.lastAmp,
            from: pi,
            pick: opt,
          };
      });
      cur.push(best!);
    }
    // on garde les meilleurs états pour rester rapide
    cur.sort((a, b) => b.score - a.score);
    hist.push(cur.slice(0, 8));
    prev = hist[hist.length - 1];
  }
  const out: RawNote[] = [];
  let i = 0;
  for (let gi = hist.length - 1; gi >= 0; gi--) {
    const st = hist[gi][i];
    if (st.pick) out.push(st.pick);
    i = st.from;
  }
  return out.reverse();
}

// ---------------------------------------------------------------------------
// 6. Arrangement
// ---------------------------------------------------------------------------

function fold(midi: number, lo: number, hi: number): number {
  while (midi < lo) midi += 12;
  while (midi > hi) midi -= 12;
  return midi;
}

/** Décalage (en demi-tons, -6..+5) pour ramener la tonalité en Do majeur ou La mineur. */
export function easyShift(k: Key): number {
  const target = k.minor ? 9 : 0;
  let s = (target - k.tonic + 12) % 12;
  if (s > 5) s -= 12;
  return s;
}

export function arrangeSong(a: Analysis, opts: ArrangeOptions): Arrangement {
  const { difficulty } = opts;
  const beat = 60 / a.bpm;
  const B = a.beatsPerBar || 4;
  const bar = beat * B;
  // découpage d'une mesure en parties (main gauche) : 4 = 2+2, 3 = 3, 6 = 3+3, 5 = 3+2, 7 = 4+3
  const parts = B % 2 === 0 ? (B >= 6 ? [B / 2, B / 2] : B === 2 ? [2] : [2, 2]) : B === 3 ? [3] : [Math.ceil(B / 2), Math.floor(B / 2)];
  const shift = opts.easyKey ? easyShift(a.key) : 0;
  const pulse = B % 3 === 0 && B >= 6 ? 3 : 1; // 6/8, 9/8, 12/8 : pulsation = 3 croches
  const div = difficulty === 'full' ? 4 : 2; // mélodie calée sur les croches (doubles en complet)

  // --- main droite : mélodie
  let mel = extractMelody(a.melodySrc ?? a.raw, a.bpm, a.offset, div, !!a.melodySrc, !!a.trusted && !!a.melodySrc, pulse);
  // quand le chant se tait, on reprend la mélodie des instruments (pas pour un MIDI : l'accompagnement joue)
  if (a.melodySrc && !a.trusted) mel = fillFromMix(mel, extractMelody(a.raw, a.bpm, a.offset, div, false, false, pulse), a, bar);
  // rythme simplifié (anticipations ramenées sur le temps ; en facile, une note par temps — par
  // pulsation en mesure composée : la noire pointée, pas la croche)
  let right: Note[] = simplifyRhythm(
    mel.map((n) => ({ midi: n.midi + shift, time: n.time, dur: n.dur, hand: 'R' as Hand })),
    beat * pulse,
    a.offset,
    difficulty,
  );
  // passages répétés (refrains…) : même mélodie à chaque fois, erreurs isolées corrigées
  // (inutile pour un MIDI, dont les notes sont exactes)
  if (!a.trusted) right = unifyRepeats(right, a.chords, a.downbeat, beat, a.duration, div, B).notes;
  if (right.length) {
    // registre du morceau, puis octave de chaque note pour que la main bouge peu
    const sorted = right.map((n) => n.midi).sort((x, y) => x - y);
    const med = sorted[Math.floor(sorted.length / 2)];
    const oct = Math.round((67 - med) / 12) * 12;
    for (const n of right) n.midi += oct;
    placeOctaves(right, beat, difficulty);
  }
  legato(right, beat * 4);
  fillGaps(right, beat);
  if (difficulty === 'easy') return { notes: right, transpose: shift };

  // --- main gauche : basse (piste de basse séparée) ou fondamentale des accords
  const left: Note[] = [];
  // dernière note de basse jouée (la plus grave du dernier instant) : la suivante se prend tout près
  const lastBass = (): number | null => {
    let b: Note | null = null;
    for (const n of left) {
      if (upper.has(n)) continue;
      if (!b || n.time > b.time + 1e-3 || (Math.abs(n.time - b.time) < 1e-3 && n.midi < b.midi)) b = n;
    }
    return b ? b.midi : null;
  };
  // Rythme du morceau : un instant de la main gauche où le grave attaque (grosse caisse, basse), et où il
  // attaque aussi à la même place dans la plupart des mesures voisines. Une note répétée y est rejouée au
  // lieu d'être tenue : la main gauche marque la pulsation (« boum boum » d'un morceau dansant) là où elle
  // existe, et tient ses notes dans les passages calmes.
  // part des mesures voisines (±pulseWin) où ça attaque à la même place
  const recurrent = (at: (u: number) => number, t: number, thr: number) => {
    let n = 0;
    let h = 0;
    for (let k = -BASS.pulseWin; k <= BASS.pulseWin; k++) {
      const u = t + k * bar;
      if (u < a.downbeat - 0.01 || u > a.duration) continue;
      n++;
      if (at(u) >= thr) h++;
    }
    return n ? h / n : 0;
  };
  const groove = (t: number) => {
    if (!BASS.pulse || !a.lowAt) return false;
    const rec = recurrent(a.lowAt, t, BASS.pulseThr);
    return rec >= BASS.pulseAlone || (rec >= BASS.pulseRec && a.lowAt(t) >= BASS.pulseThr);
  };
  // Basse à contretemps (option du niveau complet) : la basse attaque entre les temps (« et ») dans la
  // plupart des mesures voisines. On joue alors la note sur le temps et son octave sur le « et » : les
  // octaves alternées des morceaux dansants. Pas au-delà d'un tempo raisonnable (croche ≥ offMin s).
  const offAt = a.bassAt ?? a.lowAt;
  const offbeat = (t: number) =>
    !!opts.offbeat && difficulty === 'full' && !!offAt && pulse === 1 && beat / 2 >= BASS.offMin &&
    recurrent(offAt, t + beat / 2, BASS.offThr) >= BASS.offRec;
  // notes d'octave ajoutées au contretemps : la note de basse suivante se place d'après la note grave
  const upper = new Set<Note>();
  const pushOffbeat = (midi: number, t: number, len: number) => {
    for (let u = t; u < t + len - 0.01; u += beat) {
      left.push({ midi, time: u, dur: beat / 2, hand: 'L' });
      const o: Note = { midi: midi + 12, time: u + beat / 2, dur: beat / 2, hand: 'L' };
      upper.add(o);
      left.push(o);
    }
  };
  // sans piste de basse utilisable, les notes graves du mélange peuvent en tenir lieu (BASS.mixLow)
  const bassSrc = a.bassSrc?.length ? a.bassSrc : BASS.mixLow ? a.raw.filter((n) => n.midi < BASS.mixLow && n.midi >= 28) : null;
  if (bassSrc && bassSrc.length) {
    // Pour chaque créneau : la note de basse qui sonne à ce moment (même commencée avant) ou qui
    // démarre dans la première moitié du créneau ; à défaut, la fondamentale de l'accord.
    // Ainsi, la main gauche ne laisse pas de trou tant que la musique joue.
    // moyen : une basse par partie de mesure (deux par mesure à 4 temps, une à 3 temps)
    const bassStep = difficulty === 'medium' ? beat * (B === 3 ? 3 : 2) : beat;
    const hasSound = (t: number, len: number) => a.raw.some((n) => n.time < t + len && n.time + n.dur > t);
    for (let t = a.downbeat; t < a.duration - 0.05; t += bassStep) {
      const cands = bassSrc.filter(
        (n) => (n.time <= t + 0.06 && n.time + n.dur > t + 0.1) || (n.time > t - 0.06 && n.time < t + bassStep * 0.5),
      );
      let midi: number | null = null;
      const c = a.chords.find((x) => t + 0.02 >= x.start && t + 0.02 < x.end);
      if (cands.length) {
        // les notes de l'accord en cours sont favorisées (le piano « déborde » parfois sur la basse)
        const tones = c ? chordTones(c) : null;
        // la note du temps fort compte : on ne mesure sa présence que sur le début du créneau (une basse
        // qui anticipe le temps suivant, « do… sol » en disco, ne doit pas prendre la place du do)
        const w = (n: RawNote) =>
          (n.amp ?? 1) *
          (Math.max(0, Math.min(n.time + n.dur, t + bassStep * BASS.early) - Math.max(n.time, t)) +
            0.1 * Math.max(0, Math.min(n.time + n.dur, t + bassStep) - Math.max(n.time, t))) *
          (!tones || tones.includes(n.midi % 12) ? 1 : 0.35);
        const best = cands.reduce((x, y) => (w(y) > w(x) ? y : x));
        midi = best.midi;
        // confiance du créneau : si la piste n'a rien de net au début du créneau, la fondamentale de
        // l'accord (candidat « virtuel » de force moyenne) l'emporte
        if (c && BASS.prior > 0 && w(best) < BASS.prior * 0.5 * bassStep * BASS.early) midi = c.root + 36;
      } else if (hasSound(t, bassStep)) {
        if (c) midi = c.root + 36;
      }
      if (midi === null) continue;
      midi = nearestBass(midi + shift, lastBass());
      if (offbeat(t)) {
        pushOffbeat(midi, t, bassStep);
        continue;
      }
      const prev = left[left.length - 1];
      // même note que le créneau précédent : on la tient au lieu de la rejouer (plus simple à jouer)
      // (sauf sur un coup de la pulsation du morceau)
      if (prev && prev.midi === midi && Math.abs(prev.time + prev.dur - t) < 0.05 && prev.dur < bar - 0.01 && !groove(t)) prev.dur += bassStep;
      else left.push({ midi, time: t, dur: bassStep, hand: 'L' });
    }
  } else {
    // Mesure par mesure, à partir du premier temps : la fondamentale de l'accord.
    // On n'utilise une autre note de basse (renversement) que si la fondamentale n'est pas entendue
    // et qu'une autre note de l'accord est nettement présente au grave (hors grosse caisse).
    const lows = a.raw.filter((n) => n.midi < 57 && n.midi >= 36);
    const chordAt = (t: number) => a.chords.find((c) => t >= c.start - 1e-3 && t < c.end - 1e-3);
    const bassFor = (c: Chord, t: number, len: number) => {
      const tones = [c.root, (c.root + (c.minor ? 3 : 4)) % 12, (c.root + 7) % 12];
      // note de l'accord la plus présente au grave (durée × force), la fondamentale étant favorisée
      const e = new Array(12).fill(0);
      // présence mesurée sur le début de la partie (la note du temps fort, pas celle qui anticipe la suite)
      const end = t + Math.min(len, BASS.fbWin * beat);
      for (const n of lows) {
        const ov = Math.min(end, n.time + n.dur) - Math.max(t - 0.08, n.time);
        if (ov > 0 && tones.includes(n.midi % 12)) e[n.midi % 12] += ov * (n.amp ?? 1) * (n.midi % 12 === c.root ? BASS.rootW : 1);
      }
      let pc = c.root;
      for (const p of tones) if (e[p] > e[pc]) pc = p;
      // octave la plus proche de la note de basse précédente
      return nearestBass(pc + shift, lastBass());
    };
    const hasSound = (t: number, len: number) => a.raw.some((n) => n.time < t + len && n.time + n.dur > t);
    for (let t = a.downbeat; t < a.duration - 0.05; t += bar) {
      // parties de mesure : on ne rejoue la basse en début de partie que si l'accord change
      const halves: { at: number; len: number; c: Chord }[] = [];
      let at = t;
      for (const n of parts) {
        const c = chordAt(at + 0.02);
        if (c && hasSound(at, beat * n)) {
          const prev = halves[halves.length - 1];
          if (prev && prev.c === c && Math.abs(prev.at + prev.len - at) < 1e-6 && !groove(at)) prev.len += beat * n;
          else halves.push({ at, len: beat * n, c });
        }
        at += beat * n;
      }
      for (const h of halves) {
        const root = bassFor(h.c, h.at, h.len);
        if (offbeat(h.at)) {
          pushOffbeat(root, h.at, h.len);
          continue;
        }
        // complet à 3 temps : « boum-tchac-tchac » de valse (basse, puis l'accord sur les temps 2 et 3)
        if (difficulty === 'full' && B === 3 && Math.abs(h.len - beat * 3) < 1e-6) {
          left.push({ midi: root, time: h.at, dur: beat * 0.95, hand: 'L' });
          const third = fold(h.c.root + shift + (h.c.minor ? 3 : 4) + 48, root + 1, root + 12);
          for (const k of [1, 2]) {
            left.push({ midi: root + 7, time: h.at + beat * k, dur: beat * 0.9, hand: 'L' });
            left.push({ midi: third, time: h.at + beat * k, dur: beat * 0.9, hand: 'L' });
          }
          continue;
        }
        left.push({ midi: root, time: h.at, dur: h.len, hand: 'L' });
        if (difficulty === 'full') {
          left.push({ midi: root + 7, time: h.at, dur: h.len, hand: 'L' });
          if (h.len >= beat * 3.5) {
            const third = fold(h.c.root + shift + (h.c.minor ? 3 : 4) + 48, root + 1, root + 12);
            left.push({ midi: third, time: h.at + beat * 2, dur: beat * 2, hand: 'L' });
          }
        }
      }
    }
  }
  legato(left, bar, true);

  // --- complet : une note d'accord sous la mélodie sur les temps forts
  if (difficulty === 'full') {
    const extra: Note[] = [];
    for (const m of right) {
      const ph = ((m.time - a.offset) / beat) % 2;
      if (Math.min(ph, 2 - ph) > 0.05) continue;
      const c = a.chords.find((x) => m.time >= x.start - 1e-3 && m.time < x.end);
      if (!c) continue;
      const tones = [c.root, c.root + (c.minor ? 3 : 4), c.root + 7].map((p) => (p + shift + 120) % 12);
      for (let d = 3; d <= 9; d++) {
        const cand = m.midi - d;
        if (tones.includes(cand % 12) && cand >= 55) {
          extra.push({ midi: cand, time: m.time, dur: Math.min(m.dur, beat * 2), hand: 'R' });
          break;
        }
      }
    }
    right.push(...extra);
  }
  const notes = [...right, ...left].sort((x, y) => x.time - y.time || x.midi - y.midi);
  return { notes, transpose: shift };
}

/** Durées : chaque note s'arrête avant la suivante de la même main (sauf accords). */
/**
 * Mélodie hybride : là où personne ne chante pendant au moins une demi-mesure (intro, pont
 * instrumental…), on reprend la mélodie jouée par les instruments, pour ne pas laisser la main
 * droite sans rien pendant que la musique continue.
 */
function fillFromMix(vocal: RawNote[], mix: RawNote[], a: Analysis, bar: number): RawNote[] {
  const out = [...vocal];
  const starts = [a.raw[0]?.time ?? 0, ...vocal.map((n) => n.time + n.dur)];
  const ends = [...vocal.map((n) => n.time), a.duration];
  for (let i = 0; i < starts.length; i++) {
    const g0 = starts[i] + 0.05;
    const g1 = ends[i] - 0.05;
    if (g1 - g0 < bar / 2) continue;
    out.push(...mix.filter((n) => n.time >= g0 && n.time + Math.min(n.dur, 0.3) <= g1));
  }
  return out.sort((x, y) => x.time - y.time);
}

/** Prolonge une note jusqu'à la suivante si le blanc entre les deux est court (< 2 temps). */
function fillGaps(notes: Note[], beat: number) {
  for (let i = 0; i + 1 < notes.length; i++) {
    let j = i + 1;
    while (j < notes.length && notes[j].time - notes[i].time < 1e-3) j++;
    if (j >= notes.length) break;
    const gap = notes[j].time - (notes[i].time + notes[i].dur);
    if (gap > 0 && gap < beat * 2) notes[i].dur = (notes[j].time - notes[i].time) * 0.95;
  }
}

function legato(notes: Note[], maxDur: number, chordsOk = false) {
  notes.sort((x, y) => x.time - y.time || x.midi - y.midi);
  for (let i = 0; i < notes.length; i++) {
    let j = i + 1;
    while (j < notes.length && notes[j].time - notes[i].time < 1e-3) j++;
    let d = Math.min(notes[i].dur, maxDur);
    if (j < notes.length) d = Math.min(d, notes[j].time - notes[i].time);
    if (!chordsOk && j === i + 1) d = Math.min(d, maxDur);
    notes[i].dur = Math.max(0.08, d * 0.95);
  }
}
