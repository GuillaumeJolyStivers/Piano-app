/**
 * Accompagnement au piano : à partir des accords détectés, écrit une partie de piano pour
 * accompagner quelqu'un qui chante (la mélodie n'est pas jouée au clavier).
 *
 * Principes d'arrangeur appliqués :
 * - main gauche : la basse (fondamentale de l'accord), dans un registre grave confortable ;
 * - main droite : l'accord, dans le registre médium, en choisissant à chaque changement le
 *   renversement le plus proche du précédent (la main bouge le moins possible) ;
 * - un motif rythmique par style, répété à chaque mesure, qui suit les changements d'accords.
 */
import { arrangeSong, chordName, easyShift, type Analysis, type Chord } from './analysis';
import type { BackingNote, Hand, Note } from './types';

export type AccompStyle =
  | 'block' | 'halves' | 'ballad' | 'arpRH' | 'arpLH' | 'pop' | 'drive' | 'triplets'
  | 'alberti' | 'waltz' | 'stride' | 'bossa' | 'reggae';

export const ACCOMP_STYLES: { id: AccompStyle; label: string; level: string; desc: string }[] = [
  { id: 'block', label: 'Accords tenus', level: 'Débutant', desc: 'Un accord tenu par mesure, la basse à gauche. Idéal pour apprendre les accords.' },
  { id: 'halves', label: 'Accords en blanches', level: 'Débutant', desc: "L'accord et la basse rejoués deux fois par mesure." },
  { id: 'ballad', label: 'Ballade (façon Skyfall)', level: 'Élémentaire', desc: "Accords réguliers sur chaque temps, basse « longue-courte » comme dans les ballades pop." },
  { id: 'arpLH', label: 'Arpège main gauche (fondamentale-quinte-octave)', level: 'Élémentaire', desc: 'La main gauche égrène l\'accord, la main droite tient l\'accord. Doux et fluide.' },
  { id: 'arpRH', label: 'Arpèges main droite', level: 'Intermédiaire', desc: "La main droite égrène les notes de l'accord en croches, la gauche tient la basse." },
  { id: 'pop', label: 'Pop syncopée (3-3-2)', level: 'Intermédiaire', desc: 'Le rythme des chansons pop actuelles : accords en « 3-3-2 », basse en octaves.' },
  { id: 'drive', label: 'Croches rock/pop', level: 'Intermédiaire', desc: "Accords répétés en croches, basse sur chaque temps : énergique." },
  { id: 'triplets', label: 'Ballade soul en triolets', level: 'Intermédiaire', desc: 'Arpèges en triolets (balancement 12/8) sur une basse en octaves, façon soul et gospel.' },
  { id: 'alberti', label: "Basse d'Alberti (classique)", level: 'Intermédiaire', desc: 'Le motif bas-haut-milieu-haut des sonates de Mozart, à la main gauche.' },
  { id: 'waltz', label: 'Valse (boum-tchac-tchac)', level: 'Élémentaire', desc: 'Basse sur le 1er temps, accord sur les 2e et 3e. Pour les morceaux à trois temps.' },
  { id: 'stride', label: 'Boum-tchac (stride, country)', level: 'Intermédiaire', desc: 'Basse alternée fondamentale/quinte sur 1 et 3, accords secs sur 2 et 4.' },
  { id: 'bossa', label: 'Bossa nova', level: 'Avancé', desc: 'Basse fondamentale-quinte et accords syncopés, à la brésilienne.' },
  { id: 'reggae', label: 'Reggae', level: 'Avancé', desc: 'Accords courts à contretemps (sur 2 et 4), basse posée.' },
];

/** Intervalles de l'accord (sans la fondamentale, jouée à la basse) pour la main droite */
function rhTones(c: Chord): number[] {
  const third = c.minor ? 3 : 4;
  switch (c.quality) {
    case '7': return [4, 7, 10];
    case 'm7': return [3, 7, 10];
    case 'maj7': return [4, 7, 11];
    case '5': return [0, 7, 12];
    default: return [0, third, 7];
  }
}

/** Renversement le plus proche de l'accord précédent, dans le registre médium (Mi3–Mi4 pour la note du bas). */
function voice(c: Chord, shift: number, prev: number[] | null): number[] {
  const pcs = rhTones(c).map((i) => (c.root + shift + i + 120) % 12);
  const cands: number[][] = [];
  for (let rot = 0; rot < 3; rot++) {
    const order = [pcs[rot % 3], pcs[(rot + 1) % 3], pcs[(rot + 2) % 3]];
    for (let base = 52; base <= 64; base++) {
      if (base % 12 !== order[0]) continue;
      const v = [base];
      for (const pc of order.slice(1)) {
        let n = v[v.length - 1] + 1;
        while (n % 12 !== pc) n++;
        v.push(n);
      }
      if (v[2] - v[0] <= 12) cands.push(v);
    }
  }
  const cost = (v: number[]) =>
    (prev ? v.reduce((s, n, i) => s + Math.abs(n - prev[i]), 0) : 0) + Math.abs((v[0] + v[2]) / 2 - 64) * 0.3;
  return cands.sort((a, b) => cost(a) - cost(b))[0] ?? [60, 64, 67];
}

/** Basse : la fondamentale dans le registre Ré2–Do#3 */
function bassNote(c: Chord, shift: number): number {
  let m = c.root + shift + 36;
  while (m < 38) m += 12;
  while (m > 49) m -= 12;
  return m;
}

interface Ev {
  at: number; // en temps, depuis le début de la mesure
  len: number;
  hand: Hand;
  /** quelles notes : 'chord' (accord MD), 'root', 'fifth', 'octave', 'rootOct' (fondamentale + octave), 'arp:i' (i-ème note de l'arpège) */
  what: string;
}

function pattern(style: AccompStyle, beatsPerBar: number): Ev[] {
  const B = beatsPerBar;
  const ev: Ev[] = [];
  const add = (at: number, len: number, hand: Hand, what: string) => { if (at < B - 1e-6) ev.push({ at, len: Math.min(len, B - at), hand, what }); };
  switch (style) {
    case 'block':
      add(0, B, 'R', 'chord'); add(0, B, 'L', 'root'); break;
    case 'halves':
      for (let b = 0; b < B; b += 2) { add(b, 2, 'R', 'chord'); add(b, 2, 'L', 'root'); }
      break;
    case 'ballad':
      for (let b = 0; b < B; b++) add(b, 1, 'R', 'chord');
      for (let b = 0; b < B; b += 2) { add(b, 1.5, 'L', 'root'); add(b + 1.5, 0.5, 'L', 'root'); }
      break;
    case 'arpLH':
      add(0, B, 'R', 'chord');
      for (let b = 0; b < B; b += 2) { add(b, 0.5, 'L', 'root'); add(b + 0.5, 0.5, 'L', 'fifth'); add(b + 1, 0.5, 'L', 'octave'); add(b + 1.5, 0.5, 'L', 'fifth'); }
      break;
    case 'arpRH': {
      add(0, B, 'L', 'root');
      const seq = [0, 1, 2, 3, 2, 1, 2, 1];
      for (let k = 0; k < B * 2; k++) add(k * 0.5, 0.5, 'R', `arp:${seq[k % seq.length]}`);
      break;
    }
    case 'pop':
      add(0, 1.5, 'R', 'chord'); add(1.5, 1.5, 'R', 'chord'); add(3, 1, 'R', 'chord');
      add(0, 2, 'L', 'rootOct'); add(2, 2, 'L', 'rootOct');
      break;
    case 'drive':
      for (let k = 0; k < B * 2; k++) add(k * 0.5, 0.45, 'R', 'chord');
      for (let b = 0; b < B; b++) add(b, 1, 'L', 'root');
      break;
    case 'triplets':
      for (let b = 0; b < B; b++) for (let k = 0; k < 3; k++) add(b + k / 3, 1 / 3, 'R', `arp:${k}`);
      add(0, B, 'L', 'rootOct');
      break;
    case 'alberti':
      for (let b = 0; b < B; b += 2) add(b, 2, 'R', 'chord');
      for (let k = 0; k < B * 2; k++) add(k * 0.5, 0.5, 'L', ['lbass', 'lhigh', 'lmid', 'lhigh'][k % 4]);
      break;
    case 'waltz':
      add(0, 1, 'L', 'root');
      for (let b = 1; b < B; b++) add(b, 0.9, 'R', 'chord');
      break;
    case 'stride':
      for (let b = 0; b < B; b += 2) { add(b, 1, 'L', b % 4 === 0 ? 'root' : 'fifthLow'); add(b + 1, 0.6, 'R', 'chord'); }
      break;
    case 'bossa':
      add(0, 1.5, 'L', 'root'); add(1.5, 0.5, 'L', 'fifthLow'); add(2, 1.5, 'L', 'root'); add(3.5, 0.5, 'L', 'fifthLow');
      add(0, 0.75, 'R', 'chord'); add(1.5, 0.75, 'R', 'chord'); add(3, 0.5, 'R', 'chord');
      break;
    case 'reggae':
      add(0, 1.5, 'L', 'root'); add(2, 1.5, 'L', 'root');
      add(1, 0.35, 'R', 'chord'); add(3, 0.35, 'R', 'chord');
      break;
  }
  return ev;
}

export interface Accompaniment {
  notes: Note[];
  backing: BackingNote[];
  chords: { time: number; name: string }[];
  transpose: number;
}

/**
 * Écrit l'accompagnement.
 * `guide` : la mélodie détectée est jouée doucement par l'app, pour chanter dessus.
 */
export function accompany(a: Analysis, style: AccompStyle, easyKey: boolean, guide: boolean, beatsPerBar = 4): Accompaniment {
  const beat = 60 / a.bpm;
  const B = style === 'waltz' ? 3 : beatsPerBar;
  const bar = beat * B;
  const shift = easyKey ? easyShift(a.key) : 0;
  const chordAt = (t: number) => a.chords.find((c) => t >= c.start - 1e-3 && t < c.end - 1e-3);
  const hasSound = (t: number, len: number) => a.raw.some((n) => n.time < t + len && n.time + n.dur > t);
  const evs = pattern(style, B);
  const notes: Note[] = [];
  let prevVoicing: number[] | null = null;
  const voicings = new Map<Chord, number[]>();
  const voiced = (c: Chord) => {
    let v = voicings.get(c);
    if (!v) {
      v = voice(c, shift, prevVoicing);
      voicings.set(c, v);
    }
    prevVoicing = v;
    return v;
  };

  for (let t0 = a.downbeat; t0 < a.duration - 0.05; t0 += bar) {
    if (!hasSound(t0, bar)) continue;
    for (const e of evs) {
      let at = t0 + e.at * beat;
      const end = at + e.len * beat;
      // une note longue est rejouée si l'accord change pendant qu'elle sonne
      while (at < end - 1e-3) {
        const c = chordAt(at + 1e-3);
        const next = a.chords.find((x) => x.start > at + 1e-3 && x.start < end - 1e-3);
        const stop = next ? next.start : end;
        if (c) {
          const len = (stop - at) * 0.95;
          const push = (midi: number, hand: Hand) => notes.push({ midi, time: at, dur: len, hand });
          const root = bassNote(c, shift);
          const v = voiced(c);
          const arp = [...v, v[0] + 12];
          const lh = [root, root + (c.minor ? 3 : 4) + 12, root + 7];
          switch (e.what) {
            case 'chord': v.forEach((m) => push(m, 'R')); break;
            case 'root': push(root, 'L'); break;
            case 'rootOct': push(root, 'L'); push(root + 12, 'L'); break;
            case 'fifth': push(root + 7, 'L'); break;
            case 'fifthLow': push(root + 7 > 49 ? root - 5 : root + 7, 'L'); break;
            case 'octave': push(root + 12, 'L'); break;
            case 'lbass': push(lh[0], 'L'); break;
            case 'lmid': push(lh[2], 'L'); break;
            case 'lhigh': push(lh[1], 'L'); break;
            default:
              if (e.what.startsWith('arp:')) push(arp[Number(e.what.slice(4))], 'R');
          }
        }
        at = stop;
      }
    }
  }
  notes.sort((x, y) => x.time - y.time || x.midi - y.midi);

  // mélodie guide (jouée par l'app, pas au clavier)
  const backing: BackingNote[] = [];
  if (guide) {
    const mel = arrangeSong(a, { difficulty: 'medium', easyKey }).notes.filter((n) => n.hand === 'R');
    for (const n of mel) backing.push({ midi: n.midi, time: n.time, dur: n.dur, vel: 75 });
  }
  const chords = a.chords.map((c) => ({ time: c.start, name: chordName({ ...c, root: c.root + shift }) }));
  return { notes, backing, chords, transpose: shift };
}
