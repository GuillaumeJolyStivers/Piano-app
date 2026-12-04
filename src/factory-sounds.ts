/**
 * Banque de sons prêts à jouer, construits avec le moteur de l'éditeur de sons (ondes, FM, filtre,
 * tables d'ondes…). Ils apparaissent dans tous les menus de sons, rangés par familles, et servent
 * de point de départ dans l'éditeur de sons (« Partir d'un son de la banque »).
 * Identifiant d'un son : « c:f-<clé> ». `gm` : instrument General MIDI le plus proche (export MIDI).
 */
import type { Patch } from './synth';

export interface FactorySound {
  key: string;
  label: string;
  group: string;
  gm: number;
  patch: Partial<Patch>;
}

const KEYS = 'Claviers';
const PERC = 'Percussions mélodiques';
const ORCH = 'Orchestre';
const CHOIR = 'Chœurs et voix';
const ELEC = 'Électro : basses, leads, plucks';
const PADS = 'Nappes et ambiances';
const RETRO = 'Ordinateurs et consoles 80-90';
const FX = 'Effets sonores';
const KICKS = 'Électro : kicks et percussions';

export const FACTORY: FactorySound[] = [
  // --- Claviers
  { key: 'epfm', label: 'Piano électrique FM (années 80)', group: KEYS, gm: 5, patch: { wave1: 'sine', wave2: 'sine', oct2: 0, detune2: 5, mix2: 0.35, fm: 1.4, fmRatio: 1, cutoff: 1, attack: 0.002, decay: 2.2, sustain: 0, release: 0.35, chorus: 0.5, reverb: 0.45, volume: 1 } },
  { key: 'wurli', label: 'Wurlitzer', group: KEYS, gm: 4, patch: { wave1: 'triangle', wave2: 'pulse25', oct2: 0, detune2: 0, mix2: 0.3, fm: 0.4, fmRatio: 1, cutoff: 0.55, fenv: 0.5, fdecay: 0.25, attack: 0.003, decay: 1.8, sustain: 0.12, release: 0.2, chorus: 0.3, reverb: 0.35, volume: 1.6 } },
  { key: 'clavinet', label: 'Clavinet (funk)', group: KEYS, gm: 7, patch: { wave1: 'pulse12', wave2: 'sawtooth', oct2: 0, detune2: 4, mix2: 0.4, cutoff: 0.35, reso: 4, fenv: 0.8, fdecay: 0.12, attack: 0.001, decay: 0.6, sustain: 0.3, release: 0.05, reverb: 0.15, volume: 2.9 } },
  { key: 'toypiano', label: 'Piano jouet', group: KEYS, gm: 8, patch: { wave1: 'sine', oct1: 1, fm: 2.4, fmRatio: 4.2, cutoff: 1, attack: 0.001, decay: 0.7, sustain: 0, release: 0.3, reverb: 0.4, volume: 1.9 } },
  { key: 'jazzorgan', label: 'Orgue jazz (tirettes)', group: KEYS, gm: 17, patch: { level1: 0, wt: 'organ', wtPos: 0.6, cutoff: 1, attack: 0.005, decay: 0.1, sustain: 1, release: 0.05, vibDepth: 0.08, vibRate: 6.5, vibDelay: 0, chorus: 0.7, reverb: 0.3, volume: 0.95 } },
  { key: 'church', label: "Orgue d'église", group: KEYS, gm: 19, patch: { level1: 0, wt: 'organ', wtPos: 1, sub: 0.4, unison: 2, spread: 4, cutoff: 0.9, attack: 0.08, decay: 0.2, sustain: 1, release: 0.6, reverb: 1.6, volume: 1.65 } },
  { key: 'accordion', label: 'Accordéon (musette)', group: KEYS, gm: 21, patch: { wave1: 'sawtooth', unison: 2, spread: 14, wave2: 'pulse25', oct2: 0, detune2: -10, mix2: 0.5, cutoff: 0.6, reso: 1.5, attack: 0.04, decay: 0.2, sustain: 1, release: 0.1, vibDepth: 0, reverb: 0.3, volume: 1.75 } },
  // --- Percussions mélodiques
  { key: 'vibes', label: 'Vibraphone', group: PERC, gm: 11, patch: { wave1: 'sine', wave2: 'sine', oct2: 2, detune2: 0, mix2: 0.12, fm: 0.35, fmRatio: 4, cutoff: 1, attack: 0.002, decay: 3, sustain: 0, release: 1, chorus: 0.35, reverb: 0.6, volume: 0.9 } },
  { key: 'glock', label: 'Glockenspiel', group: PERC, gm: 9, patch: { wave1: 'sine', oct1: 1, fm: 1.2, fmRatio: 2.76, cutoff: 1, attack: 0.001, decay: 1.5, sustain: 0, release: 0.8, reverb: 0.7, volume: 1.35 } },
  { key: 'steeldrum', label: 'Steel drum (Caraïbes)', group: PERC, gm: 114, patch: { wave1: 'sine', wave2: 'sine', oct2: 1, detune2: 8, mix2: 0.4, fm: 0.8, fmRatio: 1, drop: 1, dropTime: 0.02, cutoff: 1, attack: 0.002, decay: 0.9, sustain: 0, release: 0.3, reverb: 0.4, volume: 2.2 } },
  { key: 'kalimba', label: 'Kalimba', group: PERC, gm: 108, patch: { wave1: 'sine', fm: 0.8, fmRatio: 5.4, cutoff: 1, attack: 0.001, decay: 0.8, sustain: 0, release: 0.4, reverb: 0.45, volume: 1.8 } },
  { key: 'xylo', label: 'Xylophone', group: PERC, gm: 13, patch: { wave1: 'triangle', oct1: 1, fm: 1, fmRatio: 3, cutoff: 1, attack: 0.001, decay: 0.35, sustain: 0, release: 0.15, reverb: 0.4, volume: 2.75 } },
  { key: 'tubular', label: 'Cloches tubulaires', group: PERC, gm: 14, patch: { level1: 0, wt: 'bell', wtPos: 0.9, fm: 0.6, fmRatio: 2.4, cutoff: 1, attack: 0.002, decay: 4, sustain: 0, release: 2, reverb: 1.2, volume: 1.1 } },
  // --- Orchestre : vents et cordes
  { key: 'recorder', label: 'Flûte à bec', group: ORCH, gm: 74, patch: { wave1: 'triangle', noise: 0.12, cutoff: 0.6, attack: 0.04, decay: 0.2, sustain: 1, release: 0.1, vibDepth: 0.12, vibRate: 5, vibDelay: 0.4, reverb: 0.5, volume: 1.15 } },
  { key: 'clarinet', label: 'Clarinette', group: ORCH, gm: 71, patch: { level1: 0, wt: 'odd', wtPos: 0.35, cutoff: 0.55, attack: 0.05, decay: 0.2, sustain: 1, release: 0.1, vibDepth: 0.05, vibDelay: 0.5, reverb: 0.4, volume: 0.75 } },
  { key: 'oboe', label: 'Hautbois', group: ORCH, gm: 68, patch: { wave1: 'pulse12', wave2: 'sawtooth', oct2: 0, detune2: 0, mix2: 0.3, cutoff: 0.6, reso: 3, attack: 0.05, decay: 0.2, sustain: 1, release: 0.08, vibDepth: 0.1, vibDelay: 0.3, reverb: 0.4, volume: 1.9 } },
  { key: 'trumpet', label: 'Trompette', group: ORCH, gm: 56, patch: { wave1: 'sawtooth', cutoff: 0.4, reso: 2, fenv: 0.6, fdecay: 0.12, attack: 0.03, decay: 0.2, sustain: 0.85, release: 0.1, drop: -1, dropTime: 0.05, vibDepth: 0.1, vibDelay: 0.4, reverb: 0.4, volume: 1.4 } },
  { key: 'sax', label: 'Saxophone', group: ORCH, gm: 65, patch: { wave1: 'sawtooth', wave2: 'pulse25', oct2: 0, detune2: 0, mix2: 0.5, noise: 0.08, cutoff: 0.45, reso: 4, fenv: 0.3, fdecay: 0.2, attack: 0.04, decay: 0.3, sustain: 0.9, release: 0.12, drop: -1.5, dropTime: 0.08, vibDepth: 0.15, vibRate: 5, vibDelay: 0.35, reverb: 0.5, volume: 1.65 } },
  { key: 'violin', label: 'Violon', group: ORCH, gm: 40, patch: { wave1: 'sawtooth', unison: 2, spread: 6, cutoff: 0.65, reso: 1.5, attack: 0.12, decay: 0.3, sustain: 1, release: 0.3, vibDepth: 0.2, vibRate: 5.8, vibDelay: 0.3, chorus: 0.2, reverb: 0.7, volume: 1.15 } },
  { key: 'cello', label: 'Violoncelle', group: ORCH, gm: 42, patch: { wave1: 'sawtooth', unison: 2, spread: 5, sub: 0.2, cutoff: 0.45, reso: 1.5, attack: 0.15, decay: 0.3, sustain: 1, release: 0.35, vibDepth: 0.18, vibRate: 5, vibDelay: 0.3, reverb: 0.7, volume: 1.45 } },
  { key: 'pizz', label: 'Cordes pizzicato', group: ORCH, gm: 45, patch: { wave1: 'sawtooth', unison: 2, spread: 8, cutoff: 0.35, fenv: 0.5, fdecay: 0.08, attack: 0.002, decay: 0.5, sustain: 0, release: 0.2, reverb: 0.7, volume: 1.7 } },
  // --- Chœurs et voix
  { key: 'aah', label: 'Chœur « aah »', group: CHOIR, gm: 52, patch: { level1: 0, wt: 'formant', wtPos: 0, unison: 5, spread: 14, cutoff: 0.8, attack: 0.3, decay: 0.3, sustain: 1, release: 0.6, vibDepth: 0.1, vibDelay: 0.3, chorus: 0.7, reverb: 1, volume: 1.2 } },
  { key: 'ooh', label: 'Chœur « ooh »', group: CHOIR, gm: 53, patch: { level1: 0, wt: 'formant', wtPos: 0.8, unison: 5, spread: 12, cutoff: 0.6, attack: 0.3, decay: 0.3, sustain: 1, release: 0.6, vibDepth: 0.1, vibDelay: 0.3, chorus: 0.7, reverb: 1, volume: 0.9 } },
  { key: 'talkbox', label: 'Voix qui parle (talkbox)', group: CHOIR, gm: 85, patch: { level1: 0, wt: 'formant', wtPos: 0.1, wtLfo: 0.6, wtLfoRate: 2, wave2: 'sawtooth', oct2: 0, detune2: 0, mix2: 0.3, cutoff: 0.8, reso: 2, attack: 0.01, decay: 0.3, sustain: 0.9, release: 0.15, reverb: 0.3, volume: 1.8 } },
  // --- Électro
  { key: 'acid', label: 'Basse acide (façon TB-303)', group: ELEC, gm: 38, patch: { wave1: 'sawtooth', cutoff: 0.15, reso: 14, fenv: 0.9, fdecay: 0.18, attack: 0.002, decay: 0.3, sustain: 0.5, release: 0.06, echo: 0.15, reverb: 0.05, volume: 1.35 } },
  { key: 'subbass', label: 'Sub basse', group: ELEC, gm: 38, patch: { wave1: 'sine', wave2: 'triangle', oct2: 0, detune2: 0, mix2: 0.25, cutoff: 0.5, attack: 0.005, decay: 0.2, sustain: 1, release: 0.1, reverb: 0, volume: 0.85 } },
  { key: 'fmbass', label: 'Basse FM (années 80)', group: ELEC, gm: 39, patch: { wave1: 'sine', fm: 2, fmRatio: 1, sub: 0.3, cutoff: 0.8, attack: 0.002, decay: 0.5, sustain: 0.35, release: 0.1, reverb: 0.05, volume: 2.25 } },
  { key: 'wobble', label: 'Basse wobble (dubstep)', group: ELEC, gm: 39, patch: { level1: 0, wt: 'growl', wtPos: 0.2, wtLfo: 0.7, wtLfoRate: 3, sub: 0.6, cutoff: 0.7, reso: 3, attack: 0.005, decay: 0.2, sustain: 1, release: 0.1, reverb: 0.1, volume: 1.25 } },
  { key: 'reese', label: 'Basse reese (drum & bass)', group: ELEC, gm: 39, patch: { wave1: 'sawtooth', unison: 2, spread: 25, wave2: 'sawtooth', oct2: 0, detune2: -18, mix2: 0.8, sub: 0.4, cutoff: 0.3, reso: 2, attack: 0.005, decay: 0.2, sustain: 1, release: 0.15, chorus: 0.3, reverb: 0.15, volume: 1.6 } },
  { key: 'hoover', label: 'Hoover (rave années 90)', group: ELEC, gm: 87, patch: { wave1: 'pulse25', unison: 7, spread: 35, sub: 0.3, drop: -5, dropTime: 0.2, cutoff: 0.7, attack: 0.02, decay: 0.3, sustain: 1, release: 0.4, chorus: 1, reverb: 0.5, volume: 0.85 } },
  { key: 'trancelead', label: 'Lead trance (supersaw)', group: ELEC, gm: 81, patch: { wave1: 'sawtooth', unison: 7, spread: 25, wave2: 'sawtooth', oct2: 1, detune2: 0, mix2: 0.3, cutoff: 0.8, attack: 0.005, decay: 0.5, sustain: 0.8, release: 0.3, chorus: 0.4, echo: 0.3, reverb: 0.7, volume: 1.2 } },
  { key: 'trancepluck', label: 'Pluck trance', group: ELEC, gm: 81, patch: { wave1: 'sawtooth', unison: 5, spread: 18, cutoff: 0.25, reso: 3, fenv: 0.9, fdecay: 0.15, attack: 0.001, decay: 0.3, sustain: 0, release: 0.2, echo: 0.35, reverb: 0.6, volume: 1.1 } },
  { key: 'chiplead', label: 'Lead chiptune', group: ELEC, gm: 80, patch: { wave1: 'pulse25', bits: 8, cutoff: 1, attack: 0.002, decay: 0.2, sustain: 0.8, release: 0.05, vibDepth: 0.25, vibRate: 6, vibDelay: 0.25, reverb: 0.15, volume: 1.4 } },
  { key: 'synclead', label: 'Lead sync (mordant)', group: ELEC, gm: 81, patch: { level1: 0, wt: 'sync', wtPos: 0, wtEnv: 0.8, wtEnvTime: 0.5, unison: 3, spread: 10, cutoff: 0.9, attack: 0.005, decay: 0.3, sustain: 0.9, release: 0.2, echo: 0.2, reverb: 0.4, volume: 1.55 } },
  { key: 'hslead', label: 'Lead hardstyle (screech)', group: ELEC, gm: 81, patch: { level1: 0, wt: 'sync', wtPos: 0.3, wtLfo: 0.5, wtLfoRate: 6, unison: 5, spread: 25, cutoff: 0.85, reso: 3, attack: 0.005, decay: 0.3, sustain: 0.9, release: 0.2, chorus: 0.4, reverb: 0.5, volume: 1.4 } },
  { key: 'revbass', label: 'Basse reverse (hardstyle)', group: ELEC, gm: 39, patch: { level1: 0, wt: 'analog', wtPos: 0.8, wtWarp: 'fold', wtWarpAmt: 0.5, sub: 0.4, cutoff: 0.45, reso: 2, attack: 0.12, decay: 0.05, sustain: 1, release: 0.03, reverb: 0.1, volume: 1.25 } },
  { key: 'psybass', label: 'Basse psytrance (roulante)', group: ELEC, gm: 39, patch: { wave1: 'sawtooth', cutoff: 0.18, reso: 6, fenv: 0.7, fdecay: 0.08, attack: 0.001, decay: 0.12, sustain: 0, release: 0.05, reverb: 0, volume: 1.95 } },
  { key: 'neuro', label: 'Basse neuro (drum & bass)', group: ELEC, gm: 39, patch: { level1: 0, wt: 'growl', wtPos: 0.5, wtLfo: 0.8, wtLfoRate: 8, wtWarp: 'fold', wtWarpAmt: 0.4, sub: 0.4, cutoff: 0.6, reso: 4, attack: 0.003, decay: 0.2, sustain: 1, release: 0.1, reverb: 0.05, volume: 1.55 } },
  { key: 'futurepluck', label: 'Pluck future bass', group: ELEC, gm: 81, patch: { wave1: 'sawtooth', unison: 7, spread: 30, wave2: 'sawtooth', oct2: 1, detune2: 0, mix2: 0.3, cutoff: 0.3, reso: 2, fenv: 0.8, fdecay: 0.25, attack: 0.002, decay: 0.5, sustain: 0.2, release: 0.3, chorus: 0.7, reverb: 0.6, volume: 1.1 } },
  { key: 'ravestab', label: 'Stab rave (orgue M1)', group: ELEC, gm: 17, patch: { level1: 0, wt: 'organ', wtPos: 0.35, cutoff: 0.8, attack: 0.002, decay: 0.35, sustain: 0.1, release: 0.15, chorus: 0.5, reverb: 0.4, volume: 2.3 } },
  // --- Électro : kicks et percussions (la touche jouée donne la hauteur du kick)
  { key: 'zaagkick', label: 'Kick zaag (hardstyle)', group: KICKS, gm: 118, patch: { level1: 0, wt: 'analog', wtPos: 0.9, wtWarp: 'fold', wtWarpAmt: 0.7, sub: 0.5, drop: 36, dropTime: 0.04, cutoff: 0.55, reso: 3, attack: 0.001, decay: 0.5, sustain: 0.25, release: 0.12, reverb: 0.1, volume: 3 } },
  { key: 'kick808', label: 'Kick 808 (grave tenu)', group: KICKS, gm: 118, patch: { wave1: 'sine', drop: 24, dropTime: 0.05, cutoff: 1, attack: 0.001, decay: 1.5, sustain: 0, release: 0.3, reverb: 0, volume: 1.35 } },
  { key: 'gabber', label: 'Kick gabber (saturé)', group: KICKS, gm: 118, patch: { wave1: 'square', drop: 36, dropTime: 0.05, bits: 5, cutoff: 0.45, reso: 4, attack: 0.001, decay: 0.35, sustain: 0.15, release: 0.08, reverb: 0.05, volume: 1.95 } },
  { key: 'technokick', label: 'Kick techno', group: KICKS, gm: 118, patch: { wave1: 'sine', wave2: 'triangle', oct2: 0, detune2: 0, mix2: 0.2, drop: 30, dropTime: 0.03, cutoff: 1, attack: 0.001, decay: 0.3, sustain: 0, release: 0.1, reverb: 0.05, volume: 2.75 } },
  { key: 'donk', label: 'Donk (hard bounce)', group: KICKS, gm: 118, patch: { wave1: 'sine', fm: 1.5, fmRatio: 1.5, drop: 12, dropTime: 0.02, cutoff: 1, attack: 0.001, decay: 0.25, sustain: 0, release: 0.1, reverb: 0.15, volume: 2.65 } },
  { key: 'clap', label: 'Clap électro', group: KICKS, gm: 118, patch: { wave1: 'sine', level1: 0.1, noise: 1, filter: 'bandpass', cutoff: 0.65, reso: 2, attack: 0.001, decay: 0.15, sustain: 0, release: 0.1, reverb: 0.4, volume: 2.75 } },
  { key: 'esnare', label: 'Caisse claire électro', group: KICKS, gm: 118, patch: { wave1: 'triangle', level1: 0.5, noise: 0.9, drop: 12, dropTime: 0.03, cutoff: 0.75, attack: 0.001, decay: 0.18, sustain: 0, release: 0.1, reverb: 0.25, volume: 3.6 } },
  { key: 'ehat', label: 'Charleston électro', group: KICKS, gm: 118, patch: { level1: 0, noise: 1, filter: 'highpass', cutoff: 0.92, reso: 1, attack: 0.001, decay: 0.05, sustain: 0, release: 0.04, reverb: 0.1, volume: 1.9 } },
  { key: 'simmons', label: 'Tom électro (Simmons)', group: KICKS, gm: 118, patch: { wave1: 'sine', noise: 0.1, drop: 12, dropTime: 0.15, cutoff: 1, attack: 0.001, decay: 0.4, sustain: 0, release: 0.2, reverb: 0.3, volume: 2.75 } },
  { key: 'riser', label: 'Montée (bruit blanc)', group: KICKS, gm: 122, patch: { level1: 0.2, noise: 1, filter: 'bandpass', cutoff: 0.55, reso: 2, attack: 2, decay: 0.5, sustain: 1, release: 0.6, reverb: 0.8, volume: 4 } },
  // --- Nappes et ambiances
  { key: 'crystal', label: 'Nappe cristal', group: PADS, gm: 98, patch: { level1: 0, wt: 'bell', wtPos: 0.3, wtLfo: 0.4, wtLfoRate: 0.2, unison: 3, spread: 10, cutoff: 1, attack: 0.6, decay: 1, sustain: 0.8, release: 2, chorus: 0.6, echo: 0.3, reverb: 1.5, volume: 0.8 } },
  { key: 'warmpad', label: 'Nappe chaude (analogique)', group: PADS, gm: 89, patch: { wave1: 'sawtooth', unison: 5, spread: 12, sub: 0.2, cutoff: 0.35, attack: 1, decay: 1, sustain: 1, release: 1.5, chorus: 0.8, reverb: 1, volume: 1.5 } },
  { key: 'icepad', label: 'Nappe glaciale', group: PADS, gm: 92, patch: { level1: 0, wt: 'digital', wtPos: 0.6, wtLfo: 0.3, wtLfoRate: 0.15, filter: 'highpass', cutoff: 0.25, attack: 1.5, decay: 1, sustain: 1, release: 2, chorus: 0.5, echo: 0.3, reverb: 1.6, volume: 2 } },
  { key: 'drone', label: 'Drone (bourdon qui évolue)', group: PADS, gm: 95, patch: { level1: 0, wt: 'reso', wtPos: 0, wtLfo: 1, wtLfoRate: 0.08, sub: 0.5, unison: 3, spread: 8, cutoff: 0.8, attack: 2, decay: 1, sustain: 1, release: 3, reverb: 1.5, volume: 2.75 } },
  { key: 'breath', label: 'Nappe de souffle', group: PADS, gm: 91, patch: { wave1: 'sine', level1: 0.4, noise: 0.7, filter: 'bandpass', cutoff: 0.5, reso: 3, attack: 1.2, decay: 1, sustain: 1, release: 1.5, chorus: 0.5, reverb: 1.2, volume: 4 } },
  { key: 'sweeppad', label: 'Nappe qui s’ouvre (balayage)', group: PADS, gm: 96, patch: { level1: 0, wt: 'sweep', wtPos: 0, wtEnv: 1, wtEnvTime: 3, unison: 5, spread: 14, cutoff: 0.9, attack: 0.8, decay: 1, sustain: 1, release: 2, chorus: 0.7, reverb: 1.3, volume: 0.8 } },
  // --- Ordinateurs et consoles
  { key: 'atari2600', label: 'Atari 2600 (TIA)', group: RETRO, gm: 80, patch: { wave1: 'pulse12', bits: 4, cutoff: 1, attack: 0.001, decay: 0.1, sustain: 0.9, release: 0.02, reverb: 0, volume: 1.6 } },
  { key: 'megadrive', label: 'Mega Drive (FM YM2612)', group: RETRO, gm: 81, patch: { wave1: 'sine', wave2: 'square', oct2: 0, detune2: 0, mix2: 0.15, fm: 3, fmRatio: 1, bits: 9, cutoff: 0.9, attack: 0.002, decay: 0.6, sustain: 0.5, release: 0.1, reverb: 0.15, volume: 1.3 } },
  { key: 'pcengine', label: 'PC Engine (ondes 5 bits)', group: RETRO, gm: 80, patch: { level1: 0, wt: 'harm', wtPos: 0.4, bits: 5, cutoff: 1, attack: 0.002, decay: 0.3, sustain: 0.8, release: 0.05, reverb: 0.1, volume: 1.25 } },
  { key: 'nestri', label: 'NES · canal triangle', group: RETRO, gm: 80, patch: { wave1: 'triangle', bits: 4, cutoff: 1, attack: 0.001, decay: 0.1, sustain: 1, release: 0.02, reverb: 0, volume: 1 } },
  { key: 'gbwave', label: "Game Boy · canal d'onde", group: RETRO, gm: 80, patch: { level1: 0, wt: 'digital', wtPos: 0.3, bits: 4, cutoff: 1, attack: 0.001, decay: 0.1, sustain: 0.9, release: 0.03, reverb: 0.05, volume: 0.9 } },
  { key: 'snesstrings', label: 'Cordes 16-bit (console SNES)', group: RETRO, gm: 48, patch: { wave1: 'sawtooth', unison: 3, spread: 10, bits: 10, cutoff: 0.45, attack: 0.2, decay: 0.5, sustain: 1, release: 0.4, echo: 0.4, reverb: 1, volume: 1.35 } },
  // --- Effets sonores
  { key: 'drops', label: "Gouttes d'eau", group: FX, gm: 98, patch: { wave1: 'sine', drop: -12, dropTime: 0.05, cutoff: 1, attack: 0.001, decay: 0.12, sustain: 0, release: 0.1, echo: 0.4, reverb: 0.8, volume: 3 } },
  { key: 'boing', label: 'Boing (ressort)', group: FX, gm: 115, patch: { wave1: 'triangle', drop: 12, dropTime: 0.3, vibDepth: 1.5, vibRate: 12, vibDelay: 0, cutoff: 1, attack: 0.001, decay: 0.5, sustain: 0, release: 0.2, reverb: 0.2, volume: 2.75 } },
  { key: 'ufo', label: 'Ovni (thérémine)', group: FX, gm: 102, patch: { wave1: 'sine', drop: -3, dropTime: 0.3, vibDepth: 0.6, vibRate: 6, vibDelay: 0.1, cutoff: 1, attack: 0.15, decay: 0.3, sustain: 1, release: 0.4, echo: 0.3, reverb: 1, volume: 0.85 } },
  { key: 'coin', label: 'Pièce de jeu vidéo', group: FX, gm: 80, patch: { wave1: 'square', drop: -5, dropTime: 0.06, bits: 6, cutoff: 1, attack: 0.001, decay: 0.4, sustain: 0, release: 0.1, reverb: 0.1, volume: 2.1 } },
  { key: 'siren', label: 'Sirène', group: FX, gm: 81, patch: { wave1: 'sawtooth', wave2: 'square', oct2: 0, detune2: 0, mix2: 0.4, vibDepth: 4, vibRate: 0.8, vibDelay: 0, cutoff: 0.6, attack: 0.05, decay: 0.2, sustain: 1, release: 0.3, reverb: 0.5, volume: 1.05 } },
];
