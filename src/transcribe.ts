/**
 * Transcription audio → notes avec le modèle Basic Pitch (Spotify).
 *
 * On n'utilise pas `BasicPitch.evaluateModel` de la bibliothèque : elle envoie tout le morceau
 * d'un coup sur la carte graphique (ce qui fait échouer WebGL avec « failed to compile fragment
 * shader » sur les morceaux longs) et ne libère jamais la mémoire graphique.
 * Ici, on découpe l'audio nous-mêmes en fenêtres de 2 s, envoyées une par une, avec libération
 * de la mémoire après chaque fenêtre, et bascule automatique sur le processeur si WebGL échoue.
 */
import * as tf from '@tensorflow/tfjs';

// Constantes identiques à celles de Basic Pitch (inference.js)
const SAMPLE_RATE = 22050;
const FFT_HOP = 256;
const ANNOTATIONS_FPS = Math.floor(SAMPLE_RATE / FFT_HOP);
const WINDOW = SAMPLE_RATE * 2 - FFT_HOP; // 43844 échantillons
const N_OVERLAP_FRAMES = 30;
const HALF_OVERLAP = N_OVERLAP_FRAMES / 2;
const OVERLAP_SAMPLES = N_OVERLAP_FRAMES * FFT_HOP;
const HOP = WINDOW - OVERLAP_SAMPLES;
const OUTPUTS = ['Identity_1', 'Identity_2', 'Identity']; // frames, onsets, contours

export interface Transcription {
  frames: number[][];
  onsets: number[][];
  contours: number[][];
  backend: string;
}

let modelPromise: Promise<tf.GraphModel> | null = null;

async function pickBackend(): Promise<void> {
  await tf.ready();
  if (tf.getBackend() === 'webgl') {
    // Évite les textures en demi-précision sur certains GPU, source d'erreurs de shaders
    tf.env().set('WEBGL_FORCE_F16_TEXTURES', false);
  }
}

async function switchToCpu(): Promise<void> {
  console.warn('WebGL a échoué, bascule sur le processeur');
  await tf.setBackend('cpu');
  await tf.ready();
}

/** Libère le modèle de détection des notes de la mémoire (petit, mais autant le rendre). */
export async function releaseTranscriber(): Promise<void> {
  const p = modelPromise;
  modelPromise = null;
  if (!p) return;
  try {
    (await p).dispose();
  } catch {
    // déjà libéré
  }
}

export async function transcribe(
  audio: Float32Array,
  onProgress: (pct: number, slow: boolean) => void,
): Promise<Transcription> {
  await pickBackend();
  if (!modelPromise) {
    const url = new URL('basic-pitch/model.json', document.baseURI).href;
    modelPromise = tf.loadGraphModel(url);
    modelPromise.catch(() => (modelPromise = null));
  }
  const model = await modelPromise;

  // Même découpage que Basic Pitch : demi-chevauchement de silence au début, fin complétée par des zéros
  const padded = new Float32Array(OVERLAP_SAMPLES / 2 + audio.length);
  padded.set(audio, OVERLAP_SAMPLES / 2);
  const nWindows = Math.max(1, Math.ceil(padded.length / HOP));
  const nFramesTotal = Math.floor(audio.length * (ANNOTATIONS_FPS / SAMPLE_RATE));

  const run = (w: number) =>
    tf.tidy(() => {
      const chunk = new Float32Array(WINDOW);
      const start = w * HOP;
      chunk.set(padded.subarray(start, Math.min(padded.length, start + WINDOW)));
      const input = tf.tensor3d(chunk, [1, WINDOW, 1]);
      const outs = model.execute(input, OUTPUTS) as tf.Tensor3D[];
      // on retire les trames de chevauchement aux deux bords
      return outs.map((o) => {
        const inner = o.slice([0, HALF_OVERLAP, 0], [-1, o.shape[1] - 2 * HALF_OVERLAP, -1]);
        return inner.reshape([inner.shape[1], inner.shape[2]]) as tf.Tensor2D;
      });
    });

  const result: Transcription = { frames: [], onsets: [], contours: [], backend: tf.getBackend() };
  let produced = 0;
  for (let w = 0; w < nWindows && produced < nFramesTotal; w++) {
    onProgress(w / nWindows, tf.getBackend() === 'cpu');
    let outs: tf.Tensor2D[];
    let data: number[][][];
    try {
      outs = run(w);
      data = await Promise.all(outs.map((t) => t.array()));
    } catch (e) {
      if (tf.getBackend() !== 'webgl') throw e;
      await switchToCpu();
      result.backend = 'cpu';
      outs = run(w);
      data = await Promise.all(outs.map((t) => t.array()));
    }
    outs.forEach((t) => t.dispose());
    const keep = Math.min(data[0].length, nFramesTotal - produced);
    result.frames.push(...data[0].slice(0, keep));
    result.onsets.push(...data[1].slice(0, keep));
    result.contours.push(...data[2].slice(0, keep));
    produced += keep;
    // laisse respirer l'interface (barre de progression)
    await new Promise((r) => setTimeout(r, 0));
  }
  onProgress(1, tf.getBackend() === 'cpu');
  return result;
}
