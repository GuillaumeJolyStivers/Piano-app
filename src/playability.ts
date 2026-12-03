/**
 * Mesures de jouabilité d'un arrangement, pour une débutante : combien de fois la main doit
 * changer de position, rythmes difficiles, densité, accords. Servent au banc d'essai (vérifier
 * qu'un réglage aide vraiment) et à vérifier que les niveaux facile < moyen < complet sont ordonnés.
 */
import type { Hand, Note } from './types';

/** Écart couvert par une main posée (5 doigts sur les touches blanches : Do–Sol = 7 demi-tons) */
export const POSITION_SPAN = 7;

export interface HandStats {
  notes: number;
  /** attaques par seconde (accords comptés une fois) */
  nps: number;
  /** changements de position de main par minute (position = 5 touches blanches voisines) */
  shiftsPerMin: number;
  /** sauts de plus d'une quinte entre deux attaques successives, par minute */
  leapsPerMin: number;
  /** étendue totale (demi-tons) */
  range: number;
  /** notes simultanées maximum */
  maxChord: number;
  /** part des attaques hors des croches (doubles croches, triolets…) */
  offEighth: number;
  /** part des attaques syncopées : sur le « et » d'un temps, sans attaque sur le temps suivant */
  syncopated: number;
  /** part des notes sur une touche noire */
  black: number;
}

const BLACK = new Set([1, 3, 6, 8, 10]);

/** Attaques regroupées (accords) dans l'ordre du temps */
function onsets(notes: Note[]): Note[][] {
  const out: Note[][] = [];
  for (const n of [...notes].sort((a, b) => a.time - b.time || a.midi - b.midi)) {
    const g = out[out.length - 1];
    if (g && Math.abs(g[0].time - n.time) < 0.03) g.push(n);
    else out.push([n]);
  }
  return out;
}

/**
 * Nombre minimal de changements de position pour jouer ces attaques dans l'ordre, la main couvrant
 * POSITION_SPAN demi-tons (calcul glouton : on garde la position tant que toutes les notes y tiennent,
 * ce qui est optimal pour un intervalle de largeur fixe).
 */
export function positionShifts(groups: Note[][], span = POSITION_SPAN): number {
  let lo = Infinity;
  let hi = -Infinity;
  let shifts = 0;
  for (const g of groups) {
    const gl = Math.min(...g.map((n) => n.midi));
    const gh = Math.max(...g.map((n) => n.midi));
    const nl = Math.min(lo, gl);
    const nh = Math.max(hi, gh);
    if (nh - nl <= span || lo === Infinity) {
      lo = nl;
      hi = nh;
    } else {
      shifts++;
      lo = gl;
      hi = gh;
    }
  }
  return shifts;
}

export function handStats(notes: Note[], hand: Hand, bpm: number, offset: number): HandStats {
  const h = notes.filter((n) => n.hand === hand);
  const g = onsets(h);
  const empty: HandStats = { notes: 0, nps: 0, shiftsPerMin: 0, leapsPerMin: 0, range: 0, maxChord: 0, offEighth: 0, syncopated: 0, black: 0 };
  if (!g.length) return empty;
  const t0 = g[0][0].time;
  const t1 = Math.max(...h.map((n) => n.time + n.dur));
  const minutes = Math.max(1 / 60, (t1 - t0) / 60);
  const beat = 60 / bpm;
  const pos = (t: number) => (t - offset) / beat; // en temps
  const near = (x: number, step: number) => Math.abs(x / step - Math.round(x / step)) * step < 0.08;
  let off = 0;
  let sync = 0;
  const onsetBeats = new Set(g.map((x) => Math.round(pos(x[0].time) * 2))); // en croches
  let leaps = 0;
  const top = (x: Note[]) => (hand === 'R' ? Math.max(...x.map((n) => n.midi)) : Math.min(...x.map((n) => n.midi)));
  for (let i = 0; i < g.length; i++) {
    const p = pos(g[i][0].time);
    if (!near(p, 0.5)) off++;
    else if (!near(p, 1)) {
      // sur le « et » : syncope si rien n'est attaqué sur le temps suivant (la note est tenue par-dessus)
      const e = Math.round(p * 2);
      if (!onsetBeats.has(e + 1)) sync++;
    }
    if (i && Math.abs(top(g[i]) - top(g[i - 1])) > 7) leaps++;
  }
  const midis = h.map((n) => n.midi);
  return {
    notes: h.length,
    nps: g.length / (t1 - t0 || 1),
    shiftsPerMin: positionShifts(g) / minutes,
    leapsPerMin: leaps / minutes,
    range: Math.max(...midis) - Math.min(...midis),
    maxChord: Math.max(...g.map((x) => x.length)),
    offEighth: off / g.length,
    syncopated: sync / g.length,
    black: h.filter((n) => BLACK.has(n.midi % 12)).length / h.length,
  };
}

/** Résumé lisible des deux mains */
export function playabilityText(notes: Note[], bpm: number, offset: number): string {
  const f = (s: HandStats) =>
    s.notes
      ? `${s.nps.toFixed(1)} att/s, ${s.shiftsPerMin.toFixed(1)} dépl/min, ${s.leapsPerMin.toFixed(1)} sauts/min, étendue ${s.range}, acc ${s.maxChord}, hors croches ${Math.round(s.offEighth * 100)} %, synco ${Math.round(s.syncopated * 100)} %, touches noires ${Math.round(s.black * 100)} %`
      : '—';
  return `MD ${f(handStats(notes, 'R', bpm, offset))} | MG ${f(handStats(notes, 'L', bpm, offset))}`;
}
