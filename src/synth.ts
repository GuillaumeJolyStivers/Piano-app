/**
 * Moteur de son de l'app : piano à queue échantillonné + sonorités de synthétiseur.
 * Sert à l'accompagnement (main non travaillée) et, si activé, au son des touches jouées.
 */
import { FACTORY } from './factory-sounds';

/** Sonorités intégrées à l'app */
export type BuiltinSoundId =
  | 'grand' | 'snes' | 'epiano' | 'harpsichord'
  | 'guitar' | 'harp'
  | 'musicbox' | 'marimba'
  | 'strings' | 'flute' | 'organ'
  | 'lead' | 'pad' | 'retro'
  | 'bass' | 'brass'
  | 'supersaw' | 'synthbrass' | 'darkpad' | 'pluck80' | 'synthbass' | 'polysynth' | 'fmbell'
  | 'opn26k' | 'opna86'
  | 'c64' | 'beeper' | 'atarist' | 'gameboy' | 'adlib' | 'amiga' | 'msx';

/** Sonorité : intégrée, ou créée dans l'éditeur de sons (« c:… ») */
export type SoundId = BuiltinSoundId | `c:${string}`;

/** Sonorités proposées, rangées par familles dans la liste */
export const SOUNDS: { id: BuiltinSoundId; label: string; group: string }[] = [
  { id: 'grand', label: 'Piano à queue', group: 'Claviers' },
  { id: 'epiano', label: 'Piano électrique', group: 'Claviers' },
  { id: 'harpsichord', label: 'Clavecin', group: 'Claviers' },
  { id: 'guitar', label: 'Guitare acoustique', group: 'Cordes pincées' },
  { id: 'harp', label: 'Harpe', group: 'Cordes pincées' },
  { id: 'musicbox', label: 'Boîte à musique', group: 'Percussions mélodiques' },
  { id: 'marimba', label: 'Marimba', group: 'Percussions mélodiques' },
  { id: 'strings', label: 'Cordes (orchestre)', group: 'Orchestre' },
  { id: 'flute', label: 'Flûte', group: 'Orchestre' },
  { id: 'organ', label: 'Orgue', group: 'Orchestre' },
  { id: 'brass', label: 'Cuivres', group: 'Orchestre' },
  { id: 'bass', label: 'Basse', group: 'Orchestre' },
  { id: 'lead', label: 'Synthé lead', group: 'Synthés' },
  { id: 'pad', label: 'Synthé nappe', group: 'Synthés' },
  { id: 'supersaw', label: 'Supersaw (synthwave)', group: 'Synthwave & darkwave' },
  { id: 'synthbrass', label: 'Cuivres synthé années 80', group: 'Synthwave & darkwave' },
  { id: 'polysynth', label: 'Cordes synthé (façon Juno)', group: 'Synthwave & darkwave' },
  { id: 'darkpad', label: 'Nappe sombre (darkwave)', group: 'Synthwave & darkwave' },
  { id: 'pluck80', label: 'Pluck arpégiateur (avec écho)', group: 'Synthwave & darkwave' },
  { id: 'synthbass', label: 'Basse synthé analogique', group: 'Synthwave & darkwave' },
  { id: 'fmbell', label: 'Cloches FM (façon DX7)', group: 'Synthwave & darkwave' },
  { id: 'c64', label: 'Commodore 64 (SID)', group: 'Ordinateurs et consoles 80-90' },
  { id: 'beeper', label: 'ZX Spectrum / PC speaker (1 bit)', group: 'Ordinateurs et consoles 80-90' },
  { id: 'atarist', label: 'Atari ST (YM2149)', group: 'Ordinateurs et consoles 80-90' },
  { id: 'msx', label: 'MSX (Konami SCC)', group: 'Ordinateurs et consoles 80-90' },
  { id: 'retro', label: 'Console 8-bit (NES)', group: 'Ordinateurs et consoles 80-90' },
  { id: 'snes', label: 'Piano 16-bit (console SNES)', group: 'Ordinateurs et consoles 80-90' },
  { id: 'gameboy', label: 'Game Boy', group: 'Ordinateurs et consoles 80-90' },
  { id: 'amiga', label: 'Amiga (échantillons 8 bits)', group: 'Ordinateurs et consoles 80-90' },
  { id: 'adlib', label: 'AdLib / Sound Blaster (OPL2)', group: 'Ordinateurs et consoles 80-90' },
  { id: 'opn26k', label: 'FM PC-98 · carte 26K (YM2203)', group: 'Ordinateurs et consoles 80-90' },
  { id: 'opna86', label: 'FM PC-98 · carte 86 (YM2608 OPNA)', group: 'Ordinateurs et consoles 80-90' },
];

// ---------------------------------------------------------------------------
// Sons créés dans l'éditeur de sons
// ---------------------------------------------------------------------------

export type PatchWave = 'sine' | 'triangle' | 'sawtooth' | 'square' | 'pulse25' | 'pulse12' | 'halfsine';

/** Réglages d'un son créé : deux ondes (+ voix superposées, sous-octave, souffle), FM, filtre, enveloppes, effets */
export interface Patch {
  wave1: PatchWave;
  oct1: number;
  level1: number;
  /** voix superposées de l'onde 1 (1 à 7) et leur écart (cents) */
  unison: number;
  spread: number;
  wave2: PatchWave | 'none';
  oct2: number;
  detune2: number;
  mix2: number;
  sub: number;
  noise: number;
  /** modulation de fréquence (son métallique, cloches) */
  fm: number;
  fmRatio: number;
  filter: 'lowpass' | 'highpass' | 'bandpass';
  /** brillance 0..1 (80 Hz à 16 kHz) */
  cutoff: number;
  reso: number;
  /** ouverture du filtre à l'attaque (0..1) et sa durée (s) */
  fenv: number;
  fdecay: number;
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  vibRate: number;
  /** vibrato en demi-tons */
  vibDepth: number;
  vibDelay: number;
  /** glissement de hauteur à l'attaque (demi-tons) et sa durée */
  drop: number;
  dropTime: number;
  chorus: number;
  echo: number;
  reverb: number;
  /** résolution de sortie : 16 = propre, moins = son de puce granuleux */
  bits: number;
  volume: number;
  /** table d'ondes (morphing) : « none » ou une table de WAVETABLES */
  wt: string;
  /** position dans la table (0..1), octave, volume */
  wtPos: number;
  wtOct: number;
  wtLevel: number;
  /** déformation des ondes de la table et son intensité */
  wtWarp: 'none' | 'sync' | 'fold' | 'bend';
  wtWarpAmt: number;
  /** la position bouge à l'attaque (de -1 à 1) en tant de secondes */
  wtEnv: number;
  wtEnvTime: number;
  /** la position oscille (ampleur 0..1, vitesse en Hz) */
  wtLfo: number;
  wtLfoRate: number;
  /** onde dessinée (64 valeurs de -1 à 1) pour la table « Dessinée » */
  wtDraw: number[];
}

/** Tables d'ondes : chacune a 8 ondes, la position glisse de l'une à l'autre */
export const WAVETABLES: { id: string; label: string }[] = [
  { id: 'analog', label: 'Analogique (sinus → carré)' },
  { id: 'harm', label: 'Harmoniques (de plus en plus riche)' },
  { id: 'formant', label: 'Voix (a, è, é, i, u, ou, o)' },
  { id: 'pwm', label: 'Largeur d’impulsion' },
  { id: 'metal', label: 'Métallique (FM)' },
  { id: 'digital', label: 'Numérique (marches)' },
  { id: 'sweep', label: 'Balayage (sombre → brillant)' },
  { id: 'organ', label: 'Orgue (tirettes)' },
  { id: 'odd', label: 'Harmoniques impaires (clarinette → carré)' },
  { id: 'bell', label: 'Cloche (partiels inharmoniques)' },
  { id: 'sync', label: 'Synchro (balayage mordant)' },
  { id: 'growl', label: 'Growl (FM de plus en plus sale)' },
  { id: 'reso', label: 'Résonance (pic qui balaie les harmoniques)' },
  { id: 'drawn', label: 'Dessinée (à la souris)' },
];
export const WT_FRAMES = 8;
const WT_N = 256;

const sineDraw = () => Array.from({ length: 64 }, (_, i) => Math.round(Math.sin((2 * Math.PI * i) / 64) * 1000) / 1000);

/** Onde d'une période (WT_N valeurs) à partir de ses harmoniques (amplitudes des sinus) */
function fromHarmonics(amps: number[]): number[] {
  const out = new Array(WT_N).fill(0);
  amps.forEach((a, k) => {
    if (!a) return;
    for (let j = 0; j < WT_N; j++) out[j] += a * Math.sin((2 * Math.PI * (k + 1) * j) / WT_N);
  });
  return normalize(out);
}

function normalize(x: number[]): number[] {
  const mean = x.reduce((a, b) => a + b, 0) / x.length;
  const y = x.map((v) => v - mean);
  const peak = Math.max(1e-9, ...y.map(Math.abs));
  return y.map((v) => v / peak);
}

/** Les 8 ondes d'une table, avant déformation */
function tableFrames(id: string, drawn: number[]): number[][] {
  const ph = (j: number) => j / WT_N; // phase 0..1
  const make = (f: (x: number) => number) => normalize(Array.from({ length: WT_N }, (_, j) => f(ph(j))));
  const sine = (x: number) => Math.sin(2 * Math.PI * x);
  const tri = (x: number) => 1 - 4 * Math.abs(((x + 0.25) % 1) - 0.5);
  const saw = (x: number) => 2 * ((x + 0.5) % 1) - 1;
  const pulse = (d: number) => (x: number) => (x < d ? 1 : -1);
  switch (id) {
    case 'analog':
      return [sine, tri, (x: number) => (tri(x) + saw(x)) / 2, saw, (x: number) => (saw(x) + pulse(0.5)(x)) / 2, pulse(0.5), pulse(0.3), pulse(0.15)].map(make);
    case 'harm':
      return [1, 2, 3, 5, 8, 13, 21, 34].map((m) => fromHarmonics(Array.from({ length: m }, (_, k) => 1 / (k + 1))));
    case 'pwm':
      return [0.5, 0.42, 0.34, 0.27, 0.2, 0.14, 0.09, 0.05].map((d) => make(pulse(d)));
    case 'metal':
      return [0, 0.6, 1.2, 1.9, 2.6, 3.4, 4.3, 5.3].map((I) => make((x) => Math.sin(2 * Math.PI * x + I * Math.sin(2 * Math.PI * 3 * x))));
    case 'digital':
      return [64, 12, 8, 6, 4, 3, 2, 2].map((lv, k) =>
        make((x) => {
          const v = Math.round(sine(x) * lv) / lv;
          return k === 7 ? Math.sign(Math.sin(2 * Math.PI * x * 3)) * 0.5 + v * 0.5 : v;
        }),
      );
    case 'sweep':
      return [2, 4, 7, 11, 17, 26, 40, 60].map((m) => fromHarmonics(Array.from({ length: 60 }, (_, k) => (k + 1 <= m ? 1 / (k + 1) : 0) * Math.exp(-(k + 1) / m))));
    case 'formant': {
      // voyelles : deux résonances (formants) appliquées aux harmoniques d'une voix de 220 Hz
      const vowels: [number, number][] = [[800, 1200], [600, 1750], [400, 2100], [280, 2300], [280, 1700], [320, 750], [450, 850], [650, 1050]];
      return vowels.map(([f1, f2]) =>
        fromHarmonics(
          Array.from({ length: 50 }, (_, k) => {
            const fr = (k + 1) * 220;
            const res = (f: number, bw: number) => Math.exp(-(((fr - f) / bw) ** 2));
            return (1 / Math.sqrt(k + 1)) * (0.15 + res(f1, 120) + 0.7 * res(f2, 180));
          }),
        ),
      );
    }
    case 'organ': {
      // registrations d'orgue : tirettes 16', 8', 5 1/3', 4', 2 2/3', 2', 1 3/5', 1 1/3', 1'
      const regs = [
        [0, 8, 0, 0, 0, 0, 0, 0, 0], [8, 8, 0, 0, 0, 0, 0, 0, 0], [8, 8, 8, 0, 0, 0, 0, 0, 0], [8, 8, 6, 8, 0, 0, 0, 0, 0],
        [6, 8, 8, 6, 6, 0, 0, 0, 0], [8, 8, 8, 8, 6, 6, 0, 0, 0], [8, 6, 8, 6, 8, 6, 4, 4, 0], [8, 8, 8, 8, 8, 8, 8, 8, 8],
      ];
      const ratios = [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8];
      return regs.map((r) => make((x) => r.reduce((acc, lv, i) => acc + (lv / 8) * Math.sin(2 * Math.PI * ratios[i] * 2 * x) * (ratios[i] < 1 ? 0 : 1) + (ratios[i] < 1 ? (lv / 8) * Math.sin(2 * Math.PI * x) : 0), 0)));
    }
    case 'odd':
      return [1, 2, 3, 4, 6, 9, 14, 22].map((m) => fromHarmonics(Array.from({ length: 2 * m }, (_, k) => (k % 2 === 0 ? 1 / (k + 1) : 0))));
    case 'bell':
      // partiels de cloche (rapports non entiers) de plus en plus présents
      return [0, 1, 2, 3, 4, 5, 6, 7].map((k) =>
        make((x) => Math.sin(2 * Math.PI * x) + (k / 7) * (0.6 * Math.sin(2 * Math.PI * 2 * x + 0.5) + 0.5 * Math.sin(2 * Math.PI * 3 * x * 1.0) + 0.4 * Math.sin(2 * Math.PI * 5 * x) + 0.3 * Math.sin(2 * Math.PI * 7 * x + 1) + 0.25 * Math.sin(2 * Math.PI * 9 * x))),
      );
    case 'sync':
      // dent de scie « synchronisée » : période interne de plus en plus courte
      return [1, 1.4, 1.8, 2.3, 2.9, 3.6, 4.5, 5.6].map((r) => make((x) => 2 * ((x * r) % 1) - 1));
    case 'growl':
      return [0, 0.8, 1.6, 2.5, 3.5, 4.6, 5.8, 7.2].map((I) => make((x) => Math.sin(2 * Math.PI * x + I * Math.sin(2 * Math.PI * x) + (I / 3) * Math.sin(2 * Math.PI * 2 * x))));
    case 'reso':
      // une dent de scie dont une harmonique ressort fortement, de la 2e à la 16e
      return [2, 3, 4, 6, 8, 10, 13, 16].map((h) => fromHarmonics(Array.from({ length: 40 }, (_, k) => (1 / (k + 1)) * (1 + 6 * Math.exp(-(((k + 1 - h) / 1.2) ** 2))))));
    case 'drawn': {
      // onde dessinée, de plus en plus détaillée : du sinus qui lui ressemble à l'onde telle quelle
      const d = drawn.length ? drawn : sineDraw();
      const raw = Array.from({ length: WT_N }, (_, j) => {
        const x = (j / WT_N) * d.length;
        const i = Math.floor(x);
        return d[i % d.length] + (d[(i + 1) % d.length] - d[i % d.length]) * (x - i);
      });
      const H = 64;
      const a: number[] = [];
      const b: number[] = [];
      for (let k = 1; k <= H; k++) {
        let sa = 0;
        let sb = 0;
        for (let j = 0; j < WT_N; j++) {
          sa += raw[j] * Math.sin((2 * Math.PI * k * j) / WT_N);
          sb += raw[j] * Math.cos((2 * Math.PI * k * j) / WT_N);
        }
        a.push((2 * sa) / WT_N);
        b.push((2 * sb) / WT_N);
      }
      return [1, 2, 3, 5, 8, 14, 24, 64].map((m) =>
        normalize(
          Array.from({ length: WT_N }, (_, j) => {
            let v = 0;
            for (let k = 1; k <= m; k++) v += a[k - 1] * Math.sin((2 * Math.PI * k * j) / WT_N) + b[k - 1] * Math.cos((2 * Math.PI * k * j) / WT_N);
            return v;
          }),
        ),
      );
    }
    default:
      return Array.from({ length: WT_FRAMES }, () => make(sine));
  }
}

/** Déformation d'une onde : synchro (période raccourcie), pliage (repliée sur elle-même), courbure (phase tordue) */
function warpFrame(f: number[], mode: Patch['wtWarp'], amt: number): number[] {
  if (mode === 'none' || amt <= 0) return f;
  const read = (x: number) => {
    const p = (((x % 1) + 1) % 1) * WT_N;
    const i = Math.floor(p);
    return f[i % WT_N] + (f[(i + 1) % WT_N] - f[i % WT_N]) * (p - i);
  };
  const out = Array.from({ length: WT_N }, (_, j) => {
    const x = j / WT_N;
    if (mode === 'sync') return read(x * (1 + amt * 3));
    if (mode === 'bend') return read(Math.pow(x, 1 + amt * 2.5));
    // pliage : l'onde amplifiée est repliée chaque fois qu'elle dépasse ±1
    let y = read(x) * (1 + amt * 4);
    while (Math.abs(y) > 1) y = Math.sign(y) * 2 - y;
    return y;
  });
  return normalize(out);
}

/** Les 8 ondes de la table d'un son (déformation comprise) : pour le synthé et pour l'affichage */
export function wavetableFrames(P: Pick<Patch, 'wt' | 'wtWarp' | 'wtWarpAmt' | 'wtDraw'>): number[][] {
  return tableFrames(P.wt, P.wtDraw ?? []).map((f) => warpFrame(f, P.wtWarp, P.wtWarpAmt));
}

export const DEFAULT_PATCH: Patch = {
  wave1: 'square', oct1: 0, level1: 1, unison: 1, spread: 12,
  wave2: 'none', oct2: 0, detune2: 7, mix2: 0.5, sub: 0, noise: 0,
  fm: 0, fmRatio: 2,
  filter: 'lowpass', cutoff: 0.8, reso: 1, fenv: 0, fdecay: 0.3,
  attack: 0.005, decay: 0.3, sustain: 0.8, release: 0.15,
  vibRate: 5.5, vibDepth: 0, vibDelay: 0.3, drop: 0, dropTime: 0.1,
  chorus: 0, echo: 0, reverb: 0.3, bits: 16, volume: 0.8,
  wt: 'none', wtPos: 0, wtOct: 0, wtLevel: 1, wtWarp: 'none', wtWarpAmt: 0.5,
  wtEnv: 0, wtEnvTime: 0.8, wtLfo: 0, wtLfoRate: 0.5, wtDraw: sineDraw(),
};

/** Modèles de départ de l'éditeur de sons */
export const PATCH_PRESETS: { name: string; patch: Partial<Patch> }[] = [
  { name: 'Carré simple', patch: {} },
  { name: 'Lead synthwave', patch: { wave1: 'sawtooth', unison: 5, spread: 18, cutoff: 0.75, reso: 2, fenv: 0.3, fdecay: 0.3, attack: 0.01, decay: 0.3, sustain: 0.8, release: 0.25, vibDepth: 0.15, vibDelay: 0.4, chorus: 0.6, echo: 0.25, reverb: 0.5 } },
  { name: 'Nappe douce', patch: { wave1: 'sawtooth', unison: 3, spread: 14, wave2: 'sawtooth', detune2: 12, mix2: 0.6, cutoff: 0.5, attack: 1.2, decay: 1, sustain: 1, release: 1.5, chorus: 0.8, reverb: 1 } },
  { name: 'Basse qui claque', patch: { wave1: 'sawtooth', wave2: 'square', oct2: 0, detune2: -6, mix2: 0.6, sub: 0.5, cutoff: 0.25, reso: 8, fenv: 0.7, fdecay: 0.15, attack: 0.003, decay: 0.25, sustain: 0.6, release: 0.08, reverb: 0.05 } },
  { name: 'Cloche FM', patch: { wave1: 'sine', fm: 4, fmRatio: 3.5, cutoff: 1, attack: 0.001, decay: 1.5, sustain: 0, release: 1, reverb: 0.8 } },
  { name: 'Laser 8-bit', patch: { wave1: 'square', drop: 24, dropTime: 0.15, bits: 5, attack: 0.001, decay: 0.25, sustain: 0, release: 0.05, reverb: 0.1 } },
  { name: 'Orgue rétro', patch: { wave1: 'sine', wave2: 'sine', oct2: 1, detune2: 0, mix2: 0.6, sub: 0.4, cutoff: 1, sustain: 1, attack: 0.01, release: 0.08, vibDepth: 0.1, vibRate: 6, reverb: 0.4 } },
  { name: 'Pluck', patch: { wave1: 'sawtooth', cutoff: 0.2, reso: 4, fenv: 0.9, fdecay: 0.15, attack: 0.001, decay: 0.4, sustain: 0, release: 0.2, echo: 0.3, reverb: 0.4 } },
  { name: 'Table qui respire', patch: { wt: 'analog', wtPos: 0.15, wtLfo: 0.5, wtLfoRate: 0.3, level1: 0, unison: 3, spread: 12, cutoff: 0.85, attack: 0.05, sustain: 0.9, release: 0.6, chorus: 0.5, reverb: 0.6 } },
  { name: 'Voix robot', patch: { wt: 'formant', wtPos: 0, wtEnv: 1, wtEnvTime: 1.2, level1: 0, cutoff: 1, vibDepth: 0.2, attack: 0.02, sustain: 0.9, release: 0.3, reverb: 0.5 } },
  { name: 'Basse growl', patch: { wt: 'metal', wtPos: 0.3, wtLfo: 0.6, wtLfoRate: 4, wtWarp: 'fold', wtWarpAmt: 0.3, level1: 0, sub: 0.5, cutoff: 0.5, reso: 6, attack: 0.003, sustain: 0.8, release: 0.1, reverb: 0.1 } },
  { name: 'Pad numérique', patch: { wt: 'digital', wtPos: 0.05, wtEnv: 0.7, wtEnvTime: 2.5, level1: 0, unison: 3, spread: 15, attack: 0.8, sustain: 1, release: 1.5, chorus: 0.7, reverb: 1 } },
  { name: 'Vent', patch: { wave1: 'sine', level1: 0.25, noise: 1, filter: 'bandpass', cutoff: 0.6, reso: 1.5, attack: 0.25, sustain: 1, release: 0.8, reverb: 0.8, volume: 1 } },
];

/** Sons créés (identifiant « c:… » → nom et réglages), partagés par tous les synthés (export compris) */
const customSounds = new Map<string, { name: string; patch: Patch }>();

/** Banque de sons (factory-sounds.ts), identifiants « c:f-… » ; réglages complétés à la demande */
const factoryById = new Map(FACTORY.map((f) => [`c:f-${f.key}`, f]));
const factoryPatches = new Map<string, Patch>();
function factoryPatch(id: string): Patch | undefined {
  const f = factoryById.get(id);
  if (!f) return undefined;
  let p = factoryPatches.get(id);
  if (!p) factoryPatches.set(id, (p = { ...DEFAULT_PATCH, ...f.patch }));
  return p;
}
/** Sons de la banque, par familles (pour l'éditeur de sons) */
export const factorySounds = () => FACTORY.map((f) => ({ id: `c:f-${f.key}` as SoundId, label: f.label, group: f.group, patch: factoryPatch(`c:f-${f.key}`)! }));

export function setCustomSounds(list: { id: string; name: string; patch: Patch }[]) {
  customSounds.clear();
  for (const x of list) customSounds.set(x.id, { name: x.name, patch: { ...DEFAULT_PATCH, ...x.patch } });
}

/** Réglages d'un son en cours de création (écouté en direct dans l'éditeur de sons) */
export function setEditingPatch(patch: Patch) {
  customSounds.set('c:__edit', { name: 'Son en cours', patch });
}

/** Toutes les sonorités : intégrées, puis « Mes sons » */
export function allSounds(): { id: SoundId; label: string; group: string }[] {
  const mine = [...customSounds.entries()].filter(([id]) => id !== 'c:__edit').map(([id, x]) => ({ id: id as SoundId, label: x.name, group: 'Mes sons' }));
  const bank = FACTORY.map((f) => ({ id: `c:f-${f.key}` as SoundId, label: f.label, group: f.group }));
  return [...SOUNDS, ...bank, ...mine];
}

export const soundExists = (id: string) => SOUNDS.some((s) => s.id === id) || (id.startsWith('c:') && (customSounds.has(id) || factoryById.has(id)));
export const customPatch = (id: string): Patch | undefined => customSounds.get(id)?.patch ?? factoryPatch(id);

/** Réglages des cordes pincées (Karplus-Strong) */
const PLUCK = {
  // clair : part du bruit non filtré gardée ; amort : maintien par période ; pos : position de pincement (timbre)
  harpsichord: { bright: 0.95, sustain: 0.9965, pos: 0.13, seconds: 2.5, release: 0.05, gain: 1.45, reverb: 0.5 },
  guitar: { bright: 0.55, sustain: 0.9985, pos: 0.2, seconds: 3.5, release: 0.12, gain: 1.05, reverb: 0.45 },
  harp: { bright: 0.3, sustain: 0.9993, pos: 0.5, seconds: 5, release: 0.5, gain: 1.25, reverb: 0.9 },
} as const;
type PluckId = keyof typeof PLUCK;

export type LoadState = 'idle' | 'loading' | 'ready' | 'error';

/** Nombre maximal de notes qui sonnent en même temps (comme un piano numérique) */
const MAX_VOICES = 48;

interface Voice {
  /** Relâche la note (pédale levée / touche relâchée) à l'instant t */
  release: (t: number, fast?: boolean) => void;
}

/** Sonorité d'une piste d'accompagnement : un instrument, ou la batterie (canal 10 du MIDI) */
export type TrackSound = SoundId | 'drums';

/**
 * Sonorité la plus proche d'un instrument General MIDI (programme 0 à 127), parmi celles de l'app.
 */
export function soundForProgram(program: number): SoundId {
  const p = Math.max(0, Math.min(127, program | 0));
  if (p <= 3) return 'grand';
  if (p <= 5) return 'epiano';
  if (p <= 7) return 'harpsichord';
  if (p <= 10 || p === 14) return 'musicbox'; // célesta, glockenspiel, boîte à musique, cloches
  if (p <= 13) return 'marimba'; // vibraphone, marimba, xylophone
  if (p === 15) return 'harp'; // tympanon
  if (p <= 23) return 'organ'; // orgues, accordéon, harmonica
  if (p === 29 || p === 30) return 'lead'; // guitare saturée
  if (p <= 31) return 'guitar';
  if (p === 38 || p === 39) return 'synthbass'; // basses synthé
  if (p <= 39) return 'bass';
  if (p === 45 || p === 46) return 'harp'; // pizzicato, harpe
  if (p === 47) return 'marimba'; // timbales
  if (p >= 52 && p <= 54) return 'pad'; // chœurs
  if (p === 50 || p === 51) return 'polysynth'; // cordes synthé
  if (p <= 55) return 'strings';
  if (p === 62 || p === 63) return 'synthbrass'; // cuivres synthé
  if (p <= 67) return 'brass'; // cuivres et saxophones
  if (p <= 79) return 'flute'; // hautbois, clarinette, flûtes
  if (p === 80) return 'retro'; // lead carré
  if (p <= 87) return 'lead';
  if (p === 90) return 'polysynth'; // nappe polysynth
  if (p === 98) return 'fmbell'; // cristal
  if (p <= 103) return 'pad'; // nappes, effets
  if (p <= 107) return 'guitar'; // sitar, banjo, shamisen, koto
  if (p === 108 || p === 112) return 'musicbox'; // kalimba, clochettes
  if (p <= 111) return p === 110 ? 'strings' : 'flute'; // cornemuse, violon, shehnai
  if (p <= 119) return 'marimba'; // percussions accordées
  return 'pad';
}

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/** Sortie des puces : résolution du convertisseur (bits) et filtre de sortie (Hz) */
const CHIPS = {
  '26k': { bits: 7, lowpass: 9000 }, // YM2203 de la carte 26K (PC-98)
  '86': { bits: 10, lowpass: 15000 }, // YM2608 de la carte 86 (PC-98)
  gb: { bits: 5, lowpass: 10000 }, // Game Boy : volumes sur 4 bits
  amiga: { bits: 8, lowpass: 7000 }, // Amiga : échantillons 8 bits, filtre de sortie
  opl: { bits: 9, lowpass: 12000 }, // AdLib / Sound Blaster
  scc: { bits: 8, lowpass: 12000 }, // MSX, puce SCC de Konami
  ym: { bits: 6, lowpass: 14000 }, // Atari ST, YM2149
};
type ChipKind = keyof typeof CHIPS;

/** Onde d'une période (n valeurs) → coefficients de Fourier pour une PeriodicWave (marches comprises) */
function waveCoefficients(samples: number[], harmonics: number): { re: Float32Array; im: Float32Array } {
  const n = samples.length;
  const re = new Float32Array(harmonics + 1);
  const im = new Float32Array(harmonics + 1);
  // chaque valeur est tenue pendant 1/n de période (onde en escalier, comme une puce à table d'onde)
  for (let k = 1; k <= harmonics; k++) {
    let a = 0;
    let b = 0;
    for (let j = 0; j < n; j++) {
      const t0 = (2 * Math.PI * k * j) / n;
      const t1 = (2 * Math.PI * k * (j + 1)) / n;
      a += samples[j] * (Math.sin(t1) - Math.sin(t0));
      b += samples[j] * (Math.cos(t0) - Math.cos(t1));
    }
    re[k] = a / (Math.PI * k);
    im[k] = b / (Math.PI * k);
  }
  return { re, im };
}

const SOUND_INDEX = new Map<TrackSound, number>(SOUNDS.map((s, i) => [s.id, i + 1]));
/** Numéro d'une sonorité (voix séparées par sonorité) ; sons créés : d'après leur identifiant */
function soundIndex(s: TrackSound): number {
  const k = SOUND_INDEX.get(s);
  if (k !== undefined) return k;
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return 100 + (h % 1000);
}

// Échantillons : une note sur trois, de Do1 à Do8 (voir scripts/copy-assets.mjs)
const SAMPLE_NAMES = ['C', 'Ds', 'Fs', 'A'];
const SAMPLE_OFFSETS = [0, 3, 6, 9];

export class Synth {
  private ctx: BaseAudioContext | null = null;
  /** Rendu hors ligne (export audio) : contexte fourni, notes placées à l'avance (voir noteOn opts.at) */
  private offline: OfflineAudioContext | null = null;
  private master: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private voices = new Map<number, Voice>();
  /**
   * Voix qui sonnent (y compris pendant leur extinction). Comme sur un piano numérique, leur nombre
   * est plafonné : au-delà, la plus ancienne s'éteint en douceur. Sans cette limite, un morceau
   * très dense (accompagnement d'orchestre) sature le moteur audio et le son se coupe.
   */
  private active: { voice: Voice; until: number; end: number }[] = [];
  private sendBuses = new Map<number, GainNode>();
  /** Voix « légère » en cours de création (accompagnement) : pas de traitement individuel coûteux */
  private light = false;
  private sound: SoundId = 'grand';
  private samples = new Map<number, { buf: AudioBuffer; offset: number }>();
  /** Échantillons « 16-bit » dérivés du piano à queue (courts, 16 kHz, compressés, bouclés) */
  private snesSamples = new Map<number, { buf: AudioBuffer; loopStart: number; loopEnd: number }>();
  private snesPromise: Promise<void> | null = null;
  private echoSend: GainNode | null = null;
  private loadPromise: Promise<void> | null = null;
  loadState: LoadState = 'idle';
  onLoadState: (s: LoadState, pct: number) => void = () => {};

  private ensure(): BaseAudioContext {
    if (!this.ctx) {
      const ctx = this.offline ?? new AudioContext({ latencyHint: 'interactive' });
      this.ctx = ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 3;
      this.master = ctx.createGain();
      this.master.gain.value = 0.8;
      // limiteur : quand beaucoup de notes sonnent ensemble, le volume total dépasse le maximum et
      // le son sature (grésillements). On le ramène sous le plafond…
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -4;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.001;
      limiter.release.value = 0.12;
      // … et une saturation douce rattrape les pointes restantes au lieu de les couper net
      const soft = ctx.createWaveShaper();
      const curve = new Float32Array(2049);
      for (let i = 0; i < curve.length; i++) {
        const x = (i / (curve.length - 1)) * 2 - 1;
        curve[i] = Math.abs(x) < 0.7 ? x : Math.sign(x) * (0.7 + 0.3 * Math.tanh((Math.abs(x) - 0.7) / 0.3));
      }
      soft.curve = curve;
      this.master.connect(comp).connect(limiter).connect(soft).connect(ctx.destination);
      // réverbération légère (salle) générée, sans fichier
      const conv = ctx.createConvolver();
      conv.buffer = makeImpulse(ctx, 2.2, 2.8);
      this.reverbSend = ctx.createGain();
      this.reverbSend.gain.value = 0.22;
      this.reverbSend.connect(conv).connect(this.master);
      // écho de console 16-bit : retard avec réinjection, assombri à chaque répétition
      const delay = ctx.createDelay(1);
      delay.delayTime.value = 0.19;
      const fb = ctx.createGain();
      fb.gain.value = 0.38;
      const dark = ctx.createBiquadFilter();
      dark.type = 'lowpass';
      dark.frequency.value = 2800;
      const wet = ctx.createGain();
      wet.gain.value = 0.32;
      this.echoSend = ctx.createGain();
      this.echoSend.connect(delay);
      delay.connect(dark).connect(fb).connect(delay);
      dark.connect(wet).connect(this.master);
    }
    if (this.ctx instanceof AudioContext && this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  /**
   * Synthé qui « enregistre » dans un contexte hors ligne (export audio), avec la sonorité et les
   * échantillons déjà chargés de `from` (les tampons audio se partagent entre contextes).
   */
  static offlineFrom(from: Synth, ctx: OfflineAudioContext, sound: SoundId = from.sound): Synth {
    const s = new Synth();
    s.offline = ctx;
    s.sound = sound;
    s.samples = from.samples;
    s.snesSamples = from.snesSamples;
    s.ensure();
    return s;
  }

  /** Charge ce qu'il faut pour une sonorité (échantillons du piano, piano 16-bit). */
  async prepare(id: SoundId = this.sound): Promise<void> {
    if (id === 'grand') await this.loadSamples();
    if (id === 'snes') await this.loadSnes();
  }

  /** À appeler suite à un geste utilisateur (exigence des navigateurs). */
  unlock() {
    this.ensure();
    if (this.sound === 'grand') void this.loadSamples();
    if (this.sound === 'snes') void this.loadSnes();
  }

  setSound(id: SoundId) {
    this.allOff();
    this.sound = id;
    if (id === 'grand' && this.ctx) void this.loadSamples();
    if (id === 'snes' && this.ctx) void this.loadSnes();
  }

  getSound() {
    return this.sound;
  }

  /** Charge les échantillons du piano à queue (≈ 5,6 Mo, une seule fois). */
  loadSamples(): Promise<void> {
    if (this.loadPromise) return this.loadPromise;
    const ctx = this.ensure();
    this.loadState = 'loading';
    this.onLoadState('loading', 0);
    const list: { midi: number; file: string }[] = [];
    for (let o = 1; o <= 7; o++) {
      SAMPLE_NAMES.forEach((n, i) => list.push({ midi: (o + 1) * 12 + SAMPLE_OFFSETS[i], file: `${n}${o}` }));
    }
    list.push({ midi: 108, file: 'C8' });
    let done = 0;
    this.loadPromise = Promise.all(
      list.map(async ({ midi, file }) => {
        const url = new URL(`samples/piano/${file}.mp3`, document.baseURI).href;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = await ctx.decodeAudioData(await res.arrayBuffer());
        this.samples.set(midi, { buf, offset: findOnset(buf) });
        done++;
        this.onLoadState('loading', done / list.length);
      }),
    ).then(
      () => {
        this.loadState = 'ready';
        this.onLoadState('ready', 1);
      },
      (e) => {
        console.error('Chargement du piano', e);
        this.loadState = 'error';
        this.loadPromise = null;
        this.onLoadState('error', 0);
      },
    );
    return this.loadPromise;
  }

  noteOn(midi: number, velocity = 90, duration?: number, opts: { light?: boolean; sound?: TrackSound; at?: number } = {}) {
    const ctx = this.ensure();
    const sound = opts.sound ?? this.sound;
    // une autre sonorité que celle de l'app (instrument d'une piste MIDI) : voix à part, pour ne pas
    // couper la même note jouée par un autre instrument
    const key = opts.sound && opts.sound !== this.sound ? midi + 128 * soundIndex(opts.sound) : midi;
    // hors ligne, toutes les notes sont placées d'avance : la note précédente de même hauteur
    // est relâchée à l'instant de la nouvelle, pas tout de suite
    const now = opts.at ?? ctx.currentTime;
    if (sound !== 'drums') this.noteOff(key, opts.at);
    // polyphonie : on oublie les voix éteintes, puis on libère de la place si besoin
    this.active = this.active.filter((a) => a.until > now);
    while (this.active.length >= MAX_VOICES) {
      // d'abord une note déjà relâchée (qui s'éteint), sinon la plus ancienne
      let i = this.active.findIndex((a) => a.end <= now);
      if (i < 0) i = 0;
      const [old] = this.active.splice(i, 1);
      old.voice.release(now, true);
    }
    this.light = !!opts.light;
    const v = Math.max(0.05, Math.min(1, velocity / 127));
    if (sound === 'drums') {
      const voice = this.drum(ctx, midi, v, now);
      this.light = false;
      // les frappes courtes libèrent vite leur place (les cymbales résonnent plus longtemps)
      this.active.push({ voice, until: now + ([46, 49, 51, 52, 53, 55, 57, 59].includes(midi) ? 1.5 : 0.4), end: now });
      return;
    }
    if (sound === 'grand' && !this.samples.size) void this.loadSamples();
    if (sound === 'snes' && !this.snesSamples.size) void this.loadSnes();
    let voice: Voice;
    switch (sound) {
      case 'grand':
        voice = this.samples.size ? this.grand(ctx, midi, v, now) : this.softPiano(ctx, midi, v, now);
        break;
      case 'epiano': voice = this.epiano(ctx, midi, v, now); break;
      case 'lead': voice = this.lead(ctx, midi, v, now); break;
      case 'pad': voice = this.pad(ctx, midi, v, now); break;
      case 'retro': voice = this.retro(ctx, midi, v, now); break;
      case 'organ': voice = this.organ(ctx, midi, v, now); break;
      case 'snes':
        voice = this.snesSamples.size ? this.snes(ctx, midi, v, now) : this.softPiano(ctx, midi, v, now);
        break;
      case 'harpsichord':
      case 'guitar':
      case 'harp':
        voice = this.pluck(ctx, sound, midi, v, now);
        break;
      case 'musicbox': voice = this.musicbox(ctx, midi, v, now); break;
      case 'marimba': voice = this.marimba(ctx, midi, v, now); break;
      case 'strings': voice = this.strings(ctx, midi, v, now); break;
      case 'flute': voice = this.flute(ctx, midi, v, now); break;
      case 'opn26k': voice = this.opn(ctx, midi, v, now, '26k'); break;
      case 'opna86': voice = this.opn(ctx, midi, v, now, '86'); break;
      case 'bass': voice = this.bass(ctx, midi, v, now); break;
      case 'brass': voice = this.brass(ctx, midi, v, now); break;
      case 'supersaw': voice = this.supersaw(ctx, midi, v, now); break;
      case 'synthbrass': voice = this.synthbrass(ctx, midi, v, now); break;
      case 'polysynth': voice = this.polysynth(ctx, midi, v, now); break;
      case 'darkpad': voice = this.darkpad(ctx, midi, v, now); break;
      case 'pluck80': voice = this.pluck80(ctx, midi, v, now); break;
      case 'synthbass': voice = this.synthbass(ctx, midi, v, now); break;
      case 'fmbell': voice = this.fmbell(ctx, midi, v, now); break;
      case 'c64': voice = this.c64(ctx, midi, v, now); break;
      case 'beeper': voice = this.beeper(ctx, midi, now); break;
      case 'atarist': voice = this.atarist(ctx, midi, v, now); break;
      case 'gameboy': voice = this.gameboy(ctx, midi, v, now); break;
      case 'adlib': voice = this.adlib(ctx, midi, v, now); break;
      case 'amiga': voice = this.amiga(ctx, midi, v, now); break;
      case 'msx': voice = this.msx(ctx, midi, v, now); break;
      default:
        // son créé dans l'éditeur de sons (introuvable : piano doux)
        {
          const P = customPatch(sound);
          voice = P ? this.custom(ctx, midi, v, now, P) : this.softPiano(ctx, midi, v, now);
        }
    }
    this.light = false;
    this.voices.set(key, voice);
    // durée de vie maximale de la voix (relâchement compris), pour le décompte de la polyphonie
    const end = duration !== undefined ? now + Math.max(0.08, duration) : Infinity;
    const entry = { voice, until: (duration !== undefined ? end : now + 30) + 1, end };
    this.active.push(entry);
    if (duration !== undefined) {
      const end = now + Math.max(0.08, duration);
      voice.release(end);
      // on oublie la voix une fois finie (sans couper une note rejouée entre-temps)
      if (!this.offline) setTimeout(() => {
        if (this.voices.get(key) === voice) this.voices.delete(key);
      }, (end - now) * 1000 + 50);
    }
  }

  noteOff(midi: number, at?: number) {
    const v = this.voices.get(midi);
    if (!v || !this.ctx) return;
    const t = at ?? this.ctx.currentTime;
    v.release(t);
    const a = this.active.find((x) => x.voice === v);
    if (a) {
      a.until = Math.min(a.until, t + 1);
      a.end = Math.min(a.end, t);
    }
    this.voices.delete(midi);
  }

  allOff() {
    for (const m of [...this.voices.keys()]) this.noteOff(m);
  }

  /** Petit arpège pour écouter la sonorité choisie. */
  preview() {
    this.ensure();
    const play = () => [60, 64, 67, 72].forEach((m, i) => setTimeout(() => this.noteOn(m, 85, 0.5), i * 180));
    if (this.sound === 'grand' && this.loadState !== 'ready') void this.loadSamples().then(play);
    else if (this.sound === 'snes' && !this.snesSamples.size) void this.loadSnes().then(play);
    else play();
  }

  /**
   * Fabrique les échantillons « 16-bit » à partir des enregistrements du piano à queue, à la
   * manière des consoles de jeux 16 bits : son raccourci, rééchantillonné à 16 kHz, compressé par
   * blocs de 16 échantillons (ce qui ajoute un léger grain), puis une courte boucle tenue.
   */
  loadSnes(): Promise<void> {
    if (this.snesPromise) return this.snesPromise;
    this.snesPromise = this.loadSamples().then(async () => {
      if (this.loadState !== 'ready') throw new Error('échantillons indisponibles');
      const RATE = 16000;
      const LOOP_AT = 0.32; // la boucle commence après l'attaque
      for (const [midi, { buf, offset }] of this.samples) {
        const len = Math.ceil(0.62 * RATE);
        const off = new OfflineAudioContext(1, len, RATE);
        const src = off.createBufferSource();
        src.buffer = buf;
        src.connect(off.destination);
        src.start(0, offset);
        const rendered = await off.startRendering();
        brrCrush(rendered.getChannelData(0));
        // boucle d'un nombre entier de périodes de la note (≈ 40 ms) pour éviter les clics
        const period = 1 / mtof(midi);
        const loopLen = Math.max(1, Math.round(0.04 / period)) * period;
        this.snesSamples.set(midi, { buf: rendered, loopStart: LOOP_AT, loopEnd: Math.min(LOOP_AT + loopLen, rendered.duration - 0.005) });
      }
    });
    this.snesPromise.catch(() => (this.snesPromise = null));
    return this.snesPromise;
  }

  // ---------- Branchements communs ----------

  /** Sortie d'une voix : gain d'enveloppe → sortie sèche + envoi de réverbération */
  private out(ctx: BaseAudioContext, reverb: number): GainNode {
    const g = ctx.createGain();
    g.connect(this.master!);
    if (reverb > 0) g.connect(this.sendBus(ctx, reverb));
    return g;
  }

  /** Envoi vers la réverbération partagé par toutes les voix de même dosage (une seule connexion par voix) */
  private sendBus(ctx: BaseAudioContext, amount: number): GainNode {
    const k = Math.round(amount * 20) / 20;
    let b = this.sendBuses.get(k);
    if (!b) {
      b = ctx.createGain();
      b.gain.value = k;
      b.connect(this.reverbSend!);
      this.sendBuses.set(k, b);
    }
    return b;
  }

  private stopAll(nodes: (AudioScheduledSourceNode)[], t: number) {
    for (const n of nodes) {
      try { n.stop(t); } catch { /* déjà arrêté */ }
    }
  }

  // ---------- Sonorités ----------

  private grand(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    // échantillon le plus proche, transposé
    let best = 60;
    let dBest = 999;
    for (const m of this.samples.keys()) {
      const d = Math.abs(m - midi);
      if (d < dBest) { dBest = d; best = m; }
    }
    const s = this.samples.get(best)!;
    const src = ctx.createBufferSource();
    src.buffer = s.buf;
    src.playbackRate.value = Math.pow(2, (midi - best) / 12);
    const g = this.out(ctx, 0.9);
    const amp = Math.pow(v, 1.4) * 1.1;
    g.gain.setValueAtTime(amp, now);
    if (this.light) {
      // accompagnement : pas de filtre individuel (moins de calcul)
      src.connect(g);
    } else {
      // nuance : jouer doucement donne un son plus feutré
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.value = 1800 + Math.pow(v, 1.5) * 16000;
      src.connect(tone).connect(g);
    }
    src.start(now, s.offset);
    // un piano s'éteint de lui-même : inutile de lire plus de 6 s d'échantillon
    src.stop(now + Math.min(s.buf.duration, 6));
    return {
      release: (t, fast) => {
        // étouffoir : extinction rapide mais naturelle
        const at = Math.max(now, t);
        g.gain.cancelScheduledValues(at);
        g.gain.setValueAtTime(amp, at);
        g.gain.setTargetAtTime(0, at, fast ? 0.015 : 0.09);
        this.stopAll([src], at + (fast ? 0.1 : 1));
      },
    };
  }

  /** Piano 16-bit : échantillon court et bouclé, enveloppe ADSR, écho de console. */
  private snes(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    let best = 60;
    let dBest = 999;
    for (const m of this.snesSamples.keys()) {
      const d = Math.abs(m - midi);
      if (d < dBest) { dBest = d; best = m; }
    }
    const s = this.snesSamples.get(best)!;
    const src = ctx.createBufferSource();
    src.buffer = s.buf;
    src.loop = true;
    src.loopStart = s.loopStart;
    src.loopEnd = s.loopEnd;
    src.playbackRate.value = Math.pow(2, (midi - best) / 12);
    const g = this.out(ctx, 0.25);
    g.connect(this.echoSend!);
    const amp = 0.35 + v * 0.75; // nuance plus « plate » que le vrai piano, comme sur console
    g.gain.setValueAtTime(amp, now);
    g.gain.setTargetAtTime(amp * 0.55, now + 0.05, 0.25); // déclin vers le maintien
    g.gain.setTargetAtTime(0, now + 0.6, 1.6); // le maintien s'éteint doucement
    src.connect(g);
    src.start(now);
    return { release: (t, fast) => this.releaseEnv(g, [src], now, t, fast ? 0.015 : 0.05) };
  }

  /** Piano synthétique, utilisé pendant le chargement des échantillons. */
  private softPiano(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const amp = 0.12 + v * 0.22;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(12000, f * 8), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(400, f * 2), now + 1.2);
    const g = this.out(ctx, 0.5);
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.005);
    g.gain.exponentialRampToValueAtTime(amp * 0.35, now + 0.4);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 3.5);
    filter.connect(g);
    const oscs = ([['triangle', 1, 1], ['sine', 2, 0.35], ['sine', 3, 0.12]] as const).map(([type, mult, gain]) => {
      const o = ctx.createOscillator();
      const og = ctx.createGain();
      o.type = type;
      o.frequency.value = f * mult;
      og.gain.value = gain;
      o.connect(og).connect(filter);
      o.start(now);
      o.stop(now + 3.6);
      return o;
    });
    return { release: (t, fast) => this.releaseEnv(g, oscs, now, t, fast ? 0.015 : 0.08) };
  }

  /** Piano électrique type « Rhodes » : synthèse FM, son rond et cloché. */
  private epiano(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const g = this.out(ctx, 0.6);
    const amp = 0.1 + v * 0.25;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.004);
    g.gain.exponentialRampToValueAtTime(amp * 0.4, now + 1.2);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 5);
    const nodes: OscillatorNode[] = [];
    // corps (rapport 1:1) + tintement (rapport 14:1, très court)
    for (const [ratio, index, decay, level] of [[1, 1.6, 1.5, 1], [14, 3.5, 0.15, 0.25]] as const) {
      const car = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const lvl = ctx.createGain();
      car.frequency.value = f;
      mod.frequency.value = f * ratio;
      modGain.gain.setValueAtTime(f * index * (0.4 + v), now);
      modGain.gain.exponentialRampToValueAtTime(f * 0.05 + 1, now + decay);
      lvl.gain.value = level;
      mod.connect(modGain).connect(car.frequency);
      car.connect(lvl).connect(g);
      car.start(now);
      mod.start(now);
      car.stop(now + 5.2);
      mod.stop(now + 5.2);
      nodes.push(car, mod);
    }
    return { release: (t, fast) => this.releaseEnv(g, nodes, now, t, fast ? 0.015 : 0.12) };
  }

  /** Synthé lead : deux dents de scie désaccordées et un filtre qui s'ouvre. */
  private lead(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 6;
    filter.frequency.setValueAtTime(f * 1.5, now);
    filter.frequency.exponentialRampToValueAtTime(Math.min(16000, f * (6 + v * 10)), now + 0.04);
    filter.frequency.exponentialRampToValueAtTime(Math.min(12000, f * 4), now + 0.5);
    const g = this.out(ctx, 0.35);
    const amp = 0.08 + v * 0.13;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.01);
    g.gain.setTargetAtTime(amp * 0.75, now + 0.05, 0.2);
    filter.connect(g);
    const oscs = [-7, 7].map((cents) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = cents;
      o.connect(filter);
      o.start(now);
      return o;
    });
    const sub = ctx.createOscillator();
    const subG = ctx.createGain();
    sub.type = 'square';
    sub.frequency.value = f / 2;
    subG.gain.value = 0.35;
    sub.connect(subG).connect(filter);
    sub.start(now);
    oscs.push(sub);
    return { release: (t, fast) => this.releaseEnv(g, oscs, now, t, fast ? 0.015 : 0.08) };
  }

  /** Nappe : attaque lente, son large et doux qui tient tant que la touche est enfoncée. */
  private pad(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.min(9000, f * 3 + 600);
    filter.Q.value = 1;
    const g = this.out(ctx, 1.2);
    const amp = 0.05 + v * 0.06;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.35);
    filter.connect(g);
    const oscs: OscillatorNode[] = [];
    // voix légère (accompagnement) : pas de filtre qui ondule, deux oscillateurs au lieu de quatre
    if (!this.light) {
      const lfo = ctx.createOscillator();
      const lfoG = ctx.createGain();
      lfo.frequency.value = 0.3;
      lfoG.gain.value = f * 0.6;
      lfo.connect(lfoG).connect(filter.frequency);
      lfo.start(now);
      oscs.push(lfo);
    }
    for (const cents of this.light ? [-8, 9] : [-12, -4, 5, 13]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = cents;
      o.connect(filter);
      o.start(now);
      oscs.push(o);
    }
    return { release: (t, fast) => this.releaseEnv(g, oscs, now, t, fast ? 0.015 : 0.45) };
  }

  /** Rétro 8-bit : onde carrée façon console de jeux. */
  private retro(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const g = this.out(ctx, 0.15);
    const amp = 0.12 + v * 0.16;
    g.gain.setValueAtTime(amp, now);
    g.gain.setTargetAtTime(amp * 0.6, now + 0.02, 0.15);
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = f;
    o.connect(g);
    o.start(now);
    // petit vibrato après l'attaque
    const lfo = ctx.createOscillator();
    const lfoG = ctx.createGain();
    lfo.frequency.value = 6;
    lfoG.gain.setValueAtTime(0, now);
    lfoG.gain.linearRampToValueAtTime(f * 0.01, now + 0.4);
    lfo.connect(lfoG).connect(o.frequency);
    lfo.start(now);
    return { release: (t, fast) => this.releaseEnv(g, [o, lfo], now, t, fast ? 0.015 : 0.03) };
  }

  /** Orgue : tirasses 16', 8', 4' et 2 2/3', son tenu. */
  private organ(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const g = this.out(ctx, 0.8);
    const amp = 0.085 + v * 0.055;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.02);
    const oscs: OscillatorNode[] = [];
    for (const [mult, lvl] of [[0.5, 0.6], [1, 1], [2, 0.5], [3, 0.3], [4, 0.2]] as const) {
      const o = ctx.createOscillator();
      const og = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f * mult;
      og.gain.value = lvl;
      o.connect(og).connect(g);
      o.start(now);
      oscs.push(o);
    }
    return { release: (t, fast) => this.releaseEnv(g, oscs, now, t, fast ? 0.015 : 0.05) };
  }

  // ---------- Nouvelles sonorités ----------

  private pluckCache = new Map<string, { buf: AudioBuffer; rate: number }>();

  /**
   * Corde pincée par l'algorithme de Karplus-Strong : un bruit court circule dans une boucle de la
   * longueur d'une période, moyenné à chaque tour, ce qui l'adoucit et l'éteint comme une vraie
   * corde. Le son est calculé une fois par note puis gardé.
   */
  private pluckBuffer(ctx: BaseAudioContext, kind: PluckId, midi: number) {
    const key = `${kind}:${midi}`;
    const hit = this.pluckCache.get(key);
    if (hit) return hit;
    const p = PLUCK[kind];
    const sr = ctx.sampleRate;
    const f = mtof(midi);
    const N = Math.max(2, Math.round(sr / f));
    const len = Math.floor(sr * p.seconds);
    const y = new Float32Array(len);
    let seed = midi * 7919 + 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    // excitation : bruit plus ou moins filtré (corde plus ou moins brillante)
    let lp = 0;
    for (let i = 0; i < N; i++) {
      const n = rnd();
      lp += (1 - p.bright) * (n - lp);
      y[i] = p.bright * n + (1 - p.bright) * lp * 2;
    }
    // position de pincement : creuse certaines harmoniques (timbre plus « nasal » près du bord)
    const comb = Math.max(1, Math.round(N * p.pos));
    const ex = y.slice(0, N);
    for (let i = 0; i < N; i++) y[i] = ex[i] - 0.9 * (ex[i - comb] ?? 0);
    // les aigus s'éteignent plus vite, comme sur un vrai instrument
    const rho = Math.pow(p.sustain, 1 + Math.max(0, midi - 60) / 24);
    for (let i = N; i < len; i++) y[i] = rho * 0.5 * (y[i - N] + (y[i - N - 1] ?? 0));
    // normalisation
    let peak = 0;
    for (let i = 0; i < Math.min(len, N * 8); i++) peak = Math.max(peak, Math.abs(y[i]));
    if (peak > 0) for (let i = 0; i < len; i++) y[i] /= peak;
    const buf = ctx.createBuffer(1, len, sr);
    buf.getChannelData(0).set(y);
    // la moyenne ajoute une demi-période de retard : on corrige la justesse par la vitesse de lecture
    const entry = { buf, rate: f / (sr / (N + 0.5)) };
    this.pluckCache.set(key, entry);
    return entry;
  }

  private pluck(ctx: BaseAudioContext, kind: PluckId, midi: number, v: number, now: number): Voice {
    const p = PLUCK[kind];
    const { buf, rate } = this.pluckBuffer(ctx, kind, midi);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = this.out(ctx, p.reverb);
    let node: AudioNode = src;
    if (kind === 'guitar') {
      // caisse de résonance de la guitare
      const body = ctx.createBiquadFilter();
      body.type = 'peaking';
      body.frequency.value = 110;
      body.Q.value = 1.2;
      body.gain.value = 5;
      src.connect(body);
      node = body;
    }
    const amp = p.gain * (kind === 'harpsichord' ? 0.7 + v * 0.15 : 0.35 + v * 0.65); // le clavecin n'a presque pas de nuances
    g.gain.setValueAtTime(amp, now);
    node.connect(g);
    src.start(now);
    return { release: (t, fast) => this.releaseEnv(g, [src], now, t, fast ? 0.015 : p.release) };
  }

  /** Boîte à musique : lames métalliques, partiels inharmoniques qui s'éteignent vite dans l'aigu. */
  private musicbox(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const g = this.out(ctx, 0.7);
    g.gain.value = 0.22 + v * 0.28;
    const nodes: OscillatorNode[] = [];
    for (const [ratio, lvl, decay] of [[1, 1, 1.6], [3.9, 0.28, 0.5], [9.2, 0.08, 0.18]] as const) {
      const o = ctx.createOscillator();
      const og = ctx.createGain();
      o.frequency.value = f * ratio;
      og.gain.setValueAtTime(lvl, now);
      og.gain.exponentialRampToValueAtTime(0.0005, now + decay * (1 + Math.max(0, 72 - midi) / 36));
      o.connect(og).connect(g);
      o.start(now);
      o.stop(now + 4);
      nodes.push(o);
    }
    return { release: (t, fast) => this.releaseEnv(g, nodes, now, t, fast ? 0.015 : 0.6) };
  }

  /** Marimba : lame de bois, partiel « quatre fois » caractéristique, petit claquement d'attaque. */
  private marimba(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const g = this.out(ctx, 0.5);
    g.gain.value = 0.36 + v * 0.46;
    const nodes: AudioScheduledSourceNode[] = [];
    const decay = 1.1 * Math.pow(0.5, Math.max(0, midi - 60) / 24);
    for (const [ratio, lvl, d] of [[1, 1, decay], [3.93, 0.3, decay * 0.35], [9.8, 0.05, 0.05]] as const) {
      const o = ctx.createOscillator();
      const og = ctx.createGain();
      o.frequency.value = f * ratio;
      og.gain.setValueAtTime(0, now);
      og.gain.linearRampToValueAtTime(lvl, now + 0.003);
      og.gain.exponentialRampToValueAtTime(0.0005, now + d);
      o.connect(og).connect(g);
      o.start(now);
      o.stop(now + d + 0.05);
      nodes.push(o);
    }
    return { release: (t, fast) => this.releaseEnv(g, nodes, now, t, fast ? 0.015 : 0.15) };
  }

  /** Cordes d'orchestre : plusieurs instruments légèrement désaccordés, archet doux et vibrato. */
  private strings(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.min(8000, f * 4 + 900);
    filter.Q.value = 0.7;
    const g = this.out(ctx, 1);
    const amp = 0.085 + v * 0.12;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.18);
    filter.connect(g);
    const vib = ctx.createOscillator();
    const vibG = ctx.createGain();
    vib.frequency.value = 5.5;
    vibG.gain.setValueAtTime(0, now);
    vibG.gain.linearRampToValueAtTime(f * 0.004, now + 0.5); // le vibrato arrive après l'attaque
    vib.connect(vibG);
    // voix légère (accompagnement) : sans vibrato (calcul coûteux), deux oscillateurs au lieu de trois
    const nodes: OscillatorNode[] = [];
    if (!this.light) {
      vib.start(now);
      nodes.push(vib);
    }
    for (const cents of this.light ? [-7, 6] : [-7, 0, 6]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = cents;
      if (!this.light) vibG.connect(o.frequency);
      o.connect(filter);
      o.start(now);
      nodes.push(o);
    }
    return { release: (t, fast) => this.releaseEnv(g, nodes, now, t, fast ? 0.015 : 0.25) };
  }

  /** Flûte : son presque pur, souffle léger, vibrato. */
  private flute(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const g = this.out(ctx, 0.7);
    const amp = 0.1 + v * 0.12;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.06);
    const vib = ctx.createOscillator();
    const vibG = ctx.createGain();
    vib.frequency.value = 5;
    vibG.gain.setValueAtTime(0, now);
    vibG.gain.linearRampToValueAtTime(f * 0.003, now + 0.4);
    vib.connect(vibG);
    vib.start(now);
    const nodes: AudioScheduledSourceNode[] = [vib];
    const light = this.light;
    for (const [mult, lvl] of light ? ([[1, 1], [2, 0.18]] as const) : ([[1, 1], [2, 0.18], [3, 0.05]] as const)) {
      const o = ctx.createOscillator();
      const og = ctx.createGain();
      o.frequency.value = f * mult;
      og.gain.value = lvl;
      if (!light) vibG.connect(o.frequency);
      o.connect(og).connect(g);
      o.start(now);
      nodes.push(o);
    }
    // souffle : bruit filtré autour de la note, plus présent à l'attaque
    const noise = this.noise(ctx, now, 600);
    noise.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = f * 2;
    bp.Q.value = 2;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.35, now);
    ng.gain.exponentialRampToValueAtTime(0.06, now + 0.25);
    noise.connect(bp).connect(ng).connect(g);
    nodes.push(noise);
    return { release: (t, fast) => this.releaseEnv(g, nodes, now, t, fast ? 0.015 : 0.08) };
  }

  // ---------- Puces FM Yamaha (PC-9801) ----------

  private chipBus = new Map<ChipKind, AudioNode>();

  /**
   * Sortie de la « carte son » : le convertisseur de la YM2203 (carte 26K) a une faible résolution,
   * d'où un son granuleux et des aigus étouffés ; celui de la carte 86 (YM2608) est plus propre.
   */
  private chip(ctx: BaseAudioContext, kind: ChipKind): AudioNode {
    const hit = this.chipBus.get(kind);
    if (hit) return hit;
    const bits = CHIPS[kind].bits;
    const steps = 2 ** (bits - 1);
    const curve = new Float32Array(4096);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.round(x * steps) / steps;
    }
    const crush = ctx.createWaveShaper();
    crush.curve = curve;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = CHIPS[kind].lowpass;
    lp.Q.value = 0.5;
    crush.connect(lp).connect(this.master!);
    this.chipBus.set(kind, crush);
    return crush;
  }

  /**
   * Synthèse FM à 4 opérateurs, façon puces Yamaha OPN/OPNA, algorithme 4 :
   * deux paires (modulateur → porteuse) en parallèle. La première donne le corps du son, la
   * seconde une octave légèrement désaccordée. L'indice de modulation chute après l'attaque :
   * attaque brillante, puis son plus rond, comme les pianos FM des jeux PC-98.
   * La YM2608 a un LFO (léger vibrato retardé) ; la YM2203 n'en a pas.
   */
  private opn(ctx: BaseAudioContext, midi: number, v: number, now: number, kind: '26k' | '86'): Voice {
    const f = mtof(midi);
    const out = ctx.createGain();
    out.connect(this.chip(ctx, kind));
    // un soupçon de salle pour la carte 86 (sortie stéréo plus « large »)
    if (kind === '86') {
      const s = ctx.createGain();
      s.gain.value = 0.25;
      out.connect(s).connect(this.reverbSend!);
    }
    const amp = 0.12 + v * 0.16;
    out.gain.setValueAtTime(amp, now);
    const nodes: OscillatorNode[] = [];
    // [rapport porteuse, rapport modulateur, indice max, indice tenu, chute (s), niveau, désaccord en cents]
    const pairs: [number, number, number, number, number, number, number][] = [
      [1, 1, 2.6 + v * 1.6, 0.7, 0.35, 1, 0],
      [2, 3, 1.4, 0.15, 0.12, 0.32, kind === '86' ? 4 : 7],
    ];
    let vib: GainNode | null = null;
    if (kind === '86') {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 5.6;
      vib = ctx.createGain();
      vib.gain.setValueAtTime(0, now);
      vib.gain.linearRampToValueAtTime(f * 0.006, now + 0.6);
      lfo.connect(vib);
      lfo.start(now);
      nodes.push(lfo);
    }
    for (const [cr, mr, idxMax, idxHold, fall, level, cents] of pairs) {
      const car = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const env = ctx.createGain();
      car.frequency.value = f * cr;
      car.detune.value = cents;
      mod.frequency.value = f * mr;
      mod.detune.value = cents;
      // indice de modulation (en Hz de déviation) : fort à l'attaque, puis tenu
      modGain.gain.setValueAtTime(f * mr * idxMax, now);
      modGain.gain.setTargetAtTime(f * mr * idxHold, now + 0.005, fall);
      mod.connect(modGain).connect(car.frequency);
      if (vib) vib.connect(car.frequency);
      // enveloppe de la porteuse : attaque immédiate, déclin vers le maintien, puis lente extinction
      env.gain.setValueAtTime(level, now);
      env.gain.setTargetAtTime(level * 0.55, now + 0.01, 0.35);
      env.gain.setTargetAtTime(0, now + 0.8, 2.2);
      car.connect(env).connect(out);
      car.start(now);
      mod.start(now);
      nodes.push(car, mod);
    }
    return { release: (t, fast) => this.releaseEnv(out, nodes, now, t, fast ? 0.015 : 0.09) };
  }

  /** Basse : son rond et grave (onde triangle + sous-octave), qui s'assourdit en tenant. */
  private bass(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 2;
    filter.frequency.setValueAtTime(Math.min(8000, f * (6 + v * 6)), now);
    filter.frequency.setTargetAtTime(Math.min(4000, f * 2.5), now + 0.01, 0.15);
    const g = this.out(ctx, 0.15);
    const amp = 0.16 + v * 0.2;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.006);
    g.gain.setTargetAtTime(amp * 0.55, now + 0.03, 0.4);
    filter.connect(g);
    const a = ctx.createOscillator();
    a.type = 'triangle';
    a.frequency.value = f;
    const b = ctx.createOscillator();
    const bg = ctx.createGain();
    b.type = 'square';
    b.frequency.value = f;
    bg.gain.value = 0.18;
    a.connect(filter);
    b.connect(bg).connect(filter);
    a.start(now);
    b.start(now);
    return { release: (t, fast) => this.releaseEnv(g, [a, b], now, t, fast ? 0.015 : 0.06) };
  }

  /** Cuivres : le son s'ouvre (filtre qui monte) à l'attaque, comme un souffle dans une trompette. */
  private brass(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.5;
    filter.frequency.setValueAtTime(f * 1.2, now);
    filter.frequency.linearRampToValueAtTime(Math.min(12000, f * (3 + v * 5)), now + 0.06);
    filter.frequency.setTargetAtTime(Math.min(9000, f * 3), now + 0.08, 0.3);
    const g = this.out(ctx, 0.35);
    const amp = 0.07 + v * 0.1;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.04);
    g.gain.setTargetAtTime(amp * 0.8, now + 0.06, 0.3);
    filter.connect(g);
    const oscs = [-5, 5].map((cents) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = cents;
      o.connect(filter);
      o.start(now);
      return o;
    });
    return { release: (t, fast) => this.releaseEnv(g, oscs, now, t, fast ? 0.015 : 0.07) };
  }

  /** Bruit blanc partagé par les sons de batterie */
  private noiseBuf: AudioBuffer | null = null;
  /** Charleston ouvert en cours : le charleston fermé l'étouffe, comme une vraie pédale */
  private openHat: Voice | null = null;

  private noise(ctx: BaseAudioContext, now: number, dur: number): AudioBufferSourceNode {
    if (!this.noiseBuf) {
      const len = ctx.sampleRate * 2;
      this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      let seed = 987654;
      for (let i = 0; i < len; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        d[i] = seed / 2147483648 - 1;
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.start(now, Math.random() * 1.5);
    src.stop(now + dur);
    return src;
  }

  /**
   * Batterie General MIDI (canal 10) : chaque numéro de note est un élément de la batterie
   * (36 grosse caisse, 38 caisse claire, 42 charleston…). Sons synthétisés, sans échantillon.
   */
  private drum(ctx: BaseAudioContext, note: number, v: number, now: number): Voice {
    const g = this.out(ctx, 0.12);
    const nodes: AudioScheduledSourceNode[] = [];
    const env = (peak: number, decay: number) => {
      g.gain.setValueAtTime(peak * (0.4 + v * 0.6), now);
      g.gain.setTargetAtTime(0, now + 0.002, decay / 4);
      return now + decay * 1.5;
    };
    // son accordé qui descend (grosse caisse, toms)
    const thump = (from: number, to: number, decay: number, peak: number) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(from, now);
      o.frequency.exponentialRampToValueAtTime(to, now + decay * 0.5);
      o.connect(g);
      o.start(now);
      o.stop(env(peak, decay));
      nodes.push(o);
    };
    // bruit filtré (caisse claire, charleston, cymbales)
    const hiss = (type: BiquadFilterType, freq: number, decay: number, peak: number, q = 0.7) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const end = env(peak, decay);
      const n = this.noise(ctx, now, end - now);
      n.connect(f).connect(g);
      nodes.push(n);
    };
    const tone = (type: OscillatorType, freq: number, decay: number, peak: number) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      const og = ctx.createGain();
      og.gain.value = peak;
      o.connect(og).connect(g);
      o.start(now);
      o.stop(now + decay * 1.5);
      nodes.push(o);
    };
    const TOMS: Record<number, number> = { 41: 70, 43: 85, 45: 105, 47: 125, 48: 150, 50: 180 };
    if (note === 35 || note === 36) thump(160, 45, 0.4, 1.1);
    else if (note === 38 || note === 40) {
      hiss('highpass', 1800, 0.2, 0.55);
      tone('triangle', 185, 0.1, 0.5);
    } else if (note === 37) hiss('bandpass', 2500, 0.05, 0.9, 2);
    else if (note === 39) hiss('bandpass', 1200, 0.15, 0.8, 1.5);
    else if (note === 42 || note === 44) {
      this.openHat?.release(now, true);
      this.openHat = null;
      hiss('highpass', 7500, 0.05, 0.6);
    } else if (note === 46) hiss('highpass', 7000, 0.4, 0.3);
    else if (TOMS[note]) thump(TOMS[note] * 1.6, TOMS[note], 0.35, 0.9);
    else if (note === 49 || note === 52 || note === 55 || note === 57) hiss('highpass', 5000, 1.4, 0.22);
    else if (note === 51 || note === 59) hiss('bandpass', 7000, 0.7, 0.25, 1.2);
    else if (note === 53) {
      tone('sine', 820, 0.6, 0.3);
      tone('sine', 1230, 0.5, 0.15);
      env(1, 0.6);
    } else if (note === 56) {
      tone('square', 540, 0.25, 0.12);
      tone('square', 800, 0.25, 0.12);
      env(1, 0.25);
    } else if (note === 54 || note === 69 || note === 70 || note === 82) hiss('highpass', 6000, 0.09, 0.35);
    else if (note >= 60 && note <= 68) thump(note < 64 ? 330 : 260, note < 64 ? 220 : 170, 0.2, 0.6); // congas, bongos, timbales
    else if (note === 75 || note === 76 || note === 77) {
      // claves, wood-block
      tone('sine', note === 75 ? 2500 : 1000, 0.06, 0.4);
      env(1, 0.06);
    }
    else hiss('bandpass', 3000, 0.1, 0.4, 1);
    const voice: Voice = {
      release: (t, fast) => {
        if (!fast) return; // une frappe de batterie sonne jusqu'au bout
        holdAt(g.gain, t, this.ctx);
        g.gain.setTargetAtTime(0, t, 0.01);
        this.stopAll(nodes, t + 0.08);
      },
    };
    if (note === 46) this.openHat = voice;
    return voice;
  }

  // ---------- Synthwave & darkwave ----------

  private chorusIn: GainNode | null = null;
  private waves = new Map<string, PeriodicWave>();
  private amigaBuf: AudioBuffer | null = null;

  /**
   * Chorus stéréo (façon Roland Juno) : deux copies du son légèrement retardées, dont le retard
   * ondule lentement, placées à gauche et à droite. C'est ce qui rend les synthés des années 80 larges.
   */
  private chorus(ctx: BaseAudioContext): GainNode {
    if (this.chorusIn) return this.chorusIn;
    const inp = ctx.createGain();
    inp.connect(this.master!);
    for (const [pan, rate, phase] of [[-0.75, 0.5, 0], [0.75, 0.63, 0.5]] as const) {
      const d = ctx.createDelay(0.05);
      d.delayTime.value = 0.011 + phase * 0.004;
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = rate;
      depth.gain.value = 0.0035;
      lfo.connect(depth).connect(d.delayTime);
      lfo.start();
      const w = ctx.createGain();
      w.gain.value = 0.7;
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      inp.connect(d).connect(w).connect(p).connect(this.master!);
    }
    this.chorusIn = inp;
    return inp;
  }

  /** Sortie d'une voix vers une destination (chorus, puce…) + envoi de réverbération */
  private outTo(ctx: BaseAudioContext, dest: AudioNode, reverb: number): GainNode {
    const g = ctx.createGain();
    g.connect(dest);
    if (reverb > 0) g.connect(this.sendBus(ctx, reverb));
    return g;
  }

  /** Onde périodique mise en cache (une par contexte) */
  private wave(ctx: BaseAudioContext, name: string, make: () => { re: Float32Array; im: Float32Array }): PeriodicWave {
    let w = this.waves.get(name);
    if (!w) {
      const { re, im } = make();
      w = ctx.createPeriodicWave(re, im, { disableNormalization: false });
      this.waves.set(name, w);
    }
    return w;
  }

  /** Onde carrée de rapport cyclique donné (12,5 %, 25 %…), sans repliement */
  private pulseWave(ctx: BaseAudioContext, duty: number): PeriodicWave {
    return this.wave(ctx, `pulse${duty}`, () => {
      const H = 64;
      const re = new Float32Array(H + 1);
      const im = new Float32Array(H + 1);
      for (let k = 1; k <= H; k++) {
        re[k] = (2 / (Math.PI * k)) * Math.sin(2 * Math.PI * k * duty);
        im[k] = (2 / (Math.PI * k)) * (1 - Math.cos(2 * Math.PI * k * duty));
      }
      return { re, im };
    });
  }

  /**
   * Onde « pulse » à largeur variable (PWM) : une dent de scie moins la même, décalée dans le temps.
   * Le décalage (donc la largeur) ondule avec un LFO : le son « bouge », comme sur un Juno ou un SID.
   */
  private pwm(ctx: BaseAudioContext, f: number, now: number, dest: AudioNode, duty: number, depth: number, rate: number, detune = 0): AudioScheduledSourceNode[] {
    const a = ctx.createOscillator();
    const b = ctx.createOscillator();
    a.type = b.type = 'sawtooth';
    a.frequency.value = b.frequency.value = f;
    a.detune.value = b.detune.value = detune;
    const inv = ctx.createGain();
    inv.gain.value = -1;
    const d = ctx.createDelay(0.1);
    d.delayTime.value = duty / f;
    const hp = ctx.createBiquadFilter(); // retire la composante continue de la différence
    hp.type = 'highpass';
    hp.frequency.value = 25;
    a.connect(hp);
    b.connect(d).connect(inv).connect(hp);
    hp.connect(dest);
    const nodes: AudioScheduledSourceNode[] = [a, b];
    if (depth > 0) {
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = rate;
      lg.gain.value = depth / f;
      lfo.connect(lg).connect(d.delayTime);
      lfo.start(now);
      nodes.push(lfo);
    }
    a.start(now);
    b.start(now);
    return nodes;
  }

  /** Supersaw : sept dents de scie désaccordées, filtrées et élargies par le chorus. */
  private supersaw(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.min(14000, f * 4 + 2500);
    filter.Q.value = 0.7;
    const g = this.outTo(ctx, this.chorus(ctx), 0.9);
    const amp = 0.09 + v * 0.12;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.02);
    g.gain.setTargetAtTime(amp * 0.85, now + 0.05, 0.3);
    filter.connect(g);
    const det = this.light ? [-14, 0, 14] : [-26, -15, -6, 0, 6, 15, 26];
    const each = ctx.createGain();
    each.gain.value = 1 / Math.sqrt(det.length);
    each.connect(filter);
    const oscs = det.map((c) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = c;
      o.connect(each);
      o.start(now);
      return o;
    });
    return { release: (t, fast) => this.releaseEnv(g, oscs, now, t, fast ? 0.015 : 0.3) };
  }

  /** Cuivres synthé : le filtre s'ouvre en gonflant à l'attaque (« brass » des polysynthés 80). */
  private synthbrass(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 2;
    filter.frequency.setValueAtTime(f * 1.2, now);
    filter.frequency.exponentialRampToValueAtTime(Math.min(14000, f * (5 + v * 4)), now + 0.12);
    filter.frequency.exponentialRampToValueAtTime(Math.min(10000, f * 3.5), now + 0.6);
    const g = this.outTo(ctx, this.chorus(ctx), 0.6);
    const amp = 0.06 + v * 0.08;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.06);
    g.gain.setTargetAtTime(amp * 0.8, now + 0.1, 0.4);
    filter.connect(g);
    const oscs = [-8, 8].map((c) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = c;
      o.connect(filter);
      o.start(now);
      return o;
    });
    return { release: (t, fast) => this.releaseEnv(g, oscs, now, t, fast ? 0.015 : 0.18) };
  }

  /** Cordes synthé façon Juno : onde pulse qui ondule (PWM) et chorus, attaque douce. */
  private polysynth(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.min(12000, f * 3 + 1500);
    filter.Q.value = 0.8;
    const g = this.outTo(ctx, this.chorus(ctx), 0.9);
    const amp = 0.05 + v * 0.06;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.14);
    filter.connect(g);
    const nodes = this.pwm(ctx, f, now, filter, 0.35, this.light ? 0 : 0.12, 0.8);
    return { release: (t, fast) => this.releaseEnv(g, nodes, now, t, fast ? 0.015 : 0.5) };
  }

  /** Nappe sombre : pulse lente et filtre fermé qui respire, sous-octave, longue réverbération. */
  private darkpad(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.min(6000, f * 1.6 + 350);
    filter.Q.value = 3;
    const g = this.outTo(ctx, this.chorus(ctx), 1.6);
    const amp = 0.07 + v * 0.07;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.45);
    filter.connect(g);
    const nodes = this.pwm(ctx, f, now, filter, 0.3, this.light ? 0 : 0.15, 0.25);
    const sub = ctx.createOscillator();
    const subG = ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.value = f / 2;
    subG.gain.value = 0.5;
    sub.connect(subG).connect(filter);
    sub.start(now);
    nodes.push(sub);
    if (!this.light) {
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = 0.12;
      lg.gain.value = f * 0.5 + 150;
      lfo.connect(lg).connect(filter.frequency);
      lfo.start(now);
      nodes.push(lfo);
    }
    return { release: (t, fast) => this.releaseEnv(g, nodes, now, t, fast ? 0.015 : 1.2) };
  }

  /** Pluck d'arpégiateur : attaque claquante, filtre qui se referme vite, écho. */
  private pluck80(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 5;
    filter.frequency.setValueAtTime(Math.min(16000, f * (8 + v * 8)), now);
    filter.frequency.setTargetAtTime(f * 1.4, now, 0.09);
    const g = this.outTo(ctx, this.chorus(ctx), 0.6);
    const amp = 0.09 + v * 0.1;
    g.gain.setValueAtTime(amp, now);
    g.gain.setTargetAtTime(0, now + 0.005, 0.35);
    if (this.echoSend && !this.light) {
      const e = ctx.createGain();
      e.gain.value = 0.5;
      g.connect(e).connect(this.echoSend);
    }
    filter.connect(g);
    const oscs = (['sawtooth', 'square'] as const).map((type, i) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.detune.value = i ? -6 : 6;
      o.connect(filter);
      o.start(now);
      return o;
    });
    return { release: (t, fast) => this.releaseEnv(g, oscs, now, t, fast ? 0.015 : 0.12) };
  }

  /** Basse synthé analogique : dent de scie et carré, filtre résonant qui claque puis se referme. */
  private synthbass(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 7;
    filter.frequency.setValueAtTime(Math.min(12000, f * (6 + v * 8)), now);
    filter.frequency.setTargetAtTime(f * 2, now, 0.12);
    const g = this.out(ctx, 0.05);
    const amp = 0.1 + v * 0.12;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.004);
    g.gain.setTargetAtTime(amp * 0.75, now + 0.01, 0.25);
    filter.connect(g);
    const oscs = (['sawtooth', 'square'] as const).map((type, i) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.detune.value = i ? -7 : 0;
      o.connect(filter);
      o.start(now);
      return o;
    });
    return { release: (t, fast) => this.releaseEnv(g, oscs, now, t, fast ? 0.015 : 0.06) };
  }

  /** Cloches FM façon DX7 : modulateur à un rapport non entier (3,5), son métallique qui s'éteint seul. */
  private fmbell(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const g = this.out(ctx, 1.0);
    const amp = 0.1 + v * 0.12;
    g.gain.setValueAtTime(amp, now);
    g.gain.setTargetAtTime(0, now + 0.01, 1.6);
    const nodes: OscillatorNode[] = [];
    for (const [ratio, idx, fall, level] of [[3.5, 3.5 + v * 2, 0.5, 1], [1, 1.2, 0.3, 0.5]] as const) {
      const car = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const mg = ctx.createGain();
      const lv = ctx.createGain();
      car.frequency.value = f;
      mod.frequency.value = f * ratio;
      mg.gain.setValueAtTime(f * ratio * idx, now);
      mg.gain.setTargetAtTime(f * ratio * idx * 0.15, now + 0.005, fall);
      lv.gain.value = level;
      mod.connect(mg).connect(car.frequency);
      car.connect(lv).connect(g);
      car.start(now);
      mod.start(now);
      nodes.push(car, mod);
    }
    return { release: (t, fast) => this.releaseEnv(g, nodes, now, t, fast ? 0.015 : 0.8) };
  }

  // ---------- Ordinateurs et consoles des années 80-90 ----------

  /** Commodore 64 (SID) : onde pulse dont la largeur balaie, filtre résonant analogique. */
  private c64(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 6;
    filter.frequency.setValueAtTime(Math.min(12000, f * 10), now);
    filter.frequency.setTargetAtTime(Math.min(8000, f * 2.5), now, 0.2);
    const g = this.out(ctx, 0.1);
    const amp = 0.08 + v * 0.1;
    g.gain.setValueAtTime(amp, now);
    g.gain.setTargetAtTime(amp * 0.7, now + 0.01, 0.15);
    filter.connect(g);
    const nodes = this.pwm(ctx, f, now, filter, 0.3, 0.15, 3.2);
    return { release: (t, fast) => this.releaseEnv(g, nodes, now, t, fast ? 0.015 : 0.08) };
  }

  /** ZX Spectrum / PC speaker : un seul bit, donc un carré sans nuances, ni volume ni filtre. */
  private beeper(ctx: BaseAudioContext, midi: number, now: number): Voice {
    const f = mtof(midi);
    const g = this.out(ctx, 0);
    g.gain.setValueAtTime(0.1, now); // 1 bit : la force de la touche ne change rien
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = f;
    o.connect(g);
    o.start(now);
    return { release: (t) => this.releaseEnv(g, [o], now, t, 0.003) };
  }

  /** Atari ST (YM2149) : carré, volume sur 16 paliers qui descend par marches. */
  private atarist(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const g = this.outTo(ctx, this.chip(ctx, 'ym'), 0.05);
    const top = Math.round(11 + v * 4); // palier de départ (sur 15)
    // paliers du YM2149 : environ 3 dB chacun
    const level = (k: number) => 0.34 * Math.pow(10, (-3 * (15 - k)) / 20);
    for (let i = 0; i <= 4; i++) g.gain.setValueAtTime(level(Math.max(0, top - i)), now + i * 0.06);
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = f;
    o.connect(g);
    o.start(now);
    return { release: (t, fast) => this.releaseEnv(g, [o], now, t, fast ? 0.01 : 0.04) };
  }

  /** Game Boy : onde pulse à 25 %, volume sur 4 bits qui décroît par paliers. */
  private gameboy(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const hp = ctx.createBiquadFilter(); // condensateur de sortie de la console
    hp.type = 'highpass';
    hp.frequency.value = 90;
    hp.connect(this.chip(ctx, 'gb'));
    const g = this.outTo(ctx, hp, 0.05);
    const top = Math.round(10 + v * 5);
    for (let i = 0; i <= 6; i++) g.gain.setValueAtTime(0.018 * Math.max(5, top - i), now + i * 0.07);
    const o = ctx.createOscillator();
    o.setPeriodicWave(this.pulseWave(ctx, 0.25));
    o.frequency.value = f;
    o.connect(g);
    o.start(now);
    return { release: (t, fast) => this.releaseEnv(g, [o], now, t, fast ? 0.01 : 0.03) };
  }

  /**
   * AdLib / Sound Blaster (Yamaha OPL2) : FM à deux opérateurs ; la porteuse utilise l'onde
   * « demi-sinus » propre à l'OPL2, d'où ce timbre un peu nasal des jeux PC DOS.
   */
  private adlib(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const g = this.outTo(ctx, this.chip(ctx, 'opl'), 0.15);
    const amp = 0.13 + v * 0.14;
    g.gain.setValueAtTime(amp, now);
    g.gain.setTargetAtTime(amp * 0.6, now + 0.01, 0.4);
    const car = ctx.createOscillator();
    car.setPeriodicWave(
      this.wave(ctx, 'halfsine', () => {
        const n = 256;
        return waveCoefficients(Array.from({ length: n }, (_, i) => Math.max(0, Math.sin((2 * Math.PI * (i + 0.5)) / n))), 48);
      }),
    );
    car.frequency.value = f;
    const mod = ctx.createOscillator();
    const mg = ctx.createGain();
    mod.frequency.value = f * 2;
    mg.gain.setValueAtTime(f * 2 * (1.6 + v), now);
    mg.gain.setTargetAtTime(f * 2 * 0.5, now + 0.005, 0.25);
    mod.connect(mg).connect(car.frequency);
    car.connect(g);
    car.start(now);
    mod.start(now);
    return { release: (t, fast) => this.releaseEnv(g, [car, mod], now, t, fast ? 0.015 : 0.08) };
  }

  /** Amiga (puce Paula) : un échantillon 8 bits court joué en boucle, au son granuleux et chaud. */
  private amiga(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    if (!this.amigaBuf) {
      // une période de 64 valeurs sur 8 bits : timbre de « cordes » des modules de jeux
      const n = 64;
      const b = ctx.createBuffer(1, n, 22050);
      const d = b.getChannelData(0);
      for (let i = 0; i < n; i++) {
        const x = (2 * Math.PI * i) / n;
        let y = 0;
        for (let k = 1; k <= 9; k++) y += (Math.sin(k * x) / k) * (k % 2 ? 1 : 0.6);
        d[i] = Math.round(y * 0.55 * 127) / 128;
      }
      this.amigaBuf = b;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.amigaBuf;
    src.loop = true;
    src.playbackRate.value = (f * 64) / 22050;
    const g = this.outTo(ctx, this.chip(ctx, 'amiga'), 0.3);
    const amp = 0.15 + v * 0.18;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.01);
    g.gain.setTargetAtTime(amp * 0.7, now + 0.02, 0.5);
    src.connect(g);
    src.start(now);
    return { release: (t, fast) => this.releaseEnv(g, [src], now, t, fast ? 0.015 : 0.1) };
  }

  /** MSX (Konami SCC) : table d'onde de 32 valeurs, d'où ce son « en marches d'escalier ». */
  private msx(ctx: BaseAudioContext, midi: number, v: number, now: number): Voice {
    const f = mtof(midi);
    const g = this.outTo(ctx, this.chip(ctx, 'scc'), 0.1);
    const amp = 0.14 + v * 0.14;
    g.gain.setValueAtTime(amp, now);
    g.gain.setTargetAtTime(amp * 0.75, now + 0.02, 0.3);
    const o = ctx.createOscillator();
    o.setPeriodicWave(
      this.wave(ctx, 'scc', () => {
        // onde « cuivrée » typique des musiques Konami (32 valeurs signées)
        const t = [0, 40, 80, 100, 120, 110, 100, 80, 60, 40, 20, 10, 0, -10, -20, -30, -40, -50, -60, -70, -80, -90, -100, -110, -120, -110, -100, -80, -60, -40, -20, -10];
        return waveCoefficients(t.map((x) => x / 128), 64);
      }),
    );
    o.frequency.value = f;
    o.connect(g);
    o.start(now);
    return { release: (t, fast) => this.releaseEnv(g, [o], now, t, fast ? 0.015 : 0.04) };
  }

  // ---------- Sons créés (éditeur de sons) ----------

  private crushBus = new Map<number, AudioNode>();
  private loopNoise: AudioBuffer | null = null;
  private analyserNode: AnalyserNode | null = null;

  /** Analyseur branché sur la sortie (oscilloscope de l'éditeur de sons) */
  tap(): AnalyserNode {
    const ctx = this.ensure();
    if (!this.analyserNode) {
      this.analyserNode = ctx.createAnalyser();
      this.analyserNode.fftSize = 2048;
      this.master!.connect(this.analyserNode);
    }
    return this.analyserNode;
  }

  /** Sortie à résolution réduite (son de puce) : une par nombre de bits */
  private crusher(ctx: BaseAudioContext, bits: number): AudioNode {
    const hit = this.crushBus.get(bits);
    if (hit) return hit;
    const steps = 2 ** (bits - 1);
    const curve = new Float32Array(4096);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.round(x * steps) / steps;
    }
    const sh = ctx.createWaveShaper();
    sh.curve = curve;
    sh.connect(this.master!);
    this.crushBus.set(bits, sh);
    return sh;
  }

  private halfSine(ctx: BaseAudioContext): PeriodicWave {
    return this.wave(ctx, 'halfsine', () => {
      const n = 256;
      return waveCoefficients(Array.from({ length: n }, (_, i) => Math.max(0, Math.sin((2 * Math.PI * (i + 0.5)) / n))), 48);
    });
  }

  private patchOsc(ctx: BaseAudioContext, w: PatchWave, freq: number): OscillatorNode {
    const o = ctx.createOscillator();
    if (w === 'pulse25') o.setPeriodicWave(this.pulseWave(ctx, 0.25));
    else if (w === 'pulse12') o.setPeriodicWave(this.pulseWave(ctx, 0.125));
    else if (w === 'halfsine') o.setPeriodicWave(this.halfSine(ctx));
    else o.type = w;
    o.frequency.value = freq;
    return o;
  }

  private wtCache = new Map<string, PeriodicWave[]>();
  private wtCurves: Float32Array<ArrayBuffer>[] = [];

  /** Ondes de la table d'un son, prêtes pour les oscillateurs (une liste par réglage) */
  private wtWaves(ctx: BaseAudioContext, P: Patch): PeriodicWave[] {
    const key = `${P.wt}|${P.wtWarp}|${P.wtWarpAmt.toFixed(2)}|${P.wt === 'drawn' ? P.wtDraw.join(',') : ''}`;
    let w = this.wtCache.get(key);
    if (!w) {
      w = wavetableFrames(P).map((f) => {
        const H = 96;
        const re = new Float32Array(H + 1);
        const im = new Float32Array(H + 1);
        for (let k = 1; k <= H; k++) {
          let a = 0;
          let b = 0;
          for (let j = 0; j < WT_N; j++) {
            a += f[j] * Math.cos((2 * Math.PI * k * j) / WT_N);
            b += f[j] * Math.sin((2 * Math.PI * k * j) / WT_N);
          }
          re[k] = (2 * a) / WT_N;
          im[k] = (2 * b) / WT_N;
        }
        return ctx.createPeriodicWave(re, im);
      });
      if (this.wtCache.size > 40) this.wtCache.clear();
      this.wtCache.set(key, w);
    }
    return w;
  }

  /** Poids de l'onde k selon la position (0..1) : courbe en triangle, la somme des poids vaut 1 */
  private wtCurve(k: number): Float32Array<ArrayBuffer> {
    if (!this.wtCurves[k]) {
      const n = 1025;
      const c = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * 2 - 1; // entrée du façonneur : -1..1
        const pos = Math.max(0, Math.min(1, x));
        c[i] = Math.max(0, 1 - Math.abs(pos * (WT_FRAMES - 1) - k));
      }
      this.wtCurves[k] = c;
    }
    return this.wtCurves[k];
  }

  /**
   * Oscillateur à table d'ondes : 8 oscillateurs (un par onde de la table), en phase, dont les
   * volumes suivent la position (glissement d'une onde à la suivante). La position est un signal :
   * réglage fixe + mouvement à l'attaque + oscillation (LFO).
   */
  private wavetable(ctx: BaseAudioContext, P: Patch, f: number, now: number, mix: AudioNode, pitched: OscillatorNode[], nodes: AudioScheduledSourceNode[]) {
    const waves = this.wtWaves(ctx, P);
    const pos = ctx.createGain();
    const base = ctx.createConstantSource();
    base.offset.value = P.wtPos;
    base.connect(pos);
    base.start(now);
    nodes.push(base);
    if (P.wtEnv) {
      const e = ctx.createConstantSource();
      const eg = ctx.createGain();
      eg.gain.setValueAtTime(0, now);
      eg.gain.linearRampToValueAtTime(P.wtEnv, now + Math.max(0.01, P.wtEnvTime));
      e.connect(eg).connect(pos);
      e.start(now);
      nodes.push(e);
    }
    if (P.wtLfo > 0) {
      const l = ctx.createOscillator();
      l.frequency.value = P.wtLfoRate;
      const lg = ctx.createGain();
      lg.gain.value = P.wtLfo * 0.5;
      l.connect(lg).connect(pos);
      l.start(now);
      nodes.push(l);
    }
    const weights = waves.map((_, k) => {
      const sh = ctx.createWaveShaper();
      sh.curve = this.wtCurve(k);
      pos.connect(sh);
      return sh;
    });
    const nv = this.light ? 1 : Math.min(4, Math.max(1, Math.round(P.unison)));
    const g = ctx.createGain();
    g.gain.value = P.wtLevel / Math.sqrt(nv);
    g.connect(mix);
    for (let u = 0; u < nv; u++) {
      const det = nv > 1 ? P.spread * ((2 * u) / (nv - 1) - 1) : 0;
      waves.forEach((w, k) => {
        const o = ctx.createOscillator();
        o.setPeriodicWave(w);
        o.frequency.value = f * 2 ** P.wtOct;
        o.detune.value = det;
        const fg = ctx.createGain();
        fg.gain.value = 0;
        weights[k].connect(fg.gain);
        o.connect(fg).connect(g);
        pitched.push(o);
      });
    }
  }

  /** Voix d'un son créé dans l'éditeur de sons */
  private custom(ctx: BaseAudioContext, midi: number, v: number, now: number, P: Patch): Voice {
    const f = mtof(midi);
    // sortie : propre ou « puce », chorus en parallèle, écho et réverbération en envoi
    const dest = P.bits < 16 ? this.crusher(ctx, Math.max(2, Math.round(P.bits))) : this.master!;
    const out = ctx.createGain();
    const dry = ctx.createGain();
    dry.gain.value = 1 - P.chorus * 0.5;
    out.connect(dry).connect(dest);
    if (P.chorus > 0) {
      const wet = ctx.createGain();
      wet.gain.value = P.chorus;
      out.connect(wet).connect(this.chorus(ctx));
    }
    if (P.reverb > 0) out.connect(this.sendBus(ctx, Math.min(2, P.reverb)));
    if (P.echo > 0 && this.echoSend) {
      const e = ctx.createGain();
      e.gain.value = P.echo;
      out.connect(e).connect(this.echoSend);
    }
    // filtre, avec ouverture à l'attaque
    const filter = ctx.createBiquadFilter();
    filter.type = P.filter;
    filter.Q.value = P.reso;
    const cut = 80 * Math.pow(200, Math.max(0, Math.min(1, P.cutoff)));
    if (P.fenv > 0) {
      const peak = Math.min(18000, cut * (1 + P.fenv * 15));
      filter.frequency.setValueAtTime(peak, now);
      filter.frequency.setTargetAtTime(cut, now, Math.max(0.005, P.fdecay / 3));
    } else filter.frequency.value = cut;
    filter.connect(out);
    // mélange des sources, ramené à un niveau constant
    const useWt = P.wt !== 'none' && P.wtLevel > 0;
    const total = P.level1 + (P.wave2 !== 'none' ? P.mix2 : 0) + P.sub + P.noise + (useWt ? P.wtLevel : 0);
    const mix = ctx.createGain();
    mix.gain.value = 1 / Math.max(1, total);
    mix.connect(filter);
    const nodes: AudioScheduledSourceNode[] = [];
    const pitched: OscillatorNode[] = [];
    // onde 1, éventuellement en plusieurs voix légèrement désaccordées
    const n = this.light ? Math.min(3, P.unison) : Math.max(1, Math.round(P.unison));
    const g1 = ctx.createGain();
    g1.gain.value = P.level1 / Math.sqrt(n);
    g1.connect(mix);
    for (let k = 0; k < n; k++) {
      const o = this.patchOsc(ctx, P.wave1, f * 2 ** P.oct1);
      o.detune.value = n > 1 ? P.spread * ((2 * k) / (n - 1) - 1) : 0;
      o.connect(g1);
      pitched.push(o);
    }
    if (P.wave2 !== 'none' && P.mix2 > 0) {
      const o = this.patchOsc(ctx, P.wave2, f * 2 ** P.oct2);
      o.detune.value = P.detune2;
      const g2 = ctx.createGain();
      g2.gain.value = P.mix2;
      o.connect(g2).connect(mix);
      pitched.push(o);
    }
    if (useWt) this.wavetable(ctx, P, f, now, mix, pitched, nodes);
    if (P.sub > 0) {
      const o = this.patchOsc(ctx, 'sine', f / 2);
      const gs = ctx.createGain();
      gs.gain.value = P.sub;
      o.connect(gs).connect(mix);
      pitched.push(o);
    }
    if (P.noise > 0) {
      if (!this.loopNoise) {
        const len = ctx.sampleRate;
        this.loopNoise = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = this.loopNoise.getChannelData(0);
        let seed = 12345;
        for (let i = 0; i < len; i++) {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          d[i] = seed / 2147483648 - 1;
        }
      }
      const src = ctx.createBufferSource();
      src.buffer = this.loopNoise;
      src.loop = true;
      const gn = ctx.createGain();
      // le bruit filtré (passe-bande) perd beaucoup d'énergie : on le pousse plus fort
      gn.gain.value = P.noise * (P.filter === 'bandpass' ? 2.5 : 1.2);
      src.connect(gn).connect(mix);
      src.start(now, Math.random());
      nodes.push(src);
    }
    // glissement de hauteur à l'attaque (laser, percussion)
    if (P.drop) {
      for (const o of pitched) {
        const fr = o.frequency.value;
        o.frequency.setValueAtTime(Math.min(20000, fr * 2 ** (P.drop / 12)), now);
        o.frequency.exponentialRampToValueAtTime(fr, now + Math.max(0.005, P.dropTime));
      }
    }
    // FM : un modulateur fait vibrer la fréquence de toutes les ondes (son métallique)
    if (P.fm > 0) {
      const mod = ctx.createOscillator();
      mod.frequency.value = f * P.fmRatio;
      const mg = ctx.createGain();
      mg.gain.setValueAtTime(f * P.fmRatio * P.fm, now);
      mg.gain.setTargetAtTime(f * P.fmRatio * P.fm * 0.3, now + 0.005, Math.max(0.02, P.decay / 2));
      mod.connect(mg);
      for (const o of pitched) mg.connect(o.frequency);
      mod.start(now);
      nodes.push(mod);
    }
    // vibrato, après un délai
    if (P.vibDepth > 0 && !this.light) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = P.vibRate;
      const lg = ctx.createGain();
      lg.gain.setValueAtTime(0, now);
      lg.gain.linearRampToValueAtTime(f * (2 ** (P.vibDepth / 12) - 1), now + P.vibDelay + 0.05);
      lfo.connect(lg);
      for (const o of pitched) lg.connect(o.frequency);
      lfo.start(now);
      nodes.push(lfo);
    }
    for (const o of pitched) o.start(now);
    nodes.push(...pitched);
    // enveloppe : attaque, déclin vers le maintien
    const amp = P.volume * (0.08 + v * 0.12);
    out.gain.setValueAtTime(0, now);
    out.gain.linearRampToValueAtTime(amp, now + Math.max(0.001, P.attack));
    out.gain.setTargetAtTime(amp * P.sustain, now + Math.max(0.001, P.attack), Math.max(0.005, P.decay / 3));
    if (P.sustain < 0.001) this.stopAll(nodes, now + P.attack + P.decay * 3 + 0.2);
    return { release: (t, fast) => this.releaseEnv(out, nodes, now, t, fast ? 0.015 : Math.max(0.005, P.release / 3)) };
  }

  private releaseEnv(g: GainNode, nodes: AudioScheduledSourceNode[], start: number, t: number, tau: number) {
    const at = Math.max(start + 0.01, t);
    holdAt(g.gain, at, this.ctx);
    g.gain.setTargetAtTime(0, at, tau);
    this.stopAll(nodes, at + tau * 8);
  }
}

/**
 * Arrête l'enveloppe à l'instant `at` en gardant le volume atteint. Une note plus courte que son
 * attaque (nappe à montée lente) est relâchée pendant la montée : annuler simplement la suite
 * (cancelScheduledValues) supprimerait la montée entière et la note resterait muette.
 */
function holdAt(p: AudioParam, at: number, ctx: BaseAudioContext | null) {
  if (typeof p.cancelAndHoldAtTime === 'function') {
    p.cancelAndHoldAtTime(at);
    return;
  }
  // navigateurs sans cancelAndHoldAtTime (Firefox) : on repart du volume actuel
  p.cancelScheduledValues(at);
  p.setValueAtTime(p.value, Math.max(at, ctx?.currentTime ?? 0));
}

/** Début réel du son dans l'échantillon (les MP3 commencent par un court silence). */
function findOnset(buf: AudioBuffer): number {
  const d = buf.getChannelData(0);
  const lim = Math.min(d.length, Math.floor(buf.sampleRate * 0.2));
  for (let i = 0; i < lim; i++) {
    if (Math.abs(d[i]) > 0.01) return Math.max(0, i / buf.sampleRate - 0.002);
  }
  return 0;
}

/** Réponse impulsionnelle synthétique : bruit qui décroît (réverbération de salle). */
function makeImpulse(ctx: BaseAudioContext, seconds: number, decay: number): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  let seed = 12345;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = rnd() * Math.pow(1 - i / len, decay);
  }
  return buf;
}

/**
 * Imite la compression des consoles 16 bits (BRR) : le son est découpé en blocs de 16 échantillons.
 * Chaque échantillon est prédit à partir du précédent (filtre 15/16) et seule la différence est
 * stockée sur 4 bits, avec une échelle par bloc (puissance de 2). Cela donne le léger grain et le
 * côté un peu étouffé des pianos de jeux de cette époque, sans devenir aussi grossier qu'un son 8 bits.
 */
function brrCrush(d: Float32Array) {
  const LEVELS = 8; // 4 bits signés : de -8 à +7
  const K = 15 / 16;
  let prev = 0; // dernier échantillon reconstruit
  for (let i = 0; i < d.length; i += 16) {
    const end = Math.min(d.length, i + 16);
    // échelle du bloc d'après les différences à coder
    let peak = 0;
    let p = prev;
    for (let k = i; k < end; k++) {
      peak = Math.max(peak, Math.abs(d[k] - K * p));
      p = d[k];
    }
    const scale = peak < 1e-6 ? 1e-6 : Math.pow(2, Math.ceil(Math.log2(peak / (LEVELS - 1))));
    for (let k = i; k < end; k++) {
      const q = Math.max(-LEVELS, Math.min(LEVELS - 1, Math.round((d[k] - K * prev) / scale)));
      prev = Math.max(-1, Math.min(1, K * prev + q * scale));
      d[k] = prev;
    }
  }
}
