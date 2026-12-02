// Import direct de la partie « notes » de Basic Pitch, sans charger le moteur d'IA (TensorFlow)
declare module '@spotify/basic-pitch/esm/toMidi.js' {
  export { noteFramesToTime, outputToNotesPoly } from '@spotify/basic-pitch/types/toMidi';
}
