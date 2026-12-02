/// <reference types="vite/client" />
// Import direct de la partie « notes » de Basic Pitch, sans charger le moteur d'IA (TensorFlow)
declare module '@spotify/basic-pitch/esm/toMidi.js' {
  export { noteFramesToTime, outputToNotesPoly } from '@spotify/basic-pitch/types/toMidi';
}

// demucs-web ne fournit pas de types : seules les fonctions utilisées sont déclarées
declare module 'demucs-web' {
  export const CONSTANTS: {
    SAMPLE_RATE: number;
    TRAINING_SAMPLES: number;
    MODEL_SPEC_BINS: number;
    MODEL_SPEC_FRAMES: number;
    SEGMENT_OVERLAP: number;
  };
  export function prepareModelInput(left: Float32Array, right: Float32Array): { waveform: Float32Array; magSpec: Float32Array };
  export function standaloneMask(freqOutput: Float32Array): unknown[];
  export function standaloneIspec(trackSpec: unknown, targetLength: number): { left: Float32Array; right: Float32Array };
}
