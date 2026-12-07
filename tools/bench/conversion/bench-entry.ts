export { analyze, arrangeSong, chordName, dropQuiet, extractMelody, keyName, mergeFragments, notesFromModel, removeGhosts, stemSensitivity } from '../../../src/analysis';
import { notesFromModel, stemSensitivity } from '../../../src/analysis';
export const stemNotes = (sep: any, s: number) => ({ vocals: notesFromModel(sep.vocals.frames, sep.vocals.onsets, stemSensitivity(s, 'vocals')), bass: notesFromModel(sep.bass.frames, sep.bass.onsets, stemSensitivity(s, 'bass')) });
export { CH, CLEAN, MEL, setMelodyModel } from '../../../src/analysis';
export { onsetEnvelope, BEAT, TEMPO } from '../../../src/tempo';
export { BASS, lowAttacks } from '../../../src/analysis';
export { CN } from '../../../src/chord-net';
export { voiceNotes } from '../../../src/voice';
export { VOX } from '../../../src/analysis';
export { handStats, playabilityText } from '../../../src/playability';
export { VOICE } from '../../../src/voice';

export { ARR, REP } from '../../../src/arranger';
export { segmentNotes, voiceTuning } from '../../../src/voice';
export { scaleOf } from '../../../src/analysis';
export { melodyFeatures, melodyProb, FEATURE_NAMES } from '../../../src/melody-features';
