/**
 * Éditeur de morceaux (« piano roll ») : le temps va de gauche à droite, les notes de bas en haut.
 * Sert à corriger un morceau converti ou à en écrire un de zéro, à la souris ou au piano.
 *
 * Les notes sont manipulées en temps musicaux (battements) : changer le tempo garde le rythme.
 */
import { estimateLevel } from './arrange';
import type { InputManager } from './input';
import { frName, isBlack, octave } from './notes';
import type { AppOutput } from './output';
import { loadMuted } from './storage';
import { allSounds, type SoundId, type TrackSound } from './synth';
import type { BackingNote, BackingTrack, Hand, Note, Song } from './types';

interface ENote {
  id: number;
  midi: number;
  start: number; // en temps (battements)
  len: number; // en temps
  hand: Hand;
  /** force (accompagnement venu d'un MIDI) */
  vel?: number;
}

/**
 * Feuille : des notes jouées avec leur propre son (piano à queue, ZX Spectrum…). Une seule est
 * jouée au clavier dans le jeu (🎹, mains droite et gauche) ; les autres accompagnent.
 */
interface Sheet {
  name: string;
  /** son de la feuille ; null : le son choisi dans le jeu */
  sound: TrackSound | null;
  notes: ENote[];
  /** coupée pendant l'écoute dans l'éditeur */
  muted: boolean;
  /** accompagnement sans pistes (morceau converti) : réenregistré tel quel s'il n'a pas changé de son */
  untracked?: boolean;
}

const SHEET_COLORS = ['#a78bfa', '#34d399', '#f472b6', '#facc15', '#22d3ee', '#fb7185', '#a3e635', '#f97316'];

type HandMode = 'auto' | Hand;
type Tool = 'pencil' | 'select';
type Drag =
  | { kind: 'move'; x0: number; y0: number; orig: Map<number, { start: number; midi: number }>; lead: ENote; lastMidi: number }
  | { kind: 'resize'; x0: number; orig: Map<number, number> }
  | { kind: 'band'; x0: number; y0: number; x1: number; y1: number; base: Set<number> }
  | { kind: 'ruler'; bar: number; moved: boolean; x0: number };

/**
 * État pour « annuler » : la feuille affichée est copiée ; les autres sont gardées telles quelles
 * (leurs notes ne sont jamais modifiées sur place : elles sont recopiées avant de devenir modifiables).
 */
interface HeardMark {
  start: number;
  len: number;
  midi: number;
}

interface Snap {
  cur: number;
  played: number;
  sheets: (Omit<Sheet, 'notes'> & { notes: ENote[] | string })[];
  chords: { start: number; name: string }[];
  heard: HeardMark[];
}

const LO = 21;
const HI = 108;
const KB_W = 64; // largeur du clavier à gauche
const RULER_H = 40; // numéros de mesure en haut, accords en dessous
const COLORS = {
  R: { fill: '#4f9dff', edge: '#2563c9' },
  L: { fill: '#ff9f43', edge: '#c96d12' },
};

export interface EditorDeps {
  input: InputManager;
  out: AppOutput;
  /** Enregistre le morceau ; `play` : lancer le jeu ensuite */
  onSave: (song: Song, play: boolean) => void;
  onClose: () => void;
  toast: (msg: string) => void;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export class Editor {
  private sheets: Sheet[] = [{ name: 'Feuille 1', sound: null, notes: [], muted: false }];
  /** feuille affichée et modifiée */
  private cur = 0;
  /** feuille jouée au clavier dans le jeu */
  private played = 0;
  private get notes(): ENote[] {
    return this.sheets[this.cur].notes;
  }
  private set notes(v: ENote[]) {
    this.sheets[this.cur].notes = v;
  }
  private selected = new Set<number>();
  private nextId = 1;
  private bpm = 90;
  private beatsPerBar = 4;
  private snap = 0.5;
  private handMode: HandMode = 'auto';
  private tool: Tool = 'pencil';
  private stepInput = false;
  private lastLen = 1;
  private playhead = 0;
  private pxPerBeat = 64;
  private rowH = 14;
  private scrollX = 0; // en temps
  private scrollY = 0; // en pixels
  private drag: Drag | null = null;
  private undoStack: Snap[] = [];
  private redoStack: Snap[] = [];
  /** Mesures sélectionnées dans la règle [de, à[ (numéros de mesure à partir de 0) */
  private barSel: { from: number; to: number } | null = null;
  private clipboard: ENote[] = [];
  private dirty = false;
  private source: Song | null = null;
  /** Lecture : événements triés (en temps), programmés au fur et à mesure */
  private playing: { startBeat: number; t0: number; timers: number[]; end: number; events: { at: number; fn: () => void }[]; next: number } | null = null;
  /** Accords du morceau (en temps : ils suivent un changement de tempo) */
  private chordMarks: { start: number; name: string }[] = [];
  /** Notes entendues à la conversion (en temps) : affichées en contour, proposées avec la touche H */
  private heardMarks: HeardMark[] = [];
  private showHeard = true;
  private metronome = false;
  /** Enregistrement en jouant : début (en temps), touches enfoncées (temps d'appui) */
  private recording: { from: number; held: Map<number, number>; count: number } | null = null;
  private raf = 0;
  private unsubNote: (() => void) | null = null;
  private lastStep = { at: 0, start: 0 };
  private hover: { beat: number; midi: number } | null = null;
  private canvas = $<HTMLCanvasElement>('ed-canvas');
  private active = false;

  constructor(private deps: EditorDeps) {
    this.bindUi();
  }

  // ---------------------------------------------------------------- ouverture / fermeture

  /** Ouvre un morceau existant (copie de travail) ou un morceau vide (song = null). */
  open(song: Song | null) {
    this.source = song;
    this.bpm = song?.bpm || 90;
    this.beatsPerBar = song?.beatsPerBar || 4;
    const spb = 60 / this.bpm;
    this.nextId = 1;
    const toE = (midi: number, time: number, dur: number, hand: Hand, vel?: number): ENote => ({
      id: this.nextId++,
      midi,
      start: Math.round((time / spb) * 1000) / 1000,
      len: Math.max(0.05, Math.round((dur / spb) * 1000) / 1000),
      hand,
      ...(vel !== undefined ? { vel } : {}),
    });
    // feuilles : la partie au clavier, puis une par piste d'accompagnement
    this.sheets = [
      {
        name: song ? song.partName ?? 'Clavier' : 'Feuille 1',
        sound: song?.sound ?? null,
        notes: (song?.notes ?? []).map((n) => toE(n.midi, n.time, n.dur, n.hand)),
        muted: false,
      },
    ];
    const back = song?.backing ?? [];
    const tracks = song?.tracks ?? [];
    const muted = new Set(song ? loadMuted(song.id) : []);
    tracks.forEach((t, i) =>
      this.sheets.push({
        name: t.name || `Piste ${i + 1}`,
        sound: t.sound ?? null,
        notes: back.filter((b) => b.tr === i).map((b) => toE(b.midi, b.time, b.dur, 'R', b.vel)),
        muted: muted.has(i),
      }),
    );
    const loose = back.filter((b) => b.tr === undefined || b.tr >= tracks.length);
    if (loose.length)
      this.sheets.push({ name: 'Accompagnement', sound: null, notes: loose.map((b) => toE(b.midi, b.time, b.dur, 'R', b.vel)), muted: false, untracked: !tracks.length });
    this.cur = 0;
    this.played = 0;
    this.chordMarks = (song?.chords ?? []).map((c) => ({ start: c.time / spb, name: c.name }));
    this.heardMarks = (song?.heard ?? []).map((h) => ({ start: h.time / spb, len: h.dur / spb, midi: h.midi }));
    this.selected.clear();
    this.undoStack = [];
    this.redoStack = [];
    this.dirty = false;
    this.playhead = 0;
    this.scrollX = 0;
    this.stepInput = false; // jamais active par surprise à l'ouverture
    $<HTMLInputElement>('ed-title').value = song ? (song.source === 'builtin' ? `${song.title} (ma version)` : song.title) : '';
    $<HTMLInputElement>('ed-bpm').value = String(this.bpm);
    $<HTMLSelectElement>('ed-meter').value = String(this.beatsPerBar);
    this.active = true;
    this.unsubNote = this.deps.input.onNote((m, on, v, at) => this.onPianoNote(m, on, v, at));
    this.syncUi();
    requestAnimationFrame(() => {
      this.centerOnNotes();
      this.loop();
    });
  }

  close() {
    this.stop();
    this.active = false;
    cancelAnimationFrame(this.raf);
    this.unsubNote?.();
    this.unsubNote = null;
  }

  /** Demande confirmation s'il y a des changements non enregistrés. */
  canLeave(): boolean {
    return !this.dirty || confirm('Quitter sans enregistrer les modifications ?');
  }

  // ---------------------------------------------------------------- géométrie

  private get W() { return this.canvas.clientWidth; }
  private get H() { return this.canvas.clientHeight; }
  private xOf(beat: number) { return KB_W + (beat - this.scrollX) * this.pxPerBeat; }
  private beatAt(x: number) { return this.scrollX + (x - KB_W) / this.pxPerBeat; }
  private yOf(midi: number) { return RULER_H + (HI - midi) * this.rowH - this.scrollY; }
  private midiAt(y: number) { return HI - Math.floor((y - RULER_H + this.scrollY) / this.rowH); }
  private snapBeat(b: number) { return Math.max(0, Math.round(b / this.snap) * this.snap); }
  private floorSnap(b: number) { return Math.max(0, Math.floor(b / this.snap + 1e-6) * this.snap); }
  private maxScrollY() { return Math.max(0, (HI - LO + 1) * this.rowH - (this.H - RULER_H)); }
  private clampScroll() {
    this.scrollX = Math.max(0, this.scrollX);
    this.scrollY = Math.max(0, Math.min(this.maxScrollY(), this.scrollY));
  }

  /** Montre la zone où se trouvent les notes (ou le Do central pour un morceau vide). */
  private centerOnNotes() {
    const mids = this.notes.map((n) => n.midi).sort((a, b) => a - b);
    const mid = mids.length ? mids[Math.floor(mids.length / 2)] : 60;
    this.scrollY = (HI - mid) * this.rowH - (this.H - RULER_H) / 2;
    this.clampScroll();
  }

  private noteAt(x: number, y: number): { note: ENote; edge: boolean } | null {
    for (let i = this.notes.length - 1; i >= 0; i--) {
      const n = this.notes[i];
      const x0 = this.xOf(n.start);
      const x1 = this.xOf(n.start + n.len);
      const y0 = this.yOf(n.midi);
      if (x >= x0 && x <= x1 && y >= y0 && y < y0 + this.rowH) {
        return { note: n, edge: x1 - x <= Math.min(8, (x1 - x0) / 3) };
      }
    }
    return null;
  }

  // ---------------------------------------------------------------- historique

  private snapshot(): Snap {
    return {
      cur: this.cur,
      played: this.played,
      chords: this.chordMarks,
      heard: this.heardMarks,
      sheets: this.sheets.map((sh, i) => ({ ...sh, notes: i === this.cur ? JSON.stringify(sh.notes) : sh.notes })),
    };
  }

  /** Rien n'a changé depuis cet état (pour retirer une étape d'annulation inutile) */
  private sameAs(st: Snap | undefined): boolean {
    return (
      !!st &&
      st.cur === this.cur &&
      st.played === this.played &&
      st.chords === this.chordMarks &&
      st.heard === this.heardMarks &&
      st.sheets.length === this.sheets.length &&
      st.sheets.every((sh, i) => (i === this.cur ? sh.notes === JSON.stringify(this.notes) : sh.notes === this.sheets[i].notes) && sh.sound === this.sheets[i].sound && sh.name === this.sheets[i].name)
    );
  }

  /** À appeler avant chaque modification. */
  private checkpoint() {
    this.undoStack.push(this.snapshot());
    if (this.undoStack.length > 200) this.undoStack.shift();
    this.redoStack = [];
    this.dirty = true;
  }

  private restore(state: Snap) {
    this.sheets = state.sheets.map((sh) => ({ ...sh, notes: typeof sh.notes === 'string' ? (JSON.parse(sh.notes) as ENote[]) : sh.notes }));
    this.cur = state.cur;
    this.played = state.played;
    this.chordMarks = state.chords;
    this.heardMarks = state.heard;
    this.nextId = this.sheets.reduce((m, sh) => sh.notes.reduce((k, n) => Math.max(k, n.id), m), 0) + 1;
    for (const id of [...this.selected]) if (!this.notes.some((n) => n.id === id)) this.selected.delete(id);
    this.dirty = true;
    this.syncUi();
  }

  undo() {
    const s = this.undoStack.pop();
    if (!s) return;
    this.redoStack.push(this.snapshot());
    this.restore(s);
  }

  redo() {
    const s = this.redoStack.pop();
    if (!s) return;
    this.undoStack.push(this.snapshot());
    this.restore(s);
  }

  // ---------------------------------------------------------------- édition

  private handFor(midi: number): Hand {
    return this.handMode === 'auto' ? (midi < 60 ? 'L' : 'R') : this.handMode;
  }

  private addNote(midi: number, start: number, len: number, hand = this.handFor(midi)): ENote {
    const n = { id: this.nextId++, midi, start, len, hand };
    this.notes.push(n);
    return n;
  }

  private selectedNotes() {
    return this.notes.filter((n) => this.selected.has(n.id));
  }

  deleteSelected() {
    if (!this.selected.size) return;
    this.checkpoint();
    this.notes = this.notes.filter((n) => !this.selected.has(n.id));
    this.selected.clear();
    this.syncUi();
  }

  setSelectionHand(hand: Hand) {
    const sel = this.selectedNotes();
    if (!sel.length) return;
    this.checkpoint();
    for (const n of sel) n.hand = hand;
    this.syncUi();
  }

  /**
   * Note sélectionnée remplacée par la note entendue suivante (dir 1 : au-dessus, -1 : au-dessous) parmi
   * celles qui commencent au même instant ou sonnent déjà, à leur octave ou ramenées près de la note.
   */
  private heardAlt(dir: 1 | -1) {
    const sel = this.selectedNotes();
    if (!this.heardMarks.length) {
      this.deps.toast('Pas de notes entendues pour ce morceau (seulement pour les morceaux convertis depuis un fichier audio).');
      return;
    }
    if (sel.length !== 1) {
      this.deps.toast('Sélectionne une seule note pour lui proposer les notes entendues à cet instant.');
      return;
    }
    const n = sel[0];
    const win = Math.max(0.3, this.snap * 0.6);
    const near = this.heardMarks.filter((h) => Math.abs(h.start - n.start) <= win || (h.start < n.start && h.start + h.len > n.start + 0.1));
    const cands = new Set<number>();
    for (const h of near) {
      cands.add(h.midi);
      let k = h.midi;
      while (k - n.midi > 6) k -= 12;
      while (n.midi - k > 6) k += 12;
      cands.add(k);
    }
    const list = [...cands].filter((m) => m >= LO && m <= HI).sort((a, b) => a - b);
    const next = dir > 0 ? list.find((m) => m > n.midi) : [...list].reverse().find((m) => m < n.midi);
    if (next === undefined) {
      this.deps.toast(list.length ? `Plus de note entendue ${dir > 0 ? 'au-dessus' : 'au-dessous'} (Maj+H pour l’autre sens).` : 'Aucune note entendue à cet instant.');
      return;
    }
    this.checkpoint();
    n.midi = next;
    this.preview(next);
    const names = [...new Set(list.map((m) => frName(m).replace(/-?\d+$/, '')))];
    this.syncUi();
    this.deps.toast(`${frName(next)} · notes entendues ici : ${names.join(', ')}`);
  }

  private nudge(dBeat: number, dMidi: number) {
    const sel = this.selectedNotes();
    if (!sel.length) return;
    if (sel.some((n) => n.start + dBeat < -1e-6 || n.midi + dMidi < LO || n.midi + dMidi > HI)) return;
    this.checkpoint();
    for (const n of sel) {
      n.start = Math.round((n.start + dBeat) * 1000) / 1000;
      n.midi += dMidi;
    }
    if (dMidi && sel.length === 1) this.preview(sel[0].midi);
    this.syncUi();
  }

  // ---------------------------------------------------------------- mesures entières

  /** Sélectionne les notes qui commencent dans les mesures choisies dans la règle */
  private selectBars() {
    const s = this.barSel;
    if (!s) return;
    const a = s.from * this.beatsPerBar;
    const b = s.to * this.beatsPerBar;
    this.selected = new Set(this.notes.filter((n) => n.start >= a - 1e-6 && n.start < b - 1e-6).map((n) => n.id));
    this.syncUi();
  }

  /**
   * Décale tout ce qui commence à partir de `at` (notes de toutes les feuilles, accords) de `by` temps.
   * by < 0 : la plage [at + by, at[ est supprimée avant. Les tableaux sont recréés (« annuler »).
   */
  private shiftFrom(at: number, by: number) {
    const cut = by < 0 ? at + by : at;
    const inCut = (start: number) => by < 0 && start >= cut - 1e-6 && start < at - 1e-6;
    const move = (start: number) => (start >= at - 1e-6 ? Math.round((start + by) * 1000) / 1000 : start);
    // une note qui commence avant la plage supprimée et la traverse est raccourcie
    const clip = (start: number, len: number) => (by < 0 && start < cut - 1e-6 && start + len > cut ? Math.max(this.snap, cut - start) : len);
    for (const sh of this.sheets) sh.notes = sh.notes.filter((n) => !inCut(n.start)).map((n) => ({ ...n, len: clip(n.start, n.len), start: move(n.start) }));
    this.chordMarks = this.chordMarks.filter((c) => !inCut(c.start)).map((c) => ({ ...c, start: move(c.start) }));
    this.heardMarks = this.heardMarks.filter((h) => !inCut(h.start)).map((h) => ({ ...h, start: move(h.start) }));
    for (const id of [...this.selected]) if (!this.notes.some((n) => n.id === id)) this.selected.delete(id);
  }

  /** Insère une mesure vide au début de la mesure de la tête de lecture */
  insertBar() {
    this.checkpoint();
    const at = Math.floor(this.playhead / this.beatsPerBar + 1e-6) * this.beatsPerBar;
    this.shiftFrom(at, this.beatsPerBar);
    this.barSel = { from: at / this.beatsPerBar, to: at / this.beatsPerBar + 1 };
    this.selected.clear();
    this.deps.toast(`Mesure vide insérée (mesure ${at / this.beatsPerBar + 1}).`);
    this.syncUi();
  }

  /** Supprime les mesures sélectionnées ; la suite du morceau recule */
  deleteBars() {
    const s = this.barSel;
    if (!s) return;
    this.checkpoint();
    const n = s.to - s.from;
    this.shiftFrom(s.to * this.beatsPerBar, -n * this.beatsPerBar);
    this.barSel = null;
    this.selected.clear();
    this.playhead = s.from * this.beatsPerBar;
    this.deps.toast(`${n} mesure${n > 1 ? 's' : ''} supprimée${n > 1 ? 's' : ''}.`);
    this.syncUi();
  }

  /** Recopie les mesures sélectionnées juste après elles-mêmes (refrain répété…) */
  duplicateBars() {
    const s = this.barSel;
    if (!s) return;
    this.checkpoint();
    const a = s.from * this.beatsPerBar;
    const b = s.to * this.beatsPerBar;
    const len = b - a;
    const inside = <T extends { start: number }>(x: T) => x.start >= a - 1e-6 && x.start < b - 1e-6;
    const copies = this.sheets.map((sh) => sh.notes.filter(inside));
    const chords = this.chordMarks.filter(inside);
    const heard = this.heardMarks.filter(inside);
    this.shiftFrom(b, len);
    this.selected.clear();
    this.sheets.forEach((sh, i) => {
      const add = copies[i].map((n) => ({ ...n, id: this.nextId++, start: n.start + len }));
      sh.notes = [...sh.notes, ...add];
      if (i === this.cur) for (const n of add) this.selected.add(n.id);
    });
    this.chordMarks = [...this.chordMarks, ...chords.map((x) => ({ ...x, start: x.start + len }))].sort((x, y) => x.start - y.start);
    this.heardMarks = [...this.heardMarks, ...heard.map((x) => ({ ...x, start: x.start + len }))];
    this.barSel = { from: s.to, to: s.to + (s.to - s.from) };
    this.deps.toast('Mesures dupliquées à la suite.');
    this.syncUi();
  }

  /** Cale le début et la durée des notes sélectionnées sur la grille */
  quantizeSelected() {
    const sel = this.selectedNotes();
    if (!sel.length) return;
    this.checkpoint();
    for (const n of sel) {
      n.start = this.snapBeat(n.start);
      n.len = Math.max(this.snap, Math.round(n.len / this.snap) * this.snap);
    }
    this.syncUi();
  }

  private copy() {
    const sel = this.selectedNotes();
    if (!sel.length) return;
    const first = Math.min(...sel.map((n) => n.start));
    this.clipboard = sel.map((n) => ({ ...n, start: n.start - first }));
    this.deps.toast(`${sel.length} note${sel.length > 1 ? 's' : ''} copiée${sel.length > 1 ? 's' : ''}`);
  }

  /** Colle à la tête de lecture. */
  private paste(at = this.playhead) {
    if (!this.clipboard.length) return;
    this.checkpoint();
    this.selected.clear();
    for (const c of this.clipboard) this.selected.add(this.addNote(c.midi, at + c.start, c.len, c.hand).id);
    const end = Math.max(...this.clipboard.map((c) => c.start + c.len));
    this.playhead = at + end;
    this.syncUi();
  }

  /** Duplique la sélection juste après elle-même. */
  private duplicate() {
    const sel = this.selectedNotes();
    if (!sel.length) return;
    const first = Math.min(...sel.map((n) => n.start));
    const end = Math.max(...sel.map((n) => n.start + n.len));
    this.clipboard = sel.map((n) => ({ ...n, start: n.start - first }));
    this.paste(this.snapBeat(end - first) + first > end ? this.snapBeat(end) : end);
  }

  private preview(midi: number) {
    this.deps.out.unlock();
    const snd = this.sheets[this.cur].sound;
    this.deps.out.noteOn(midi, 85, 0.35, false, snd ?? undefined);
  }

  // ---------------------------------------------------------------- saisie au piano

  private onPianoNote(midi: number, on: boolean, _vel: number, at = performance.now()) {
    if (!this.active || midi < LO || midi > HI) return;
    if (this.recording) {
      this.recordNote(midi, on, at);
      return;
    }
    if (!this.stepInput || !on) return;
    const now = at;
    // plusieurs touches presque ensemble = un accord, à la même position
    const chord = now - this.lastStep.at < 120;
    if (!chord) this.checkpoint();
    const start = chord ? this.lastStep.start : this.playhead;
    const n = this.addNote(midi, start, this.snap);
    if (!chord) {
      this.selected.clear();
      this.lastStep = { at: now, start };
      this.playhead = start + this.snap;
    }
    this.selected.add(n.id);
    this.lastStep.at = now;
    this.followPlayhead();
    this.syncUi();
  }

  private followPlayhead() {
    const x = this.xOf(this.playhead);
    if (x > this.W - 80) this.scrollX = this.playhead - (this.W - KB_W) / this.pxPerBeat + 4;
    if (x < KB_W + 20) this.scrollX = Math.max(0, this.playhead - 2);
  }

  // ---------------------------------------------------------------- écoute

  togglePlay() {
    if (this.playing) this.stop();
    else this.play();
  }

  private play(rec = false) {
    const spb = 60 / this.bpm;
    // enregistrement : depuis le début de la mesure, après une mesure de décompte
    const from = rec ? Math.floor(this.playhead / this.beatsPerBar + 1e-6) * this.beatsPerBar : this.playhead;
    const startBeat = rec ? from - this.beatsPerBar : from;
    // toutes les feuilles non coupées, chacune avec son son
    const events: { at: number; fn: () => void }[] = [];
    let end = 0;
    const out = this.deps.out;
    this.sheets.forEach((sh, i) => {
      if (sh.muted) return;
      const sound = sh.sound ?? undefined;
      const main = i === this.played;
      for (const n of sh.notes) {
        if (n.start < from - 1e-6) continue;
        end = Math.max(end, n.start + n.len);
        const vel = main ? (n.hand === 'R' ? 90 : 72) : Math.round((n.vel ?? 80) * 0.75);
        events.push({ at: n.start, fn: () => out.noteOn(n.midi, vel, n.len * spb * 0.97, !main, sound) });
      }
    });
    if (!rec && !events.length) {
      this.deps.toast('Aucune note à écouter après la tête de lecture.');
      return;
    }
    this.deps.out.unlock();
    if (rec) end = Infinity;
    // métronome : un clic par temps, plus fort sur le premier temps de la mesure (toujours pendant
    // un enregistrement, décompte compris ; on le prolonge alors de 10 minutes)
    if (this.metronome || rec) {
      const last = rec ? from + (600 / spb) : end;
      for (let k = Math.ceil(startBeat - 1e-6); k <= last; k++) {
        const accent = (((k % this.beatsPerBar) + this.beatsPerBar) % this.beatsPerBar) === 0;
        events.push({ at: k, fn: () => out.noteOn(accent ? 76 : 77, accent ? 110 : 75, 0.05, true, 'drums') });
      }
    }
    events.sort((a, b) => a.at - b.at);
    this.playing = { startBeat, t0: performance.now(), timers: [], end, events, next: 0 };
    if (rec) {
      this.checkpoint();
      this.recording = { from, held: new Map(), count: 0 };
    }
    this.schedule();
    this.syncUi();
  }

  /** Démarre ou arrête l'enregistrement en jouant */
  toggleRecord() {
    if (this.playing) {
      this.stop();
      return;
    }
    this.selected.clear();
    this.deps.toast('Une mesure de décompte, puis joue ! Espace pour arrêter.');
    this.play(true);
  }

  /** Temps musical actuel de la lecture (précis à la milliseconde) */
  /** Temps musical (en temps) d'un instant de performance.now : celui où le piano a envoyé la note */
  private nowBeat(at = performance.now()): number {
    const p = this.playing!;
    return p.startBeat + (at - p.t0) / 1000 / (60 / this.bpm) - 0.03 / (60 / this.bpm);
  }

  /** Touche jouée pendant l'enregistrement : la note s'écrit au relâchement, calée sur la grille */
  private recordNote(midi: number, on: boolean, at = performance.now()) {
    const rec = this.recording;
    if (!rec || !this.playing) return;
    const beat = this.nowBeat(at);
    if (on) {
      rec.held.set(midi, beat);
      return;
    }
    const t0 = rec.held.get(midi);
    if (t0 === undefined) return;
    rec.held.delete(midi);
    const start = this.snapBeat(t0);
    if (start < rec.from - 1e-6) return; // joué pendant le décompte
    const len = Math.max(this.snap, Math.round((beat - t0) / this.snap) * this.snap);
    // même touche déjà écrite au même endroit (deuxième passage) : on ne la double pas
    if (this.notes.some((n) => n.midi === midi && Math.abs(n.start - start) < 1e-6)) return;
    const n = this.addNote(midi, start, len);
    this.selected.add(n.id);
    rec.count++;
    this.dirty = true;
    this.syncUi();
  }

  /** Programme les événements des 300 prochaines millisecondes (appelé à chaque image) */
  private schedule() {
    const p = this.playing;
    if (!p) return;
    const spb = 60 / this.bpm;
    const elapsed = (performance.now() - p.t0) / 1000;
    while (p.next < p.events.length) {
      const e = p.events[p.next];
      const t = (e.at - p.startBeat) * spb + 0.03;
      if (t > elapsed + 0.3) break;
      p.timers.push(window.setTimeout(e.fn, Math.max(0, (t - elapsed) * 1000)));
      p.next++;
    }
    // on ne garde pas la trace des minuteries passées
    if (p.timers.length > 500) p.timers = p.timers.slice(-200);
  }

  stop() {
    if (!this.playing) return;
    this.playing.timers.forEach((t) => clearTimeout(t));
    const rec = this.recording;
    if (rec) {
      for (const midi of [...rec.held.keys()]) this.recordNote(midi, false);
      this.recording = null;
      this.deps.toast(rec.count ? `${rec.count} note${rec.count > 1 ? 's' : ''} enregistrée${rec.count > 1 ? 's' : ''} (Cmd+Z pour annuler).` : 'Aucune note jouée.');
      if (!rec.count) this.undoStack.pop();
    }
    this.playhead = rec ? rec.from : this.playing.startBeat;
    this.playing = null;
    this.deps.out.allOff();
    this.syncUi();
  }

  // ---------------------------------------------------------------- enregistrement

  private toSong(): Song | null {
    const title = $<HTMLInputElement>('ed-title').value.trim() || 'Mon morceau';
    const main = this.sheets[this.played];
    if (!main.notes.length) {
      this.deps.toast(`La feuille jouée au clavier (🎹 ${main.name}) est vide : ajoute-y des notes avant d’enregistrer.`);
      return null;
    }
    const spb = 60 / this.bpm;
    const notes: Note[] = main.notes
      .map((n) => ({ midi: n.midi, time: n.start * spb, dur: Math.max(0.05, n.len * spb * 0.97), hand: n.hand }))
      .sort((a, b) => a.time - b.time || a.midi - b.midi);
    // une chanson fournie avec l'app n'est jamais écrasée : on en fait une copie
    const keepId = this.source && this.source.source !== 'builtin';
    // feuilles d'accompagnement → pistes (temps recalés sur le tempo choisi)
    const acc = this.sheets.filter((_, i) => i !== this.played);
    const toB = (n: ENote, tr?: number): BackingNote => ({
      midi: n.midi,
      time: n.start * spb,
      dur: n.len * spb,
      ...(n.vel !== undefined ? { vel: n.vel } : {}),
      ...(tr !== undefined ? { tr } : {}),
    });
    let backing: BackingNote[] = [];
    let tracks: BackingTrack[] | undefined;
    if (acc.length === 1 && acc[0].untracked && acc[0].sound === null) backing = acc[0].notes.map((n) => toB(n));
    else if (acc.length) {
      tracks = acc.map((sh) => ({ name: sh.name, ...(sh.sound ? { sound: sh.sound } : {}) }));
      acc.forEach((sh, i) => backing.push(...sh.notes.map((n) => toB(n, i))));
    }
    backing.sort((a, b) => a.time - b.time);
    const chords = this.chordMarks.map((c) => ({ time: c.start * spb, name: c.name }));
    const sound = main.sound && main.sound !== 'drums' ? (main.sound as SoundId) : undefined;
    return {
      ...(this.source ?? {}),
      id: keepId ? this.source!.id : `edit-${Date.now()}`,
      title,
      subtitle: this.source?.source === 'builtin' ? `Ma version de « ${this.source.title} »` : this.source?.subtitle ?? 'Créé dans l’éditeur',
      level: estimateLevel(notes),
      bpm: this.bpm,
      beatsPerBar: this.beatsPerBar,
      notes,
      backing: backing.length ? backing : undefined,
      tracks: tracks?.length ? tracks : undefined,
      chords: chords.length ? chords : undefined,
      heard: this.heardMarks.length ? this.heardMarks.map((h) => ({ midi: h.midi, time: +(h.start * spb).toFixed(3), dur: +(h.len * spb).toFixed(3) })) : undefined,
      sound,
      partName: main.name !== 'Clavier' ? main.name : undefined,
      source: keepId ? this.source!.source : 'edit',
      createdAt: this.source?.createdAt ?? Date.now(),
    };
  }

  save(play: boolean) {
    const song = this.toSong();
    if (!song) return;
    this.stop();
    this.dirty = false;
    this.source = song;
    this.deps.onSave(song, play);
  }

  // ---------------------------------------------------------------- interface

  private syncUi() {
    document.querySelectorAll<HTMLButtonElement>('#ed-hand button').forEach((b) => b.classList.toggle('on', b.dataset.v === this.handMode));
    document.querySelectorAll<HTMLButtonElement>('#ed-tool button').forEach((b) => b.classList.toggle('on', b.dataset.v === this.tool));
    $<HTMLInputElement>('ed-step').checked = this.stepInput;
    $<HTMLInputElement>('ed-metro').checked = this.metronome;
    $<HTMLSelectElement>('ed-snap').value = String(this.snap);
    $('ed-play').textContent = this.playing && !this.recording ? '■ Arrêter' : '▶ Écouter';
    $('ed-rec').textContent = this.recording ? '■ Arrêter l’enregistrement' : '⏺ Enregistrer en jouant';
    $('ed-rec').classList.toggle('rec', !!this.recording);
    $<HTMLButtonElement>('ed-play').disabled = !!this.recording;
    const n = this.selected.size;
    for (const id of ['ed-sel-r', 'ed-sel-l', 'ed-sel-del', 'ed-sel-up', 'ed-sel-down', 'ed-sel-snap']) $<HTMLButtonElement>(id).disabled = !n;
    $('ed-sel-heard').classList.toggle('hidden', !this.heardMarks.length);
    $<HTMLButtonElement>('ed-sel-heard').disabled = n !== 1;
    $('ed-heard-wrap').classList.toggle('hidden', !this.heardMarks.length);
    $<HTMLInputElement>('ed-heard').checked = this.showHeard;
    // les mains n'ont de sens que sur la feuille jouée au clavier
    const mainSheet = this.cur === this.played;
    for (const id of ['ed-sel-r', 'ed-sel-l']) $(id).classList.toggle('hidden', !mainSheet);
    $('ed-hand').classList.toggle('hidden', !mainSheet);
    this.renderSheets();
    for (const id of ['ed-bar-dup', 'ed-bar-del']) $<HTMLButtonElement>(id).disabled = !this.barSel;
    const bs = this.barSel;
    $('ed-bar-label').textContent = bs ? (bs.to - bs.from > 1 ? `Mesures ${bs.from + 1} à ${bs.to} :` : `Mesure ${bs.from + 1} :`) : 'Mesures :';
    $<HTMLButtonElement>('ed-undo').disabled = !this.undoStack.length;
    $<HTMLButtonElement>('ed-redo').disabled = !this.redoStack.length;
    const end = this.notes.reduce((m, x) => Math.max(m, x.start + x.len), 0);
    const bars = Math.ceil(end / this.beatsPerBar);
    $('ed-status').textContent =
      `${this.sheets[this.cur].name} : ${this.notes.length} note${this.notes.length > 1 ? 's' : ''} · ${bars} mesure${bars > 1 ? 's' : ''}` +
      (n ? ` · ${n} sélectionnée${n > 1 ? 's' : ''}` : '') +
      (this.dirty ? ' · modifications non enregistrées' : '');
  }

  // ---------------------------------------------------------------- feuilles

  /** Couleur d'une note : mains (bleu / orange) sur la feuille jouée au clavier, sinon celle de la feuille */
  private colorOf(sheet: number, hand: Hand): { fill: string; edge: string } {
    if (sheet === this.played) return COLORS[hand];
    const c = SHEET_COLORS[(sheet + SHEET_COLORS.length - 1) % SHEET_COLORS.length];
    return { fill: c, edge: '#0b0e1d' };
  }

  /** Change de feuille affichée (ses notes sont recopiées : l'historique garde les anciennes) */
  private selectSheet(i: number) {
    if (i === this.cur || !this.sheets[i]) return;
    this.sheets[i].notes = this.sheets[i].notes.map((n) => ({ ...n }));
    this.cur = i;
    this.selected.clear();
    this.syncUi();
  }

  private addSheet() {
    this.checkpoint();
    const n = this.sheets.length + 1;
    this.sheets.push({ name: `Feuille ${n}`, sound: null, notes: [], muted: false });
    this.selectSheet(this.sheets.length - 1);
    this.deps.toast(`Feuille ${n} ajoutée : choisis son son, puis écris ou enregistre ses notes.`);
  }

  private deleteSheet() {
    if (this.sheets.length < 2) {
      this.deps.toast('Il faut garder au moins une feuille.');
      return;
    }
    const sh = this.sheets[this.cur];
    if (sh.notes.length && !confirm(`Supprimer la feuille « ${sh.name} » et ses ${sh.notes.length} notes ?`)) return;
    this.checkpoint();
    const i = this.cur;
    this.sheets.splice(i, 1);
    if (this.played === i) this.played = 0;
    else if (this.played > i) this.played--;
    this.cur = Math.min(i, this.sheets.length - 1);
    this.sheets[this.cur].notes = this.sheets[this.cur].notes.map((n) => ({ ...n }));
    this.selected.clear();
    this.syncUi();
  }

  private renameSheet(i = this.cur) {
    const sh = this.sheets[i];
    const name = prompt('Nom de la feuille :', sh.name)?.trim();
    if (!name || name === sh.name) return;
    this.checkpoint();
    sh.name = name.slice(0, 40);
    sh.untracked = false;
    this.syncUi();
  }

  /** Les notes de la feuille affichée seront jouées au clavier dans le jeu */
  private playSheetAtKeyboard() {
    if (this.cur === this.played) return;
    const sh = this.sheets[this.cur];
    if (sh.sound === 'drums') {
      this.deps.toast('Une feuille de batterie ne peut pas se jouer au clavier : choisis un autre son.');
      return;
    }
    this.checkpoint();
    // notes venues d'un accompagnement (toutes « main droite ») : mains réparties selon la hauteur
    if (sh.notes.every((n) => n.hand === 'R')) for (const n of sh.notes) n.hand = n.midi < 60 ? 'L' : 'R';
    sh.untracked = false;
    this.sheets[this.played].untracked = false;
    this.played = this.cur;
    this.deps.toast(`« ${sh.name} » sera jouée au clavier dans le jeu.`);
    this.syncUi();
  }

  private setSheetSound(v: string) {
    const sh = this.sheets[this.cur];
    const sound = (v || null) as TrackSound | null;
    if (sound === 'drums' && this.cur === this.played) {
      this.deps.toast('La feuille jouée au clavier ne peut pas être une batterie.');
      this.syncUi();
      return;
    }
    this.checkpoint();
    sh.sound = sound;
    sh.untracked = false;
    // un petit arpège pour entendre le son choisi
    const out = this.deps.out;
    out.unlock();
    [60, 64, 67, 72].forEach((m, k) => window.setTimeout(() => out.noteOn(sound === 'drums' ? [36, 38, 42, 49][k] : m, 85, 0.4, false, sound ?? undefined), k * 160));
    this.syncUi();
  }

  /** Onglets des feuilles et réglages de la feuille affichée */
  private renderSheets() {
    const bar = $('ed-sheets');
    bar.replaceChildren(
      ...this.sheets.map((sh, i) => {
        const b = document.createElement('button');
        b.className = 'ed-tab' + (i === this.cur ? ' on' : '') + (sh.muted ? ' muted' : '');
        b.dataset.i = String(i);
        b.title = 'Double-clic : renommer';
        const dot = document.createElement('span');
        dot.className = 'dot';
        dot.style.background = i === this.played ? 'linear-gradient(90deg,#4f9dff 50%,#ff9f43 50%)' : this.colorOf(i, 'R').fill;
        const label = document.createElement('span');
        label.textContent = `${i === this.played ? '🎹 ' : ''}${sh.name}`;
        const snd = document.createElement('span');
        snd.className = 'snd';
        snd.textContent = sh.sound === 'drums' ? 'Batterie' : sh.sound ? allSounds().find((x) => x.id === sh.sound)?.label ?? 'son supprimé' : 'son du jeu';
        const mute = document.createElement('span');
        mute.className = 'mute';
        mute.textContent = sh.muted ? '🔇' : '🔊';
        mute.title = sh.muted ? 'Réactiver à l’écoute' : 'Couper à l’écoute';
        mute.dataset.mute = String(i);
        b.append(dot, label, snd, mute);
        return b;
      }),
    );
    const sh = this.sheets[this.cur];
    $<HTMLSelectElement>('ed-sheet-sound').value = sh.sound ?? '';
    const drumsOpt = $<HTMLSelectElement>('ed-sheet-sound').querySelector<HTMLOptionElement>('option[value="drums"]');
    if (drumsOpt) drumsOpt.disabled = this.cur === this.played;
    $<HTMLButtonElement>('ed-sheet-play').disabled = this.cur === this.played;
    $('ed-sheet-play').textContent = this.cur === this.played ? '🎹 Jouée au clavier' : '🎹 Jouer celle-ci au clavier';
    $<HTMLButtonElement>('ed-sheet-del').disabled = this.sheets.length < 2;
  }

  /** Son de la feuille affichée, s'il a été créé dans l'éditeur de sons (pour le modifier) */
  currentSheetSound(): string | undefined {
    const s = this.active ? this.sheets[this.cur].sound : null;
    return s && s.startsWith('c:') ? s : undefined;
  }

  /** Liste des sons de la feuille (après la création d'un son) */
  refreshSounds() {
    const sel = $<HTMLSelectElement>('ed-sheet-sound');
    const list = allSounds();
    const groups = [...new Set(list.map((x) => x.group))];
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    sel.innerHTML =
      '<option value="">Son choisi dans le jeu</option>' +
      groups.map((g) => `<optgroup label="${esc(g)}">` + list.filter((x) => x.group === g).map((x) => `<option value="${x.id}">${esc(x.label)}</option>`).join('') + '</optgroup>').join('') +
      '<optgroup label="Percussions"><option value="drums">Batterie (notes = instruments de batterie)</option></optgroup>';
    if (this.active) this.syncUi();
  }

  private bindSheets() {
    const sel = $<HTMLSelectElement>('ed-sheet-sound');
    this.refreshSounds();
    sel.addEventListener('change', () => {
      this.setSheetSound(sel.value);
      sel.blur();
    });
    const tabs = $('ed-sheets');
    tabs.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const m = t.closest<HTMLElement>('[data-mute]');
      if (m) {
        const sh = this.sheets[Number(m.dataset.mute)];
        sh.muted = !sh.muted;
        this.syncUi();
        return;
      }
      const b = t.closest<HTMLElement>('.ed-tab');
      if (b) this.selectSheet(Number(b.dataset.i));
      (document.activeElement as HTMLElement | null)?.blur();
    });
    tabs.addEventListener('dblclick', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('.ed-tab');
      if (b && !(e.target as HTMLElement).closest('[data-mute]')) this.renameSheet(Number(b.dataset.i));
    });
    $('ed-sheet-add').addEventListener('click', () => this.addSheet());
    $('ed-sheet-del').addEventListener('click', () => this.deleteSheet());
    $('ed-sheet-play').addEventListener('click', () => this.playSheetAtKeyboard());
    $('ed-sheet-rename').addEventListener('click', () => this.renameSheet());
    for (const id of ['ed-sheet-add', 'ed-sheet-del', 'ed-sheet-play', 'ed-sheet-rename']) $(id).addEventListener('mouseup', () => $(id).blur());
  }

  private bindUi() {
    const c = this.canvas;
    document.querySelectorAll<HTMLButtonElement>('#ed-hand button').forEach((b) =>
      b.addEventListener('click', () => { this.handMode = b.dataset.v as HandMode; this.syncUi(); }),
    );
    document.querySelectorAll<HTMLButtonElement>('#ed-tool button').forEach((b) =>
      b.addEventListener('click', () => { this.tool = b.dataset.v as Tool; this.syncUi(); }),
    );
    $<HTMLInputElement>('ed-step').addEventListener('change', (e) => {
      this.stepInput = (e.target as HTMLInputElement).checked;
      if (this.stepInput) this.deps.toast('Joue sur le piano : les notes s’écrivent à la tête de lecture (ligne jaune).');
      this.syncUi();
    });
    $<HTMLSelectElement>('ed-snap').addEventListener('change', (e) => { this.snap = Number((e.target as HTMLSelectElement).value); this.syncUi(); });
    $<HTMLInputElement>('ed-bpm').addEventListener('change', (e) => {
      const v = Math.round(Number((e.target as HTMLInputElement).value));
      if (v >= 30 && v <= 240) { this.bpm = v; this.dirty = true; this.syncUi(); }
      else (e.target as HTMLInputElement).value = String(this.bpm);
    });
    $<HTMLSelectElement>('ed-meter').addEventListener('change', (e) => { this.beatsPerBar = Number((e.target as HTMLSelectElement).value); this.dirty = true; this.syncUi(); });
    $<HTMLInputElement>('ed-title').addEventListener('input', () => { this.dirty = true; this.syncUi(); });
    $('ed-play').addEventListener('click', () => this.togglePlay());
    $('ed-rec').addEventListener('click', () => this.toggleRecord());
    this.bindSheets();
    $<HTMLInputElement>('ed-metro').addEventListener('change', (e) => { this.metronome = (e.target as HTMLInputElement).checked; this.syncUi(); });
    $('ed-undo').addEventListener('click', () => this.undo());
    $('ed-redo').addEventListener('click', () => this.redo());
    $('ed-sel-r').addEventListener('click', () => this.setSelectionHand('R'));
    $('ed-sel-l').addEventListener('click', () => this.setSelectionHand('L'));
    $('ed-sel-del').addEventListener('click', () => this.deleteSelected());
    $('ed-sel-up').addEventListener('click', () => this.nudge(0, 12));
    $('ed-sel-down').addEventListener('click', () => this.nudge(0, -12));
    $('ed-sel-heard').addEventListener('click', () => this.heardAlt(1));
    $<HTMLInputElement>('ed-heard').addEventListener('change', (e) => { this.showHeard = (e.target as HTMLInputElement).checked; (e.target as HTMLInputElement).blur(); this.syncUi(); });
    $('ed-sel-snap').addEventListener('click', () => this.quantizeSelected());
    $('ed-bar-ins').addEventListener('click', () => this.insertBar());
    $('ed-bar-dup').addEventListener('click', () => this.duplicateBars());
    $('ed-bar-del').addEventListener('click', () => this.deleteBars());
    $('ed-zoom-in').addEventListener('click', () => this.zoom(1.25));
    $('ed-zoom-out').addEventListener('click', () => this.zoom(0.8));
    $('ed-save').addEventListener('click', () => this.save(false));
    $('ed-save-play').addEventListener('click', () => this.save(true));
    // les boutons ne gardent pas le focus (sinon Espace les déclencherait)
    document.querySelectorAll<HTMLElement>('#editor .ed-bar button, #editor .ed-bar select').forEach((el) =>
      el.addEventListener('mouseup', () => el.blur()),
    );

    c.addEventListener('pointerdown', (e) => this.onDown(e));
    c.addEventListener('pointermove', (e) => this.onMove(e));
    c.addEventListener('pointerup', (e) => this.onUp(e));
    c.addEventListener('pointerleave', () => { this.hover = null; });
    c.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const r = c.getBoundingClientRect();
      const hit = this.noteAt(e.clientX - r.left, e.clientY - r.top);
      if (!hit) return;
      this.checkpoint();
      this.notes = this.notes.filter((n) => n !== hit.note);
      this.selected.delete(hit.note.id);
      this.syncUi();
    });
    c.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  private zoom(f: number, anchorX = KB_W + (this.W - KB_W) / 2) {
    const b = this.beatAt(anchorX);
    this.pxPerBeat = Math.max(12, Math.min(320, this.pxPerBeat * f));
    this.scrollX = b - (anchorX - KB_W) / this.pxPerBeat;
    this.clampScroll();
  }

  private onWheel(e: WheelEvent) {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      // pincement du pavé tactile ou Ctrl + molette : zoom
      const r = this.canvas.getBoundingClientRect();
      this.zoom(Math.exp(-e.deltaY * 0.01), e.clientX - r.left);
      return;
    }
    const dx = e.shiftKey ? e.deltaY : e.deltaX;
    const dy = e.shiftKey ? 0 : e.deltaY;
    this.scrollX += dx / this.pxPerBeat;
    this.scrollY += dy;
    this.clampScroll();
  }

  private pos(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private onDown(e: PointerEvent) {
    if (e.button !== 0) return;
    const { x, y } = this.pos(e);
    this.canvas.setPointerCapture(e.pointerId);
    if (y < RULER_H && x >= KB_W) {
      this.playhead = this.snapBeat(this.beatAt(x));
      this.drag = { kind: 'ruler', bar: Math.max(0, Math.floor(this.beatAt(x) / this.beatsPerBar)), moved: false, x0: x };
      this.barSel = null;
      this.syncUi();
      return;
    }
    if (x < KB_W) {
      // clavier de gauche : écouter la note
      this.preview(this.midiAt(y));
      return;
    }
    const hit = this.noteAt(x, y);
    if (hit) {
      if (e.shiftKey) {
        if (this.selected.has(hit.note.id)) this.selected.delete(hit.note.id);
        else this.selected.add(hit.note.id);
      } else if (!this.selected.has(hit.note.id)) {
        this.selected.clear();
        this.selected.add(hit.note.id);
      }
      this.checkpoint();
      if (hit.edge) {
        this.drag = { kind: 'resize', x0: x, orig: new Map(this.selectedNotes().map((n) => [n.id, n.len])) };
      } else {
        this.preview(hit.note.midi);
        this.drag = {
          kind: 'move', x0: x, y0: y, lead: hit.note, lastMidi: hit.note.midi,
          orig: new Map(this.selectedNotes().map((n) => [n.id, { start: n.start, midi: n.midi }])),
        };
      }
      this.syncUi();
      return;
    }
    if (this.tool === 'pencil' && !e.shiftKey) {
      // crayon : nouvelle note, que l'on peut allonger en glissant
      const midi = this.midiAt(y);
      if (midi < LO || midi > HI) return;
      this.checkpoint();
      const n = this.addNote(midi, this.floorSnap(this.beatAt(x)), this.lastLen);
      this.selected.clear();
      this.selected.add(n.id);
      this.preview(midi);
      this.drag = { kind: 'resize', x0: this.xOf(n.start + n.len), orig: new Map([[n.id, n.len]]) };
      this.syncUi();
      return;
    }
    // sélection par cadre
    const base = e.shiftKey ? new Set(this.selected) : new Set<number>();
    if (!e.shiftKey) this.selected.clear();
    this.drag = { kind: 'band', x0: x, y0: y, x1: x, y1: y, base };
    this.syncUi();
  }

  private onMove(e: PointerEvent) {
    const { x, y } = this.pos(e);
    const d = this.drag;
    if (!d) {
      const hit = x >= KB_W && y >= RULER_H ? this.noteAt(x, y) : null;
      this.canvas.style.cursor = y < RULER_H ? 'col-resize' : x < KB_W ? 'pointer' : hit ? (hit.edge ? 'ew-resize' : 'grab') : this.tool === 'pencil' ? 'crosshair' : 'default';
      this.hover = !hit && this.tool === 'pencil' && x >= KB_W && y >= RULER_H ? { beat: this.floorSnap(this.beatAt(x)), midi: this.midiAt(y) } : null;
      return;
    }
    if (d.kind === 'ruler') {
      this.playhead = this.snapBeat(this.beatAt(x));
      // glisser sur la règle : sélection de mesures entières
      const bar = Math.max(0, Math.floor(this.beatAt(x) / this.beatsPerBar));
      // un petit glissement suffit (même à l'intérieur d'une seule mesure)
      if (bar !== d.bar || d.moved || Math.abs(x - d.x0) > 6) {
        d.moved = true;
        this.barSel = { from: Math.min(bar, d.bar), to: Math.max(bar, d.bar) + 1 };
        this.selectBars();
      }
    } else if (d.kind === 'move') {
      const dBeat = Math.round((x - d.x0) / this.pxPerBeat / this.snap) * this.snap;
      const dMidi = Math.round(-(y - d.y0) / this.rowH);
      const orig = [...d.orig.values()];
      const minStart = Math.min(...orig.map((o) => o.start));
      const okBeat = Math.max(dBeat, -minStart);
      const okMidi = Math.max(LO - Math.min(...orig.map((o) => o.midi)), Math.min(HI - Math.max(...orig.map((o) => o.midi)), dMidi));
      for (const n of this.selectedNotes()) {
        const o = d.orig.get(n.id);
        if (!o) continue;
        n.start = Math.round((o.start + okBeat) * 1000) / 1000;
        n.midi = o.midi + okMidi;
      }
      if (d.lead.midi !== d.lastMidi) {
        d.lastMidi = d.lead.midi;
        this.preview(d.lead.midi);
      }
    } else if (d.kind === 'resize') {
      const dBeat = Math.round((x - d.x0) / this.pxPerBeat / this.snap) * this.snap;
      for (const n of this.selectedNotes()) {
        const o = d.orig.get(n.id);
        if (o !== undefined) n.len = Math.max(this.snap / 2, Math.round((o + dBeat) * 1000) / 1000);
      }
    } else if (d.kind === 'band') {
      d.x1 = x;
      d.y1 = y;
      const b0 = this.beatAt(Math.min(d.x0, x));
      const b1 = this.beatAt(Math.max(d.x0, x));
      const m0 = this.midiAt(Math.max(d.y0, y));
      const m1 = this.midiAt(Math.min(d.y0, y));
      this.selected = new Set(d.base);
      for (const n of this.notes) if (n.start < b1 && n.start + n.len > b0 && n.midi >= m0 && n.midi <= m1) this.selected.add(n.id);
    }
  }

  private onUp(e: PointerEvent) {
    const d = this.drag;
    this.drag = null;
    try { this.canvas.releasePointerCapture(e.pointerId); } catch { /* déjà relâché */ }
    if (!d) return;
    if (d.kind === 'ruler' && d.moved) this.playhead = (this.barSel?.from ?? 0) * this.beatsPerBar;
    if (d.kind === 'resize' || d.kind === 'move') {
      // rien n'a bougé : on retire l'étape d'annulation inutile
      if (this.sameAs(this.undoStack[this.undoStack.length - 1])) this.undoStack.pop();
      if (d.kind === 'resize') {
        const sel = this.selectedNotes();
        if (sel.length === 1) this.lastLen = sel[0].len; // la prochaine note aura cette durée
      }
    }
    this.syncUi();
  }

  private onKey(e: KeyboardEvent) {
    if (!this.active) return;
    const t = e.target as HTMLElement;
    if (t && (t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'checkbox' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) this.redo(); else this.undo(); return; }
    if (mod && k === 'y') { e.preventDefault(); this.redo(); return; }
    if (mod && k === 'a') { e.preventDefault(); this.selected = new Set(this.notes.map((n) => n.id)); this.syncUi(); return; }
    if (mod && k === 'c') { e.preventDefault(); this.copy(); return; }
    if (mod && k === 'v') { e.preventDefault(); this.paste(); return; }
    if (mod && k === 'd') { e.preventDefault(); this.duplicate(); return; }
    if (mod) return;
    switch (e.key) {
      case ' ': e.preventDefault(); this.togglePlay(); break;
      case 'Delete': case 'Backspace': e.preventDefault(); this.deleteSelected(); break;
      case 'Escape': this.selected.clear(); this.barSel = null; this.syncUi(); break;
      case 'ArrowLeft': case 'ArrowRight': {
        e.preventDefault();
        const dir = e.key === 'ArrowLeft' ? -1 : 1;
        if (this.selected.size) this.nudge(dir * this.snap, 0);
        else { this.playhead = Math.max(0, this.playhead + dir * this.snap); this.followPlayhead(); }
        break;
      }
      case 'h': case 'H': e.preventDefault(); this.heardAlt(e.shiftKey ? -1 : 1); break;
      case 'ArrowUp': case 'ArrowDown':
        e.preventDefault();
        this.nudge(0, (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 12 : 1));
        break;
    }
  }

  // ---------------------------------------------------------------- dessin

  private loop = () => {
    if (!this.active) return;
    this.raf = requestAnimationFrame(this.loop);
    if (this.playing) {
      const spb = 60 / this.bpm;
      this.schedule();
      this.playhead = this.playing.startBeat + (performance.now() - this.playing.t0) / 1000 / spb;
      this.followPlayhead();
      if (this.playhead > this.playing.end + 0.5) this.stop();
    }
    this.draw();
  };

  private draw() {
    const c = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const W = this.W;
    const H = this.H;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
      this.clampScroll();
    }
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#10142a';
    ctx.fillRect(0, 0, W, H);

    // lignes des notes (touches noires plus sombres, séparation à chaque Do)
    const top = Math.max(LO, this.midiAt(H));
    const bottom = Math.min(HI, this.midiAt(RULER_H));
    for (let m = top; m <= bottom; m++) {
      const y = this.yOf(m);
      ctx.fillStyle = isBlack(m) ? '#0c1022' : m === 60 ? '#1b2346' : '#151a33';
      ctx.fillRect(KB_W, y, W - KB_W, this.rowH);
      if (m % 12 === 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(KB_W, y + this.rowH - 1, W - KB_W, 1);
      }
    }

    // grille : subdivisions, temps, mesures
    const b0 = Math.floor(this.scrollX / this.snap) * this.snap;
    const b1 = this.beatAt(W);
    for (let b = b0; b <= b1; b = Math.round((b + this.snap) * 1000) / 1000) {
      const x = Math.round(this.xOf(b)) + 0.5;
      if (x < KB_W) continue;
      const bar = Math.abs(b / this.beatsPerBar - Math.round(b / this.beatsPerBar)) < 1e-6;
      const beat = Math.abs(b - Math.round(b)) < 1e-6;
      ctx.strokeStyle = bar ? 'rgba(255,255,255,0.28)' : beat ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.04)';
      ctx.beginPath();
      ctx.moveTo(x, RULER_H);
      ctx.lineTo(x, H);
      ctx.stroke();
    }

    // mesures sélectionnées dans la règle
    if (this.barSel) {
      const x0 = Math.max(KB_W, this.xOf(this.barSel.from * this.beatsPerBar));
      const x1 = Math.min(W, this.xOf(this.barSel.to * this.beatsPerBar));
      if (x1 > x0) {
        ctx.fillStyle = 'rgba(108,124,255,0.10)';
        ctx.fillRect(x0, RULER_H, x1 - x0, H - RULER_H);
      }
    }

    // note fantôme sous le crayon
    if (this.hover && !this.drag && this.hover.midi >= LO && this.hover.midi <= HI) {
      const x0 = this.xOf(this.hover.beat);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(x0, this.yOf(this.hover.midi) + 1, this.lastLen * this.pxPerBeat, this.rowH - 2);
    }

    // les autres feuilles, en transparence (dans leur couleur) : pour écrire dans le contexte
    this.sheets.forEach((sh, i) => {
      if (i === this.cur) return;
      ctx.globalAlpha = sh.muted ? 0.1 : 0.25;
      for (const b of sh.notes) {
        const x0 = this.xOf(b.start);
        const w = b.len * this.pxPerBeat;
        if (x0 + w < KB_W || x0 > W) continue;
        const y = this.yOf(b.midi);
        if (y + this.rowH < RULER_H || y > H) continue;
        ctx.fillStyle = this.colorOf(i, b.hand).fill;
        ctx.fillRect(Math.max(KB_W, x0), y + 2, Math.max(2, w - 1), this.rowH - 4);
      }
      ctx.globalAlpha = 1;
    });

    // notes entendues à la conversion : contours discrets, pour repérer la bonne note
    if (this.showHeard && this.heardMarks.length) {
      ctx.strokeStyle = 'rgba(170,180,220,0.55)';
      ctx.lineWidth = 1;
      for (const h of this.heardMarks) {
        const x0 = this.xOf(h.start);
        const w = h.len * this.pxPerBeat;
        if (x0 + w < KB_W || x0 > W) continue;
        const y = this.yOf(h.midi);
        if (y + this.rowH < RULER_H || y > H) continue;
        ctx.strokeRect(Math.max(KB_W, x0) + 0.5, y + 2.5, Math.max(3, w - 1), this.rowH - 5);
      }
    }

    // notes
    ctx.font = `600 ${Math.min(11, this.rowH - 3)}px system-ui, sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    for (const n of this.notes) {
      const x0 = this.xOf(n.start);
      const w = n.len * this.pxPerBeat;
      if (x0 + w < KB_W || x0 > W) continue;
      const y = this.yOf(n.midi);
      if (y + this.rowH < RULER_H || y > H) continue;
      const sel = this.selected.has(n.id);
      const col = this.colorOf(this.cur, n.hand);
      ctx.fillStyle = col.fill;
      ctx.globalAlpha = sel ? 1 : 0.85;
      roundRect(ctx, x0 + 0.5, y + 1, Math.max(3, w - 1), this.rowH - 2, 3);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = sel ? 2 : 1;
      ctx.strokeStyle = sel ? '#ffffff' : col.edge;
      ctx.stroke();
      if (w > 26) {
        ctx.fillStyle = '#0b0e1d';
        ctx.fillText(frName(n.midi), x0 + 4, y + this.rowH / 2 + 0.5);
      }
    }

    // cadre de sélection
    const d = this.drag;
    if (d && d.kind === 'band') {
      ctx.fillStyle = 'rgba(108,124,255,0.15)';
      ctx.strokeStyle = '#6c7cff';
      ctx.lineWidth = 1;
      ctx.fillRect(Math.min(d.x0, d.x1), Math.min(d.y0, d.y1), Math.abs(d.x1 - d.x0), Math.abs(d.y1 - d.y0));
      ctx.strokeRect(Math.min(d.x0, d.x1) + 0.5, Math.min(d.y0, d.y1) + 0.5, Math.abs(d.x1 - d.x0), Math.abs(d.y1 - d.y0));
    }

    // clavier de gauche
    for (let m = top; m <= bottom; m++) {
      const y = this.yOf(m);
      ctx.fillStyle = isBlack(m) ? '#1b1e2e' : '#eef0fa';
      ctx.fillRect(0, y, KB_W - 2, this.rowH - (isBlack(m) ? 0 : 1));
      if (!isBlack(m)) {
        ctx.fillStyle = m === 60 ? '#2563c9' : '#5b6185';
        ctx.font = `${m % 12 === 0 ? 700 : 500} ${Math.min(10, this.rowH - 4)}px system-ui, sans-serif`;
        ctx.fillText(m % 12 === 0 ? `${frName(m)}${octave(m)}` : frName(m), 6, y + this.rowH / 2);
      }
    }

    // règle des mesures
    ctx.fillStyle = '#1d2342';
    ctx.fillRect(0, 0, W, RULER_H);
    ctx.fillStyle = '#9aa1c7';
    ctx.font = '600 11px system-ui, sans-serif';
    for (let bar = Math.floor(this.scrollX / this.beatsPerBar); bar * this.beatsPerBar <= b1; bar++) {
      const x = this.xOf(bar * this.beatsPerBar);
      if (x < KB_W - 1) continue;
      ctx.fillRect(Math.round(x), 0, 1, RULER_H);
      ctx.fillText(String(bar + 1), x + 4, 10);
    }
    if (this.barSel) {
      const x0 = Math.max(KB_W, this.xOf(this.barSel.from * this.beatsPerBar));
      const x1 = Math.min(W, this.xOf(this.barSel.to * this.beatsPerBar));
      if (x1 > x0) {
        ctx.fillStyle = 'rgba(108,124,255,0.55)';
        ctx.fillRect(x0, 0, x1 - x0, 18);
        ctx.fillStyle = '#ffffff';
        for (let bar = this.barSel.from; bar < this.barSel.to; bar++) {
          const x = this.xOf(bar * this.beatsPerBar);
          if (x >= KB_W - 1 && x < W) ctx.fillText(String(bar + 1), x + 4, 10);
        }
      }
    }
    ctx.fillStyle = '#9aa1c7';
    ctx.fillText('Mesure', 8, 10);
    // accords du morceau
    if (this.chordMarks.length) {
      ctx.fillText('Accord', 8, 29);
      ctx.font = '700 11px system-ui, sans-serif';
      for (let i = 0; i < this.chordMarks.length; i++) {
        const c = this.chordMarks[i];
        const x = this.xOf(c.start);
        const xEnd = i + 1 < this.chordMarks.length ? this.xOf(this.chordMarks[i + 1].start) : W;
        if (xEnd < KB_W || x > W) continue;
        const x0 = Math.max(KB_W + 2, x + 2);
        ctx.fillStyle = 'rgba(255,211,77,0.14)';
        roundRect(ctx, x0, 20, Math.max(4, Math.min(xEnd, W) - x0 - 3), 17, 4);
        ctx.fill();
        if (xEnd - x0 > 18) {
          ctx.fillStyle = '#ffd34d';
          ctx.fillText(c.name, x0 + 4, 29);
        }
      }
      ctx.font = '600 11px system-ui, sans-serif';
    }

    // décompte de l'enregistrement : temps restants en grand
    if (this.recording && this.playing) {
      const left = this.recording.from - this.nowBeat();
      if (left > 0) {
        ctx.fillStyle = 'rgba(255,93,115,0.9)';
        ctx.font = '800 72px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(Math.ceil(left)), KB_W + (W - KB_W) / 2, RULER_H + (H - RULER_H) / 2);
        ctx.textAlign = 'left';
      }
    }

    // tête de lecture
    const px = this.xOf(this.playhead);
    if (px >= KB_W) {
      ctx.fillStyle = this.recording ? '#ff5d73' : '#ffd34d';
      ctx.fillRect(Math.round(px) - 1, 0, 2, H);
      ctx.beginPath();
      ctx.moveTo(px - 6, 0);
      ctx.lineTo(px + 6, 0);
      ctx.lineTo(px, 8);
      ctx.fill();
    }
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
