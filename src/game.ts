import { describe, frName, isBlack, octave } from './notes';
import type { Synth } from './synth';
import type { AppOutput } from './output';
import type { InputManager } from './input';
import type { BackingNote, Note, Settings, Song } from './types';

type NoteState = 'pending' | 'hit' | 'missed' | 'auto';

interface GNote extends Note {
  /** Note d'origine du morceau (midi peut être ramené dans les touches d'un petit clavier) */
  orig: number;
  state: NoteState;
  played: boolean; // pour l'accompagnement auto
  judge?: 'perfect' | 'good';
}

export interface GameResult {
  perfect: number;
  good: number;
  missed: number;
  wrong: number;
  total: number;
  score: number;
  maxCombo: number;
  accuracy: number; // 0..1
  stars: number; // 0..3
  demo: boolean; // fin d'une écoute (mode lecture automatique) : pas de score
}

export interface HudState {
  score: number;
  combo: number;
  progress: number;
  accuracy: number;
  waiting: boolean;
  started: boolean;
  paused: boolean;
  phase: Phase;
  locate?: LocateInfo;
}

export type Phase = 'locate' | 'ready' | 'playing';

export interface LocateInfo {
  step: number;
  total: number;
  /** calibrate : trouver la touche la plus à gauche du clavier MIDI */
  which: 'grave' | 'aiguë' | 'unique' | 'calibrate';
  name: string;
  where: string;
  hint?: string;
  hintKind?: 'ok' | 'bad';
}

const PERFECT = 0.1; // secondes réelles
const GOOD = 0.22;
const EARLY = 0.35;
const LEAD_IN = 3; // secondes avant la première note
const VISIBLE_SECONDS = 3.2;

const COLORS = {
  R: { main: '#4f9dff', light: '#9cc7ff', dark: '#2563c9' },
  L: { main: '#ff9f43', light: '#ffc98f', dark: '#c96d12' },
};

export class Game {
  private notes: GNote[];
  private t: number;
  private endT: number;
  private last = 0;
  private raf = 0;
  private started = false;
  private paused = false;
  private finished = false;
  private frozenAt: number | null = null; // performance.now() du gel en mode attente
  private autoPtr = 0;
  private backing: BackingNote[] = [];
  private backPtr = 0;
  private lastBacking = new Map<string, number>();
  /** Pistes d'accompagnement coupées (indices dans song.tracks) */
  mutedTracks = new Set<number>();
  /** Petit clavier : nombre de touches et note la plus grave (suit les boutons d'octave) */
  private kb: { keys: number; lo: number } | null = null;
  /** Attente de la touche la plus à gauche du clavier (calibrage) */
  private calibrating = false;
  /** Le clavier a été calibré ou a changé d'octave : note la plus grave */
  onKeyboardShift: (lo: number) => void = () => {};
  private wasWaiting = false;
  private lastHud = 0;
  private pressed = new Map<number, 'ok' | 'bad' | 'neutral'>();
  private flashes: { text: string; x: number; y: number; born: number; color: string }[] = [];
  private keyFlash = new Map<number, number>();
  private unsub: () => void;

  private score = 0;
  private combo = 0;
  private maxCombo = 0;
  private perfect = 0;
  private good = 0;
  private missed = 0;
  private wrong = 0;

  private phase: Phase = 'ready';
  private locateTargets: number[] = [];
  private locateStep = 0;
  private locateHint: { text: string; kind: 'ok' | 'bad' } | null = null;

  private lo = 48;
  private hi = 84;
  private whiteKeys: number[] = [];

  constructor(
    private canvas: HTMLCanvasElement,
    private song: Song,
    private settings: Settings,
    input: InputManager,
    private synth: Synth,
    /** Notes jouées par l'app (écoute, accompagnement) : synthé ou piano en MIDI */
    private out: AppOutput,
    private onHud: (h: HudState) => void,
    private onEnd: (r: GameResult) => void,
    /** Mode écoute : l'app joue tout le morceau elle-même, sans score */
    readonly demo = false,
  ) {
    this.notes = song.notes.map((n) => ({
      ...n,
      orig: n.midi,
      state: !demo && this.isMine(n) ? 'pending' : 'auto',
      played: false,
    }));
    // accompagnement d'un MIDI à plusieurs pistes : joué par l'app, jamais affiché
    this.backing = [...(song.backing ?? [])].sort((a, b) => a.time - b.time);
    const first = this.notes.length ? this.notes[0].time : 0;
    this.t = first - LEAD_IN;
    this.endT =
      Math.max(
        this.notes.reduce((m, n) => Math.max(m, n.time + n.dur), 0),
        this.backing.reduce((m, n) => Math.max(m, n.time + n.dur), 0),
      ) + 1;
    this.computeRange();
    if (!demo) this.setupLocate();
    this.unsub = input.onNote((m, on, v) => this.handleNote(m, on, v));
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
    this.emitHud();
  }

  private isMine(n: Note) {
    return this.settings.hands === 'both' || this.settings.hands === n.hand;
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.unsub();
    this.synth.allOff();
    this.out.allOff();
  }

  start() {
    if (this.started || this.phase === 'locate') return;
    this.phase = 'playing';
    this.synth.unlock();
    this.started = true;
    this.last = performance.now();
  }

  togglePause() {
    if (!this.started || this.finished) return;
    this.paused = !this.paused;
    if (this.paused) {
      this.synth.allOff();
      this.out.allOff();
    }
    this.last = performance.now();
    this.emitHud();
  }

  updateSettings(s: Settings) {
    const handsChanged = s.hands !== this.settings.hands;
    this.settings = s;
    if (handsChanged && !this.demo) {
      for (const n of this.notes) {
        if (n.state === 'pending' || n.state === 'auto') n.state = this.isMine(n) ? 'pending' : 'auto';
      }
    }
  }

  // ---------- Clavier affiché ----------

  /** Repérage : on fait trouver la note la plus grave puis la plus aiguë du morceau. */
  // ---------- Petit clavier MIDI ----------

  /** Clavier de moins de 88 touches : notes ramenées dans ses touches, et zone affichée = clavier */
  setKeyboard(kb: { keys: number; lo: number; calibrate: boolean } | null) {
    if (!kb || kb.keys >= 88) return;
    this.kb = { keys: kb.keys, lo: kb.lo };
    this.applyKeyboard();
    // deux notes devenues identiques (octaves repliées) : une seule à jouer
    const seen = new Set<string>();
    this.notes = this.notes.filter((n) => {
      const k = `${n.midi}:${n.hand}:${Math.round(n.time * 30)}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    if (kb.calibrate && !this.demo) {
      this.calibrating = true;
      this.phase = 'locate';
    } else if (!this.demo) this.setupLocate();
    this.emitHud();
  }

  /** Replie les notes dans les touches du clavier : même décalage d'octave pour tout le morceau
   * (celui qui garde le plus de notes telles quelles), puis les notes qui dépassent encore sont
   * ramenées d'une octave. */
  private applyKeyboard() {
    if (!this.kb) return;
    const lo = this.kb.lo;
    const hi = lo + this.kb.keys - 1;
    let bestK = 0;
    let bestIn = -1;
    for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
      let c = 0;
      for (const n of this.notes) if (n.orig + 12 * k >= lo && n.orig + 12 * k <= hi) c++;
      if (c > bestIn) { bestIn = c; bestK = k; }
    }
    for (const n of this.notes) {
      let m = n.orig + 12 * bestK;
      while (m < lo) m += 12;
      while (m > hi) m -= 12;
      n.midi = m;
    }
    this.computeRange();
    if (this.phase === 'locate' && !this.calibrating) this.setupLocate();
  }

  private setupLocate() {
    const mine = this.notes.filter((n) => n.state === 'pending');
    const pool = mine.length ? mine : this.notes;
    if (!this.settings.locate || !pool.length) return;
    const lo = Math.min(...pool.map((n) => n.midi));
    const hi = Math.max(...pool.map((n) => n.midi));
    this.locateTargets = lo === hi ? [lo] : [lo, hi];
    this.locateStep = 0;
    this.phase = 'locate';
  }

  skipLocate() {
    if (this.phase !== 'locate') return;
    this.phase = 'ready';
    this.calibrating = false;
    this.locateHint = null;
    this.emitHud();
  }

  private handleLocate(midi: number) {
    const target = this.locateTargets[this.locateStep];
    if (midi === target) {
      this.pressed.set(midi, 'ok');
      this.locateStep++;
      this.locateHint = { text: 'Bravo, c\'est la bonne touche !', kind: 'ok' };
      if (this.locateStep >= this.locateTargets.length) {
        this.phase = 'ready';
        this.locateHint = null;
      }
    } else {
      this.pressed.set(midi, 'bad');
      this.keyFlash.set(midi, performance.now());
      let text: string;
      if (midi % 12 === target % 12) {
        text = midi < target ? 'Bonne note, mais une octave trop bas : va plus à droite →' : '← Bonne note, mais une octave trop haut : va plus à gauche';
      } else {
        const d = Math.abs(midi - target);
        const far = d > 12 ? 'beaucoup ' : '';
        text = midi < target ? `Pas tout à fait : va ${far}plus à droite →` : `← Pas tout à fait : va ${far}plus à gauche`;
      }
      this.locateHint = { text, kind: 'bad' };
    }
    this.emitHud();
  }

  /** Touches du clavier de l'élève : celles d'un petit clavier, sinon les 88 touches */
  private kbRange(): [number, number] {
    return this.kb ? [this.kb.lo, this.kb.lo + this.kb.keys - 1] : [21, 108];
  }

  private computeRange() {
    const [kLo, kHi] = this.kbRange();
    // « clavier complet » : toutes les touches du clavier de l'élève, quelle que soit sa taille
    if (this.settings.keyboard === 'full') {
      this.lo = kLo;
      this.hi = kHi;
      this.whiteKeys = [];
      for (let m = kLo; m <= kHi; m++) if (!isBlack(m)) this.whiteKeys.push(m);
      return;
    }
    let lo = 127;
    let hi = 0;
    for (const n of this.notes) {
      lo = Math.min(lo, n.midi);
      hi = Math.max(hi, n.midi);
    }
    if (lo > hi) { lo = 48; hi = 72; }
    lo -= 2;
    hi += 2;
    // au moins 2 octaves et demie, centrées
    while (hi - lo < 30) { lo--; hi++; }
    lo = Math.max(kLo, lo);
    hi = Math.min(kHi, hi);
    // on commence sur un Do ou un Fa pour un clavier lisible
    while (lo > kLo && lo % 12 !== 0 && lo % 12 !== 5) lo--;
    while (isBlack(hi) && hi < kHi) hi++;
    while (isBlack(lo) && lo > kLo) lo--;
    this.lo = lo;
    this.hi = hi;
    this.whiteKeys = [];
    for (let m = lo; m <= hi; m++) if (!isBlack(m)) this.whiteKeys.push(m);
  }

  private keyGeom(midi: number, width: number) {
    const ww = width / this.whiteKeys.length;
    if (!isBlack(midi)) {
      const i = this.whiteKeys.indexOf(midi);
      return { x: i * ww, w: ww, black: false };
    }
    const i = this.whiteKeys.indexOf(midi - 1);
    const bw = ww * 0.6;
    return { x: (i + 1) * ww - bw / 2, w: bw, black: true };
  }

  // ---------- Entrées ----------

  private handleNote(midi: number, on: boolean, vel: number) {
    if (this.settings.mySound) {
      if (on) this.synth.noteOn(midi, vel);
      else this.synth.noteOff(midi);
    }
    if (!on) {
      this.pressed.delete(midi);
      return;
    }
    if (this.calibrating) {
      // touche la plus à gauche du clavier : on sait maintenant quelles notes il envoie
      this.calibrating = false;
      this.kb!.lo = midi;
      this.phase = 'ready';
      this.applyKeyboard();
      this.setupLocate();
      this.onKeyboardShift(midi);
      this.pressed.set(midi, 'ok');
      this.emitHud();
      return;
    }
    if (this.kb && (midi < this.kb.lo || midi > this.kb.lo + this.kb.keys - 1)) {
      // note hors de la zone : la joueuse a changé d'octave sur son clavier, l'écran suit
      this.kb.lo += 12 * (midi < this.kb.lo ? -Math.ceil((this.kb.lo - midi) / 12) : Math.ceil((midi - (this.kb.lo + this.kb.keys - 1)) / 12));
      this.applyKeyboard();
      this.onKeyboardShift(this.kb.lo);
    }
    if (this.phase === 'locate') {
      this.handleLocate(midi);
      return;
    }
    if (!this.started) {
      this.start();
      this.pressed.set(midi, 'neutral');
      return;
    }
    if (this.paused || this.finished || this.demo) {
      this.pressed.set(midi, 'neutral');
      return;
    }

    const speed = this.settings.speed;
    let best: GNote | null = null;
    for (const n of this.notes) {
      if (n.state !== 'pending' || n.midi !== midi) continue;
      const ahead = n.time - this.t; // >0 : la note n'est pas encore arrivée
      if (ahead > EARLY * speed) break; // notes triées : inutile d'aller plus loin
      if (!this.settings.wait && -ahead > GOOD * speed) continue;
      best = n;
      break;
    }

    if (!best) {
      this.wrong++;
      this.combo = 0;
      this.pressed.set(midi, 'bad');
      this.keyFlash.set(midi, performance.now());
      this.emitHud();
      return;
    }

    let err = Math.abs(best.time - this.t) / speed;
    if (this.settings.wait && this.frozenAt !== null && best.time <= this.t + 1e-6) {
      err = (performance.now() - this.frozenAt) / 1000;
    }
    best.state = 'hit';
    best.judge = err <= PERFECT ? 'perfect' : 'good';
    if (best.judge === 'perfect') this.perfect++;
    else this.good++;
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    const mult = 1 + Math.min(3, Math.floor(this.combo / 10));
    this.score += (best.judge === 'perfect' ? 100 : 60) * mult;
    this.pressed.set(midi, 'ok');

    const g = this.keyGeom(midi, this.canvas.clientWidth);
    this.flashes.push({
      text: best.judge === 'perfect' ? 'Parfait !' : 'Bien',
      x: g.x + g.w / 2,
      y: 0,
      born: performance.now(),
      color: best.judge === 'perfect' ? '#5ee39a' : '#ffe066',
    });
    this.emitHud();
  }

  // ---------- Boucle ----------

  private loop(now: number) {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.started && !this.paused && !this.finished) this.advance(dt, now);
    this.draw(now);
  }

  private advance(dt: number, now: number) {
    let nt = this.t + dt * this.settings.speed;

    if (this.settings.wait) {
      const blocking = this.notes.find((n) => n.state === 'pending');
      if (blocking && nt >= blocking.time) {
        nt = Math.max(this.t, blocking.time);
        if (this.frozenAt === null) this.frozenAt = now;
      } else {
        this.frozenAt = null;
      }
    } else {
      for (const n of this.notes) {
        if (n.time > nt) break;
        if (n.state === 'pending' && (nt - n.time) / this.settings.speed > GOOD) {
          n.state = 'missed';
          this.missed++;
          this.combo = 0;
        }
      }
    }

    // accompagnement : la main non travaillée est jouée par l'app
    while (this.autoPtr < this.notes.length && this.notes[this.autoPtr].time <= nt) {
      const n = this.notes[this.autoPtr++];
      if (n.state === 'auto' && !n.played && (this.demo || this.settings.accompaniment)) {
        this.out.noteOn(n.orig, this.demo ? 80 : 70, n.dur / this.settings.speed);
      }
      n.played = true;
    }
    while (this.backPtr < this.backing.length && this.backing[this.backPtr].time <= nt) {
      const b = this.backing[this.backPtr++];
      if (!(this.demo || this.settings.accompaniment)) continue;
      if (b.tr !== undefined && this.mutedTracks.has(b.tr)) continue;
      const track = b.tr !== undefined ? this.song.tracks?.[b.tr] : undefined;
      const drums = track?.sound === 'drums';
      const sound = drums || (track && this.settings.midiSounds) ? track?.sound : undefined;
      // même note déjà lancée à l'instant par une autre piste au même son (doublure) : inutile de la rejouer
      const key = `${sound ?? ''}:${b.midi}`;
      const last = this.lastBacking.get(key);
      if (last !== undefined && Math.abs(b.time - last) < 0.03) continue;
      this.lastBacking.set(key, b.time);
      // plus discret que les mains, pour que la mélodie reste au premier plan
      this.out.noteOn(b.midi, Math.round((b.vel ?? 70) * (drums ? 0.5 : 0.6)), b.dur / this.settings.speed, true, sound);
    }

    this.t = nt;
    if (this.t >= this.endT) this.finish();
    const waiting = this.frozenAt !== null;
    if (waiting !== this.wasWaiting || now - this.lastHud > 100) this.emitHud();
    this.wasWaiting = waiting;
  }

  private finish() {
    this.finished = true;
    this.synth.allOff();
    this.out.allOff();
    const total = this.notes.filter((n) => n.state === 'hit' || n.state === 'missed' || n.state === 'pending').length;
    const hits = this.perfect + this.good;
    const accuracy = total === 0 ? 1 : hits / (total + this.wrong * 0.5);
    const clamped = Math.max(0, Math.min(1, accuracy));
    const stars = clamped >= 0.95 ? 3 : clamped >= 0.8 ? 2 : clamped >= 0.6 ? 1 : 0;
    this.onEnd({
      perfect: this.perfect,
      good: this.good,
      missed: this.missed,
      wrong: this.wrong,
      total,
      score: this.score,
      maxCombo: this.maxCombo,
      accuracy: clamped,
      stars,
      demo: this.demo,
    });
  }

  private emitHud() {
    this.lastHud = performance.now();
    const first = this.notes.length ? this.notes[0].time - LEAD_IN : 0;
    const hits = this.perfect + this.good;
    const attempts = hits + this.missed + this.wrong;
    this.onHud({
      score: this.score,
      combo: this.combo,
      progress: Math.max(0, Math.min(1, (this.t - first) / (this.endT - first))),
      accuracy: attempts ? hits / attempts : 1,
      waiting: this.frozenAt !== null,
      started: this.started,
      paused: this.paused,
      phase: this.phase,
      locate: this.locateInfo(),
    });
  }

  private locateInfo(): LocateInfo | undefined {
    if (this.phase !== 'locate') return undefined;
    if (this.calibrating) return { step: 1, total: 1, which: 'calibrate', name: '', where: '' };
    const target = this.locateTargets[this.locateStep];
    const d = describe(target);
    const total = this.locateTargets.length;
    return {
      step: this.locateStep + 1,
      total,
      which: total === 1 ? 'unique' : this.locateStep === 0 ? 'grave' : 'aiguë',
      name: d.name,
      where: d.where,
      hint: this.locateHint?.text,
      hintKind: this.locateHint?.kind,
    };
  }

  // ---------- Dessin ----------

  private draw(now: number) {
    const c = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const W = c.clientWidth;
    const H = c.clientHeight;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
    }
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const kbH = Math.min(170, Math.max(90, H * 0.22));
    const hitY = H - kbH;
    const pps = hitY / VISIBLE_SECONDS;

    // fond
    const bg = ctx.createLinearGradient(0, 0, 0, hitY);
    bg.addColorStop(0, '#0d1022');
    bg.addColorStop(1, '#171b36');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // couloirs des touches noires
    for (let m = this.lo; m <= this.hi; m++) {
      if (!isBlack(m)) continue;
      const g = this.keyGeom(m, W);
      ctx.fillStyle = 'rgba(255,255,255,0.025)';
      ctx.fillRect(g.x, 0, g.w, hitY);
    }
    // séparations aux Do et Fa
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (const m of this.whiteKeys) {
      if (m % 12 !== 0 && m % 12 !== 5) continue;
      const g = this.keyGeom(m, W);
      ctx.beginPath();
      ctx.moveTo(Math.round(g.x) + 0.5, 0);
      ctx.lineTo(Math.round(g.x) + 0.5, hitY);
      ctx.stroke();
    }

    // lignes de mesure
    if (this.song.bpm > 0) {
      const beat = 60 / this.song.bpm;
      const startB = Math.floor(this.t / beat);
      const endB = Math.ceil((this.t + VISIBLE_SECONDS) / beat);
      for (let b = Math.max(0, startB); b <= endB; b++) {
        const y = hitY - (b * beat - this.t) * pps;
        if (y < 0 || y > hitY) continue;
        const bar = b % this.song.beatsPerBar === 0;
        ctx.strokeStyle = bar ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.04)';
        ctx.beginPath();
        ctx.moveTo(0, Math.round(y) + 0.5);
        ctx.lineTo(W, Math.round(y) + 0.5);
        ctx.stroke();
      }
    }

    // notes qui tombent
    const hints = new Map<number, { hand: 'R' | 'L'; finger?: number }>();
    const nextPending = this.notes.find((n) => n.state === 'pending');
    for (const n of this.notes) {
      const yBottom = hitY - (n.time - this.t) * pps;
      const h = Math.max(10, n.dur * pps);
      const yTop = yBottom - h;
      if (yTop > hitY + 4 && n.state !== 'pending') continue;
      if (yBottom < -10) break;
      if (n.midi < this.lo || n.midi > this.hi) continue;

      if (this.phase !== 'locate' && n.state === 'pending' && nextPending && n.time - nextPending.time < 0.03) hints.set(n.midi, { hand: n.hand, finger: n.finger });

      const g = this.keyGeom(n.midi, W);
      const pad = g.black ? 1 : 3;
      const x = g.x + pad;
      const w = g.w - pad * 2;
      const col = COLORS[n.hand];
      let alpha = 1;
      let fill = col.main;
      if (n.state === 'auto') {
        if (this.demo) alpha = n.time + n.dur < this.t ? 0 : 0.95;
        else { alpha = 0.35; fill = col.light; }
      }
      if (n.state === 'hit') { alpha = Math.max(0, 0.6 - (this.t - n.time) * 0.8); fill = '#5ee39a'; }
      if (n.state === 'missed') { alpha = 0.45; fill = '#ff5d73'; }
      if (alpha <= 0) continue;
      const yClip = Math.min(yBottom, n.state === 'pending' ? yBottom : hitY);
      const drawH = Math.max(0, yClip - yTop);
      if (drawH <= 0) continue;

      ctx.globalAlpha = alpha;
      ctx.fillStyle = fill;
      roundRect(ctx, x, yTop, w, drawH, Math.min(6, w / 3));
      ctx.fill();
      if (n.state === 'pending') {
        ctx.strokeStyle = col.dark;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      // doigté conseillé : pastille blanche en haut de la note
      if (this.settings.fingers && n.finger && n.state !== 'hit' && w >= 12) {
        const r = Math.min(9, w * 0.38);
        const cy = yTop + r + 3;
        if (cy + r < yClip - (this.settings.labels ? 15 : 2)) {
          ctx.fillStyle = n.state === 'auto' ? 'rgba(255,255,255,0.55)' : '#ffffff';
          ctx.beginPath();
          ctx.arc(x + w / 2, cy, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = col.dark;
          ctx.font = `800 ${Math.round(r * 1.3)}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(n.finger), x + w / 2, cy + 0.5);
        }
      }
      if (this.settings.labels && n.state !== 'hit' && w >= 14 && drawH >= 16) {
        ctx.fillStyle = n.state === 'auto' ? 'rgba(0,0,0,0.6)' : '#0b0e1d';
        ctx.font = `600 ${Math.min(13, w * 0.42)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(frName(n.midi), x + w / 2, yClip - 3);
      }
      ctx.globalAlpha = 1;
    }

    // noms des accords (accompagnement) : à droite, au moment où l'accord commence
    if (this.song.chords?.length) {
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      let current: string | null = null;
      for (const c of this.song.chords) {
        if (c.time <= this.t + 1e-3) current = c.name;
        const y = hitY - (c.time - this.t) * pps;
        if (y < 8 || y > hitY - 4) continue;
        ctx.strokeStyle = 'rgba(255,211,77,0.25)';
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(0, Math.round(y) + 0.5);
        ctx.lineTo(W, Math.round(y) + 0.5);
        ctx.stroke();
        ctx.setLineDash([]);
        const w = ctx.measureText(c.name).width + 14;
        ctx.fillStyle = 'rgba(21,26,51,0.9)';
        roundRect(ctx, 10, y - 11, w, 22, 11);
        ctx.fill();
        ctx.fillStyle = '#ffd34d';
        ctx.fillText(c.name, 17, y + 0.5);
      }
      // accord en cours, en grand au-dessus de la ligne
      if (current) {
        ctx.font = '800 22px system-ui, sans-serif';
        const w = ctx.measureText(current).width + 20;
        ctx.fillStyle = 'rgba(21,26,51,0.92)';
        roundRect(ctx, 10, hitY - 44, w, 34, 10);
        ctx.fill();
        ctx.fillStyle = '#ffd34d';
        ctx.fillText(current, 20, hitY - 27);
      }
    }

    // ligne de frappe
    const waiting = this.frozenAt !== null;
    const pulse = waiting ? 0.5 + 0.5 * Math.sin(now / 160) : 0;
    ctx.fillStyle = waiting ? `rgba(255,224,102,${0.5 + pulse * 0.5})` : 'rgba(255,255,255,0.7)';
    ctx.fillRect(0, hitY - 2, W, 3);

    // clavier
    const target = this.phase === 'locate' ? this.locateTargets[this.locateStep] : undefined;
    this.drawKeyboard(ctx, W, hitY, kbH, hints, now, target);
    if (target !== undefined) this.drawLocateMarker(ctx, W, hitY, target, now);
    if (this.settings.keyboard === 'fit') this.drawMiniMap(ctx, W, target);

    // textes "Parfait !"
    this.flashes = this.flashes.filter((f) => now - f.born < 700);
    for (const f of this.flashes) {
      const k = (now - f.born) / 700;
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = f.color;
      ctx.font = '700 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(f.text, f.x, hitY - 12 - k * 40);
      ctx.globalAlpha = 1;
    }
  }

  private drawKeyboard(
    ctx: CanvasRenderingContext2D,
    W: number,
    top: number,
    kbH: number,
    hints: Map<number, { hand: 'R' | 'L'; finger?: number }>,
    now: number,
    target?: number,
  ) {
    const blackH = kbH * 0.62;
    // touches jouées en ce moment par l'app (écoute ou accompagnement)
    const autoOn = new Map<number, 'R' | 'L'>();
    if (this.started) {
      for (const n of this.notes) {
        if (n.time > this.t) break;
        if (n.state === 'auto' && this.t < n.time + n.dur) autoOn.set(n.midi, n.hand);
      }
    }
    const keyColor = (m: number, base: string) => {
      const p = this.pressed.get(m);
      if (p === 'ok') return '#5ee39a';
      if (p === 'bad') return '#ff5d73';
      if (p === 'neutral') return '#b9c2ff';
      if (m === target) return mix(base, '#ffd34d', 0.45 + 0.4 * Math.sin(now / 150));
      const hint = hints.get(m)?.hand;
      if (hint) {
        const k = 0.55 + 0.45 * Math.sin(now / 180);
        return mix(base, COLORS[hint].main, 0.35 + 0.4 * k);
      }
      const fl = this.keyFlash.get(m);
      if (fl && now - fl < 250) return '#ff5d73';
      const auto = autoOn.get(m);
      if (auto) return mix(base, COLORS[auto].main, this.demo ? 0.85 : 0.45);
      return base;
    };

    for (const m of this.whiteKeys) {
      const g = this.keyGeom(m, W);
      ctx.fillStyle = keyColor(m, '#f4f5fb');
      ctx.fillRect(g.x + 1, top + 1, g.w - 2, kbH - 2);
      if (this.settings.labels && g.w >= 16) {
        ctx.fillStyle = m === 60 ? '#2563c9' : '#6a7090';
        ctx.font = `${m === 60 ? 700 : 500} ${Math.min(12, g.w * 0.38)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(frName(m), g.x + g.w / 2, top + kbH - 6);
        if (m % 12 === 0) {
          ctx.font = `500 ${Math.min(10, g.w * 0.3)}px system-ui, sans-serif`;
          ctx.fillText(String(octave(m)), g.x + g.w / 2, top + kbH - 20);
        }
      }
      if (m === 60) {
        ctx.fillStyle = '#2563c9';
        ctx.beginPath();
        ctx.arc(g.x + g.w / 2, top + kbH * 0.55, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (let m = this.lo; m <= this.hi; m++) {
      if (!isBlack(m)) continue;
      const g = this.keyGeom(m, W);
      ctx.fillStyle = keyColor(m, '#1b1e2e');
      roundRect(ctx, g.x, top, g.w, blackH, 3);
      ctx.fill();
    }
    // doigt à utiliser, affiché sur la touche à jouer
    if (this.settings.fingers) {
      for (const [m, h] of hints) {
        if (!h.finger || m < this.lo || m > this.hi) continue;
        const g = this.keyGeom(m, W);
        const r = Math.min(10, g.w * 0.4);
        const cy = top + (g.black ? blackH * 0.72 : kbH * 0.34);
        ctx.fillStyle = COLORS[h.hand].dark;
        ctx.beginPath();
        ctx.arc(g.x + g.w / 2, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 ${Math.round(r * 1.25)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(h.finger), g.x + g.w / 2, cy + 0.5);
      }
    }
  }

  /** Flèche dorée au-dessus de la touche à trouver pendant le repérage. */
  private drawLocateMarker(ctx: CanvasRenderingContext2D, W: number, hitY: number, midi: number, now: number) {
    const g = this.keyGeom(midi, W);
    const cx = g.x + g.w / 2;
    const bob = Math.sin(now / 220) * 6;
    const y = hitY - 18 + bob;
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath();
    ctx.moveTo(cx, y + 12);
    ctx.lineTo(cx - 12, y - 6);
    ctx.lineTo(cx + 12, y - 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(cx - 4, y - 40, 8, 36);
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const label = `${frName(midi)} ${octave(midi)}`;
    const tx = Math.max(40, Math.min(W - 40, cx));
    ctx.fillText(label, tx, y - 46);
  }

  /** Mini-carte du clavier de l'élève : montre où se trouve la zone affichée sur ses touches. */
  private drawMiniMap(ctx: CanvasRenderingContext2D, W: number, target?: number) {
    const [kLo, kHi] = this.kbRange();
    // tout le clavier est déjà affiché : la carte n'apprendrait rien
    if (this.lo <= kLo && this.hi >= kHi) return;
    const mapW = Math.min(420, W - 24);
    const x0 = 12;
    const y0 = 10;
    const h = 30;
    const whites: number[] = [];
    for (let m = kLo; m <= kHi; m++) if (!isBlack(m)) whites.push(m);
    const ww = mapW / whites.length;
    const xOf = (m: number) => {
      if (!isBlack(m)) return { x: x0 + whites.indexOf(m) * ww, w: ww };
      return { x: x0 + (whites.indexOf(m - 1) + 1) * ww - ww * 0.35, w: ww * 0.7 };
    };
    ctx.fillStyle = 'rgba(11,14,29,0.85)';
    roundRect(ctx, x0 - 6, y0 - 6, mapW + 12, h + 24, 8);
    ctx.fill();
    for (const m of whites) {
      const k = xOf(m);
      const inView = m >= this.lo && m <= this.hi;
      ctx.fillStyle = this.pressed.has(m) ? '#5ee39a' : m === target ? '#ffd34d' : inView ? '#f4f5fb' : '#6b7192';
      ctx.fillRect(k.x + 0.5, y0, Math.max(1, k.w - 1), h);
    }
    for (let m = kLo; m <= kHi; m++) {
      if (!isBlack(m) || m - 1 < kLo) continue;
      const k = xOf(m);
      ctx.fillStyle = this.pressed.has(m) ? '#5ee39a' : m === target ? '#ffd34d' : '#1b1e2e';
      ctx.fillRect(k.x, y0, k.w, h * 0.6);
    }
    // cadre de la zone affichée
    const a = xOf(this.lo);
    const b = xOf(this.hi);
    ctx.strokeStyle = '#6c7cff';
    ctx.lineWidth = 2;
    ctx.strokeRect(a.x - 1, y0 - 2, b.x + b.w - a.x + 2, h + 4);
    // Do central
    const c = xOf(60);
    ctx.fillStyle = '#2563c9';
    ctx.beginPath();
    ctx.arc(c.x + c.w / 2, y0 + h - 5, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#9aa1c7';
    ctx.font = '500 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`${this.kb ? `Ton clavier (${this.kb.keys} touches)` : 'Ton piano (88 touches)'} · cadre bleu = zone affichée`, x0, y0 + h + 3);
  }
}


function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function mix(a: string, b: string, k: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (p: number, s: number) => (p >> s) & 255;
  const r = Math.round(ch(pa, 16) * (1 - k) + ch(pb, 16) * k);
  const g = Math.round(ch(pa, 8) * (1 - k) + ch(pb, 8) * k);
  const bl = Math.round(ch(pa, 0) * (1 - k) + ch(pb, 0) * k);
  return `rgb(${r},${g},${bl})`;
}
