/**
 * Mélodie chantée : suivi de la hauteur de la voix (SwiftF0, licence MIT, modèle de 135 ko) sur
 * la piste « chant » séparée, puis découpage en notes. Basic Pitch, fait pour les instruments,
 * rate une bonne partie du chant (vibrato, glissés, voix « entre deux notes ») ; SwiftF0 suit la
 * voix elle-même.
 *
 * Le découpage en notes reprend celui de SwiftF0 (segment_notes) : programmation dynamique qui
 * choisit des notes de hauteur fixe et des silences au coût total minimal.
 */
import type { RawNote } from './arrange';
import { SWIFT } from './voice-config';

export { SWIFT };

/** Réglages du découpage en notes */
export const VOICE = { holdMs: 80, minDur: 0.08, minConf: 0.55, bias: 0.3, split: 0 };

export interface PitchTrack {
  pitch: Float32Array; // Hz (0 : pas de hauteur)
  confidence: Float32Array; // 0..1
  loudness: Float32Array; // dB
}

/** Intensité (dB) des 32 ms autour de chaque trame, et confiance mise à 0 dans les silences numériques. */
export function finishTrack(audio: Float32Array, pitch: Float32Array, confidence: Float32Array): PitchTrack {
  const n = confidence.length;
  const loud = new Float32Array(n);
  let prevPow = 0;
  for (let f = 0; f < n; f++) {
    let pow = 0;
    let peak = 0;
    for (let i = f * SWIFT.hop, e = Math.min(audio.length, (f + 1) * SWIFT.hop); i < e; i++) {
      pow += audio[i] * audio[i];
      peak = Math.max(peak, Math.abs(audio[i]));
    }
    if (peak < SWIFT.silencePeak) confidence[f] = 0;
    loud[f] = 20 * Math.log10(Math.max(Math.sqrt((prevPow + pow) / 512), 1e-7));
    prevPow = pow;
  }
  return { pitch, confidence, loudness: loud };
}

/** Décalage d'accordage de la voix (en demi-tons, -0,5..0,5), d'après les trames sûres. */
export function voiceTuning(t: PitchTrack): number {
  let re = 0;
  let im = 0;
  for (let f = 0; f < t.pitch.length; f++) {
    const c = t.confidence[f];
    if (c < 0.8 || t.pitch[f] <= 0) continue;
    const m = 69 + 12 * Math.log2(t.pitch[f] / 440);
    const d = m - Math.round(m);
    re += c * Math.cos(2 * Math.PI * d);
    im += c * Math.sin(2 * Math.PI * d);
  }
  return re || im ? Math.atan2(im, re) / (2 * Math.PI) : 0;
}

/** Découpage en notes (même méthode que swift_f0.segment_notes). Temps en secondes. */
export function segmentNotes(t: PitchTrack, holdMs = VOICE.holdMs): { start: number; end: number; midi: number; conf: number }[] {
  const n = t.pitch.length;
  const period = SWIFT.hop / SWIFT.sampleRate;
  const m = new Float64Array(n);
  const w = new Float64Array(n);
  const muSet = new Set<number>();
  for (let f = 0; f < n; f++) {
    if (t.pitch[f] > 0 && Number.isFinite(t.pitch[f])) {
      m[f] = 69 + 12 * Math.log2(t.pitch[f] / 440);
      w[f] = t.confidence[f];
      muSet.add(Math.floor(m[f] * 100 + 0.5) / 100);
    }
  }
  if (!muSet.size) return [];
  // coût de chaque trame hors note : voix absente (logit de la confiance) + trame plus faible que ses voisines
  const q = new Float64Array(n);
  const L = t.loudness;
  const at = (i: number) => L[i < 0 ? -i - 1 : i >= n ? 2 * n - i - 1 : i]; // bord « symétrique » comme numpy
  for (let f = 0; f < n; f++) {
    // bias > 0 : les trames peu sûres (voix noyée dans les chœurs) comptent davantage comme du chant
    const cc = Math.min(0.99, Math.max(0.01, w[f] > 0 ? w[f] + VOICE.bias : 0));
    let left = -Infinity;
    let right = -Infinity;
    for (let j = 0; j < 5; j++) {
      left = Math.max(left, at(f - 4 + j));
      right = Math.max(right, at(f + j));
    }
    q[f] = -Math.log(cc / (1 - cc)) + Math.max(0, Math.min(left, right) - L[f] - 10 * Math.log10(2));
  }
  const mu = Float64Array.from([...muSet].sort((a, b) => a - b));
  const K = mu.length;
  const beta = holdMs / 1000 / period;
  const vn = new Float64Array(K).fill(Infinity);
  const noteStart = new Int32Array(K);
  const back = new Int32Array(n + 1);
  const kind = new Int32Array(n + 1).fill(-1);
  let best = 0;
  for (let f = 0; f < n; f++) {
    const start = best + beta;
    let jBest = 0;
    let vBest = Infinity;
    const mf = m[f];
    const wf = w[f];
    const qf = q[f];
    for (let j = 0; j < K; j++) {
      if (start < vn[j]) {
        vn[j] = start;
        noteStart[j] = f;
      }
      vn[j] += Math.min(Math.abs(mu[j] - mf), 2) * wf + qf;
      if (vn[j] < vBest) {
        vBest = vn[j];
        jBest = j;
      }
    }
    if (vBest < best) {
      best = vBest;
      back[f + 1] = noteStart[jBest];
      kind[f + 1] = jBest;
    } else back[f + 1] = f;
  }
  const notes: { start: number; end: number; midi: number; conf: number }[] = [];
  for (let b = n; b > 0; ) {
    const a = back[b];
    if (kind[b] >= 0) {
      let cs = 0;
      for (let f = a; f < b; f++) cs += t.confidence[f];
      notes.push({ start: a * period, end: (b - 1) * period + period, midi: mu[kind[b]], conf: cs / Math.max(1, b - a) });
    }
    b = a;
  }
  return notes.reverse();
}

/** Notes chantées prêtes pour l'analyse : accordage compensé, notes trop courtes ou incertaines retirées. */
export function voiceNotes(t: PitchTrack): RawNote[] {
  const tune = voiceTuning(t);
  return splitSyllables(segmentNotes(t), t)
    .filter((n) => n.end - n.start >= VOICE.minDur && n.conf + VOICE.bias >= VOICE.minConf)
    .map((n) => {
      const m = n.midi - tune;
      return { midi: Math.round(m), time: n.start, dur: n.end - n.start, amp: Math.min(1, n.conf), bend: m - Math.round(m) };
    });
}

/**
 * Syllabes chantées sur la même note : le découpage par hauteur les réunit en une seule note longue.
 * On les sépare là où le volume creuse nettement entre deux syllabes (VOICE.split dB ; 0 : jamais).
 */
function splitSyllables(notes: { start: number; end: number; midi: number; conf: number }[], t: PitchTrack) {
  if (!VOICE.split) return notes;
  const period = SWIFT.hop / SWIFT.sampleRate;
  const minGap = Math.round(0.08 / period); // syllabes d'au moins 80 ms
  const out: typeof notes = [];
  for (const n of notes) {
    const f0 = Math.round(n.start / period);
    const f1 = Math.round(n.end / period);
    if (f1 - f0 < 2 * minGap) {
      out.push(n);
      continue;
    }
    // volume lissé sur 3 trames
    const L = (f: number) => (t.loudness[f - 1] + t.loudness[f] + t.loudness[f + 1]) / 3;
    let a = f0;
    for (let f = f0 + minGap; f <= f1 - minGap; f++) {
      if (f - a < minGap) continue;
      if (!(L(f) <= L(f - 1) && L(f) <= L(f + 1))) continue; // creux local
      let before = -Infinity;
      for (let k = a; k < f; k++) before = Math.max(before, L(k));
      let after = -Infinity;
      for (let k = f + 1; k <= Math.min(f1 - 1, f + minGap * 3); k++) after = Math.max(after, L(k));
      if (before - L(f) >= VOICE.split && after - L(f) >= VOICE.split) {
        out.push({ ...n, start: a * period, end: f * period });
        a = f;
      }
    }
    out.push({ ...n, start: a * period, end: n.end });
  }
  return out;
}

/** Suivi de la voix dans un processus à part (arrêté ensuite). audio : mono, 16 kHz. null en cas d'échec. */
export function trackVoice(audio: Float32Array, onProgress: (p: number) => void): Promise<PitchTrack | null> {
  const w = new Worker(new URL('./voice.worker.ts', import.meta.url), { type: 'module' });
  return new Promise((resolve) => {
    const done = (v: PitchTrack | null) => {
      w.terminate();
      resolve(v);
    };
    w.onmessage = (e: MessageEvent<import('./voice.worker').VoiceMessage>) => {
      const m = e.data;
      if (m.type === 'progress') onProgress(m.pct);
      else if (m.type === 'done') done(finishTrack(audio, m.pitch, m.confidence));
      else {
        console.warn('Suivi de la voix indisponible :', m.message);
        done(null);
      }
    };
    w.onerror = (e) => {
      console.warn('Suivi de la voix indisponible :', e.message);
      done(null);
    };
    const copy = audio.slice();
    w.postMessage({ audio: copy, modelUrl: new URL('swift-f0/model.onnx', document.baseURI).href }, [copy.buffer]);
  });
}
