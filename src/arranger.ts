/**
 * Arrangeur débutant : rend la mélodie jouable sans la rendre méconnaissable.
 *
 * - Rythme : les anticipations (note attaquée sur le « et » juste avant un temps et tenue par-dessus,
 *   très fréquentes en pop) sont ramenées sur le temps ; en facile, une seule note par temps.
 * - Octaves : quand la mélodie saute de plus d'une quinte, la note peut passer à l'autre octave pour
 *   que la main reste en place (choix global par programmation dynamique : on change d'octave le
 *   moins souvent possible, de préférence là où la main a le temps de bouger).
 * - Main gauche : chaque note de basse est prise dans l'octave la plus proche de la précédente.
 */
import type { Note } from './types';

export type Level = 'easy' | 'medium' | 'full';

/** Réglages (ajustés sur le banc d'essai) */
export const ARR = {
  /** au-delà de cet intervalle (demi-tons), un saut coûte */
  leap: 7,
  /** coût d'un demi-ton de saut au-delà de ARR.leap */
  leapW: 1,
  /** le saut coûte moins si la main a le temps de bouger (silence ou note longue avant) */
  restLeapW: 0.25,
  /** coût d'un changement d'octave par rapport à la mélodie (déforme la ligne) */
  changeW: { easy: 1.5, medium: 3, full: 6 } as Record<Level, number>,
  /** coût d'une octave d'écart avec le registre choisi pour le morceau */
  offW: 0.5,
  /** zone de la main droite */
  rhRange: { easy: [57, 81], medium: [55, 86], full: [53, 88] } as Record<Level, [number, number]>,
  /** ramener les anticipations sur le temps */
  anticip: { easy: true, medium: false, full: false } as Record<Level, boolean>,
  /** une seule note par temps (par croche si le tempo est lent) */
  onePerBeat: { easy: true, medium: false, full: false } as Record<Level, boolean>,
  /** écart minimal (s) entre deux attaques en facile : dans un morceau lent, on garde les croches */
  minGap: 0.36,
  /** zone de la main gauche (basse) */
  lhRange: [36, 57] as [number, number],
  /** centre préféré de la main gauche, et force qui l'y ramène (évite qu'elle dérive vers un bord) */
  lhCenter: 47,
  lhCenterW: 0.5,
};

const EPS = 1e-3;

/**
 * Rythme simplifié de la main droite (notes triées, temps en secondes musicales régulières).
 * beat : durée d'un temps ; offset : instant d'un temps.
 */
export function simplifyRhythm(notes: Note[], beat: number, offset: number, level: Level): Note[] {
  const pos = (t: number) => (t - offset) / beat;
  const at = (p: number) => offset + p * beat;
  let out = notes.map((n) => ({ ...n }));
  if (ARR.anticip[level]) {
    const starts = new Set(out.map((n) => Math.round(pos(n.time) * 2)));
    for (const n of out) {
      const p = pos(n.time);
      const e = Math.round(p * 2); // en croches
      if (Math.abs(p * 2 - e) > 0.1 || e % 2 === 0) continue; // pas sur un « et »
      // rien d'attaqué sur le temps suivant, et la note dure jusque-là : c'est une anticipation
      if (starts.has(e + 1)) continue;
      if (n.dur < beat * 0.45) continue;
      starts.delete(e);
      starts.add(e + 1);
      n.time = at((e + 1) / 2);
      n.dur = Math.max(beat * 0.5, n.dur - beat / 2);
    }
    out.sort((a, b) => a.time - b.time || b.midi - a.midi);
  }
  if (ARR.onePerBeat[level]) {
    // unité : le temps, ou la croche si elle dure assez longtemps (morceau lent)
    const unit = beat / 2 >= ARR.minGap ? 0.5 : 1;
    // par unité, la note la plus importante : sur l'unité, longue ; elle est posée au début de l'unité
    const byBeat = new Map<number, Note[]>();
    for (const n of out) {
      const k = Math.floor(pos(n.time) / unit + EPS);
      byBeat.set(k, [...(byBeat.get(k) ?? []), n]);
    }
    const kept: Note[] = [];
    for (const [k, g] of [...byBeat.entries()].sort((a, b) => a[0] - b[0])) {
      const score = (n: Note) => n.dur / beat + (Math.abs(pos(n.time) - k * unit) < 0.1 ? 1 : 0);
      const best = g.reduce((a, b) => (score(b) > score(a) ? b : a));
      const end = best.time + best.dur;
      kept.push({ ...best, time: at(k * unit), dur: Math.max(beat * unit * 0.9, end - at(k * unit)) });
    }
    out = kept;
  }
  return out;
}

/**
 * Octave de chaque note de la main droite (mélodie à une note par instant, déjà dans le bon
 * registre en moyenne) : programmation dynamique sur un décalage de -2 à +2 octaves par note.
 */
export function placeOctaves(notes: Note[], beat: number, level: Level): void {
  if (notes.length < 2) {
    for (const n of notes) n.midi = clampOct(n.midi, ARR.rhRange[level]);
    return;
  }
  const [lo, hi] = ARR.rhRange[level];
  const offs = [-24, -12, 0, 12, 24];
  const N = notes.length;
  const K = offs.length;
  const cost = new Float64Array(N * K).fill(Infinity);
  const back = new Int32Array(N * K);
  const own = (i: number, k: number) => {
    const m = notes[i].midi + offs[k];
    if (m < lo || m > hi) return Infinity;
    return (ARR.offW * Math.abs(offs[k])) / 12;
  };
  for (let k = 0; k < K; k++) cost[k] = own(0, k);
  for (let i = 1; i < N; i++) {
    const prev = notes[i - 1];
    const gap = notes[i].time - (prev.time + prev.dur);
    // la main a le temps de bouger : silence d'au moins un demi-temps, ou note longue (≥ 2 temps)
    const free = gap >= beat * 0.45 || prev.dur >= beat * 1.9;
    const lw = free ? ARR.restLeapW : ARR.leapW;
    for (let k = 0; k < K; k++) {
      const c0 = own(i, k);
      if (c0 === Infinity) continue;
      let best = Infinity;
      let bj = 0;
      for (let j = 0; j < K; j++) {
        const cp = cost[(i - 1) * K + j];
        if (cp === Infinity) continue;
        const jump = Math.abs(notes[i].midi + offs[k] - (prev.midi + offs[j]));
        const c = cp + lw * Math.max(0, jump - ARR.leap) + (j !== k ? ARR.changeW[level] : 0);
        if (c < best) {
          best = c;
          bj = j;
        }
      }
      cost[i * K + k] = best + c0;
      back[i * K + k] = bj;
    }
  }
  let k = 0;
  for (let j = 1; j < K; j++) if (cost[(N - 1) * K + j] < cost[(N - 1) * K + k]) k = j;
  if (cost[(N - 1) * K + k] === Infinity) {
    // étendue impossible à respecter (ne devrait pas arriver avec ±2 octaves) : simple repli
    for (const n of notes) n.midi = clampOct(n.midi, [lo, hi]);
    return;
  }
  for (let i = N - 1; i >= 0; i--) {
    const kk = k;
    k = back[i * K + kk];
    notes[i].midi += offs[kk];
  }
}

function clampOct(m: number, [lo, hi]: [number, number]): number {
  while (m < lo) m += 12;
  while (m > hi) m -= 12;
  return m;
}

/** Octave de la note de basse la plus proche de la précédente (main gauche qui bouge peu). */
export function nearestBass(pc: number, prev: number | null): number {
  const [lo, hi] = ARR.lhRange;
  const ref = prev ?? ARR.lhCenter;
  let best = -1;
  for (let m = lo; m <= hi; m++) {
    if ((m - pc + 120) % 12 !== 0) continue;
    const d = Math.abs(m - ref) + ARR.lhCenterW * Math.abs(m - ARR.lhCenter);
    if (best < 0 || d < Math.abs(best - ref) + ARR.lhCenterW * Math.abs(best - ARR.lhCenter)) best = m;
  }
  return best;
}

// ---------------------------------------------------------------------------
// Passages répétés (refrains…) : joués pareil à chaque fois
// ---------------------------------------------------------------------------

/** Réglages du repérage des répétitions */
export const REP = {
  /** désactivé : sur le banc d'essai (Tea, Skyfall, YMCA), le vote entre répétitions corrige moins
   * d'erreurs qu'il n'en crée ; à réessayer avec plus de chansons entières */
  use: false,
  /** ressemblance minimale de deux mesures (accords + mélodie, 0..1) */
  sim: 0.6,
  /** longueur minimale d'un passage répété (mesures) */
  minBars: 4,
  /** poids des accords dans la ressemblance (le reste : la mélodie) */
  chordW: 0.4,
  /** une mesure du bloc peut ressembler moins (erreur de transcription), jusqu'à ce plancher */
  floor: 0.35,
  /** part des répétitions qui doivent jouer une note pour qu'elle soit gardée */
  vote: 0.5,
  /** dernier repérage (pour le banc d'essai) : nombre de mesures, ressemblance max par décalage */
  last: null as null | { bars: number; classes: number[][]; bestByLag: [number, number][] },
};

interface ChordLike {
  root: number;
  minor: boolean;
  start: number;
  end: number;
}

/**
 * Repère les mesures qui se répètent (passages d'au moins REP.minBars mesures) et leur donne la même
 * mélodie : pour chaque position de la mesure, la note jouée dans la plupart des répétitions. Cela
 * corrige aussi les erreurs de transcription qui ne touchent qu'une des répétitions.
 * notes : main droite (une note par instant), calée sur la grille. Renvoie la nouvelle liste.
 */
export function unifyRepeats(
  notes: Note[],
  chords: ChordLike[],
  downbeat: number,
  beat: number,
  duration: number,
  perBeat: number,
  beatsPerBar = 4,
): { notes: Note[]; repeated: number } {
  const bar = beat * beatsPerBar;
  const S = beatsPerBar * perBeat; // cases par mesure
  const nBars = Math.floor((duration - downbeat) / bar);
  if (!REP.use || nBars < REP.minBars * 2) return { notes, repeated: 0 };
  const step = beat / perBeat;
  // mélodie par mesure : note attaquée dans chaque case
  const mel: (Note | null)[][] = Array.from({ length: nBars }, () => new Array(S).fill(null));
  for (const n of notes) {
    const x = (n.time - downbeat) / step;
    const s = Math.round(x);
    if (Math.abs(x - s) > 0.2 || s < 0) continue;
    const b = Math.floor(s / S);
    if (b < nBars) mel[b][s % S] = n;
  }
  // accord de chaque temps
  const chordAt = (t: number) => {
    const c = chords.find((x) => t >= x.start - 1e-3 && t < x.end - 1e-3);
    return c ? c.root * 2 + (c.minor ? 1 : 0) : -1;
  };
  const ch = Array.from({ length: nBars }, (_, b) => Array.from({ length: beatsPerBar }, (_, k) => chordAt(downbeat + b * bar + k * beat + 0.02)));
  const onsetCount = mel.map((m) => m.filter(Boolean).length);
  const sim = (i: number, j: number) => {
    if (onsetCount[i] + onsetCount[j] < 2) return 0; // mesures muettes : rien à comparer
    let cm = 0;
    let ct = 0;
    for (let k = 0; k < beatsPerBar; k++) {
      if (ch[i][k] < 0 && ch[j][k] < 0) continue;
      ct++;
      if (ch[i][k] === ch[j][k]) cm++;
    }
    let mm = 0;
    let mt = 0;
    for (let s = 0; s < S; s++) {
      const a = mel[i][s];
      const b2 = mel[j][s];
      if (!a && !b2) continue;
      mt++;
      if (a && b2 && a.midi % 12 === b2.midi % 12) mm++;
    }
    return REP.chordW * (ct ? cm / ct : 1) + (1 - REP.chordW) * (mt ? mm / mt : 1);
  };
  // passages répétés : diagonales de la matrice de ressemblance
  const parent = Array.from({ length: nBars }, (_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  let repeated = 0;
  for (let lag = REP.minBars; lag < nBars; lag++) {
    // blocs de REP.minBars mesures qui se ressemblent en moyenne (une mesure peut être mal transcrite)
    const sims = Array.from({ length: nBars - lag }, (_, i) => sim(i, i + lag));
    const linked = new Array(nBars - lag).fill(false);
    for (let i = 0; i + REP.minBars <= sims.length; i++) {
      const w = sims.slice(i, i + REP.minBars);
      if (w.reduce((x, y) => x + y, 0) / REP.minBars >= REP.sim) for (let k = 0; k < REP.minBars; k++) if (w[k] >= REP.floor) linked[i + k] = true;
    }
    linked.forEach((ok, i) => {
      if (!ok) return;
      parent[find(i + lag)] = find(i);
      repeated++;
    });
  }
  // pour le banc d'essai : meilleure ressemblance moyenne sur REP.minBars mesures, par décalage
  const bestByLag: [number, number][] = [];
  for (let lag = REP.minBars; lag < nBars; lag++) {
    let best = 0;
    for (let i = 0; i + lag + REP.minBars <= nBars; i++) {
      let m = 0;
      for (let k = 0; k < REP.minBars; k++) m += sim(i + k, i + lag + k);
      best = Math.max(best, m / REP.minBars);
    }
    bestByLag.push([lag, +best.toFixed(2)]);
  }
  const classes = new Map<number, number[]>();
  for (let b = 0; b < nBars; b++) classes.set(find(b), [...(classes.get(find(b)) ?? []), b]);
  const replaced = new Set<number>();
  const added: Note[] = [];
  for (const members of classes.values()) {
    if (members.length < 2) continue;
    const consensus: (Note | null)[] = [];
    for (let s = 0; s < S; s++) {
      const here = members.map((b) => mel[b][s]).filter((n): n is Note => !!n);
      // au moins la moitié des répétitions jouent une note ici
      if (here.length < members.length * REP.vote - 1e-9) {
        consensus.push(null);
        continue;
      }
      const votes = new Map<number, Note[]>();
      for (const n of here) votes.set(n.midi % 12, [...(votes.get(n.midi % 12) ?? []), n]);
      const best = [...votes.values()].reduce((x, y) => (y.length > x.length || (y.length === x.length && sumDur(y) > sumDur(x)) ? y : x));
      const midis = best.map((n) => n.midi).sort((x, y) => x - y);
      const durs = best.map((n) => n.dur).sort((x, y) => x - y);
      consensus.push({ ...best[0], midi: midis[Math.floor(midis.length / 2)], dur: durs[Math.floor(durs.length / 2)] });
    }
    for (const b of members) {
      replaced.add(b);
      consensus.forEach((n, s) => {
        if (n) added.push({ ...n, time: downbeat + (b * S + s) * step });
      });
    }
  }
  REP.last = { bars: nBars, classes: [...classes.values()].filter((m) => m.length > 1), bestByLag };
  if (!replaced.size) return { notes, repeated: 0 };
  const kept = notes.filter((n) => {
    const b = Math.floor((n.time - downbeat + step * 0.2) / bar);
    return !(b >= 0 && b < nBars && replaced.has(b));
  });
  const out = [...kept, ...added].sort((x, y) => x.time - y.time || y.midi - x.midi);
  // une note par instant (au cas où une note gardée tombe sur une note ajoutée)
  const dedup: Note[] = [];
  for (const n of out) {
    const p = dedup[dedup.length - 1];
    if (p && Math.abs(p.time - n.time) < 1e-3) continue;
    dedup.push(n);
  }
  return { notes: dedup, repeated };
}

const sumDur = (ns: Note[]) => ns.reduce((a, n) => a + n.dur, 0);
