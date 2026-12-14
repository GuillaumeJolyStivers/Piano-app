/**
 * Piano libre : jouer sans partition. Clavier complet à l'écran (touches allumées), notes qui montent
 * pendant qu'on joue, son au choix, nom des notes et de l'accord joué, pédale de sustain (piano ou barre
 * d'espace), métronome, et enregistrement à ouvrir dans l'éditeur.
 * Entrées : piano MIDI, souris ou doigt sur le clavier affiché, clavier d'ordinateur (A W S E D F…,
 * Z / X pour changer d'octave).
 */
import type { InputManager } from './input';
import type { AppOutput } from './output';
import { frName, isBlack } from './notes';
import type { SoundId, Synth } from './synth';
import type { Note, Song } from './types';

export interface FreeDeps {
  synth: Synth;
  input: InputManager;
  out: AppOutput;
  /** Sons proposés (même liste que dans le jeu) */
  soundOptions: () => string;
  defaultSound: () => SoundId;
  /** Son de l'app rendu au jeu en sortant */
  restoreSound: () => void;
  openInEditor: (song: Song) => void;
  onClose: () => void;
  toast: (m: string) => void;
}

const LO = 21;
const HI = 108;
const SPEED = 110; // px par seconde (notes qui montent)
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

interface Trail {
  midi: number;
  start: number;
  end: number | null;
  vel: number;
}

/** Nom d'accord (français) d'un ensemble de notes, ou '' */
export function chordName(midis: number[]): string {
  const pcs = [...new Set(midis.map((m) => ((m % 12) + 12) % 12))];
  if (pcs.length < 2) return '';
  const bass = ((Math.min(...midis) % 12) + 12) % 12;
  const SHAPES: [number[], string][] = [
    [[0, 4, 7], ''], [[0, 3, 7], 'm'], [[0, 3, 6], 'dim'], [[0, 4, 8], 'aug'], [[0, 2, 7], 'sus2'], [[0, 5, 7], 'sus4'],
    [[0, 4, 7, 10], '7'], [[0, 4, 7, 11], 'maj7'], [[0, 3, 7, 10], 'm7'], [[0, 3, 6, 9], 'dim7'], [[0, 3, 6, 10], 'm7♭5'],
    [[0, 4, 7, 9], '6'], [[0, 3, 7, 9], 'm6'], [[0, 4, 7, 2], 'add9'], [[0, 4, 10], '7'], [[0, 3, 10], 'm7'], [[0, 7], '5'],
  ];
  let best = '';
  let bestScore = -1;
  for (let root = 0; root < 12; root++) {
    const rel = new Set(pcs.map((p) => (p - root + 12) % 12));
    for (const [shape, q] of SHAPES) {
      if (shape.length !== rel.size || !shape.every((x) => rel.has(x))) continue;
      const score = shape.length * 2 + (root === bass ? 1 : 0);
      if (score > bestScore) {
        bestScore = score;
        const mm = q === 'm' ? ' mineur' : q === '' ? ' majeur' : q === '5' ? ' (quinte)' : ` ${q}`;
        best = `${frName(root)}${mm}${root !== bass ? ` / ${frName(bass)}` : ''}`;
      }
    }
  }
  return best;
}

export class FreePlay {
  private canvas = $<HTMLCanvasElement>('free-canvas');
  private active = false;
  private held = new Map<number, number>(); // note → vélocité (touches enfoncées)
  private sustained = new Set<number>(); // relâchées pendant la pédale
  private pedal = false;
  private trails: Trail[] = [];
  private raf = 0;
  private unsub: (() => void)[] = [];
  private pointer = new Map<number, number>(); // pointeur → note
  private rec: { t0: number; notes: Note[]; open: Map<number, { time: number; vel: number }> } | null = null;
  private lastRec: Note[] = [];
  private metro: number | null = null;
  private sound: SoundId = 'grand';
  private recent: number[] = [];

  constructor(private deps: FreeDeps) {
    this.bind();
  }

  open() {
    this.active = true;
    const sel = $<HTMLSelectElement>('free-sound');
    sel.innerHTML = this.deps.soundOptions();
    this.sound = this.deps.defaultSound();
    sel.value = this.sound;
    this.deps.synth.setSound(this.sound);
    this.deps.synth.unlock();
    this.unsub.push(this.deps.input.onNote((m, on, v, at) => (on ? this.down(m, v, at) : this.up(m, at))));
    this.unsub.push(this.deps.input.onControl((cc, v) => cc === 64 && this.setPedal(v >= 64)));
    this.trails = [];
    this.lastRec = [];
    this.syncUi();
    this.loop();
  }

  close() {
    this.active = false;
    cancelAnimationFrame(this.raf);
    this.unsub.splice(0).forEach((f) => f());
    this.stopMetro();
    if (this.rec) this.toggleRec();
    this.held.clear();
    this.sustained.clear();
    this.pedal = false;
    this.deps.synth.allOff();
    this.deps.restoreSound();
  }

  // ---------------------------------------------------------------- notes

  private appSound() {
    return $<HTMLInputElement>('free-appsound').checked;
  }

  /** Touches à garder allumées un instant : une note très brève (frappée et relâchée entre deux images) doit se voir */
  private flash = new Map<number, number>();

  private down(midi: number, vel: number, at = performance.now()) {
    if (!this.active) return;
    this.flash.set(midi, at / 1000 + 0.25);
    if (this.held.has(midi) || this.sustained.has(midi)) this.stopVoice(midi);
    this.sustained.delete(midi);
    this.held.set(midi, vel);
    if (this.appSound()) this.deps.synth.noteOn(midi, vel);
    const now = at / 1000;
    this.trails.push({ midi, start: now, end: null, vel });
    this.recent = [...this.recent.filter((m) => m !== midi), midi].slice(-8);
    if (this.rec) this.rec.open.set(midi, { time: now - this.rec.t0, vel });
    this.updateChord();
  }

  private up(midi: number, at = performance.now()) {
    if (!this.active || !this.held.has(midi)) return;
    this.held.delete(midi);
    const now = at / 1000;
    for (const t of this.trails) if (t.midi === midi && t.end === null) t.end = now;
    if (this.rec) {
      const o = this.rec.open.get(midi);
      if (o) {
        this.rec.notes.push({ midi, time: o.time, dur: Math.max(0.05, now - this.rec.t0 - o.time), hand: midi >= 60 ? 'R' : 'L' });
        this.rec.open.delete(midi);
      }
    }
    if (this.pedal) this.sustained.add(midi);
    else this.stopVoice(midi);
    this.updateChord();
  }

  private stopVoice(midi: number) {
    this.deps.synth.noteOff(midi);
  }

  private setPedal(on: boolean) {
    if (on === this.pedal) return;
    this.pedal = on;
    if (!on) {
      for (const m of this.sustained) if (!this.held.has(m)) this.stopVoice(m);
      this.sustained.clear();
    }
    $('free-pedal').classList.toggle('on', on);
  }

  private updateChord() {
    const notes = [...this.held.keys()].sort((a, b) => a - b);
    $('free-notes').textContent = notes.length ? notes.map((m) => `${frName(m)}${Math.floor(m / 12) - 1}`).join(' · ') : 'Joue quelques notes…';
    $('free-chord').textContent = chordName(notes);
  }

  // ---------------------------------------------------------------- enregistrement, métronome

  private toggleRec() {
    const btn = $('free-rec');
    if (!this.rec) {
      this.rec = { t0: performance.now() / 1000, notes: [], open: new Map() };
      btn.textContent = '■ Arrêter l’enregistrement';
      btn.classList.add('on');
      $('free-edit').classList.add('hidden');
      return;
    }
    const now = performance.now() / 1000;
    for (const [midi, o] of this.rec.open) this.rec.notes.push({ midi, time: o.time, dur: Math.max(0.05, now - this.rec.t0 - o.time), hand: midi >= 60 ? 'R' : 'L' });
    const notes = this.rec.notes.sort((a, b) => a.time - b.time);
    this.rec = null;
    btn.textContent = '⏺ Enregistrer';
    btn.classList.remove('on');
    if (!notes.length) {
      this.deps.toast('Rien n’a été joué pendant l’enregistrement.');
      return;
    }
    const t0 = Math.max(0, notes[0].time - 0.5);
    this.lastRec = notes.map((n) => ({ ...n, time: n.time - t0 }));
    $('free-edit').classList.remove('hidden');
    this.deps.toast(`${notes.length} notes enregistrées : « Ouvrir dans l’éditeur » pour les retoucher et les garder.`);
  }

  private bpm() {
    return Math.max(30, Math.min(240, +$<HTMLInputElement>('free-bpm').value || 90));
  }

  private startMetro() {
    this.stopMetro();
    let k = 0;
    const tick = () => {
      this.deps.out.noteOn(k % 4 === 0 ? 76 : 77, k % 4 === 0 ? 110 : 75, 0.05, true, 'drums');
      k++;
    };
    tick();
    this.metro = window.setInterval(tick, 60000 / this.bpm());
  }

  private stopMetro() {
    if (this.metro !== null) clearInterval(this.metro);
    this.metro = null;
  }

  // ---------------------------------------------------------------- interface

  private bind() {
    $('free-back').addEventListener('click', () => this.deps.onClose());
    $<HTMLSelectElement>('free-sound').addEventListener('change', (e) => {
      const sel = e.target as HTMLSelectElement;
      this.sound = sel.value as SoundId;
      this.deps.synth.setSound(this.sound);
      this.deps.synth.unlock();
      sel.blur();
    });
    $('free-rec').addEventListener('click', () => this.toggleRec());
    $('free-edit').addEventListener('click', () => {
      if (!this.lastRec.length) return;
      const d = new Date();
      this.deps.openInEditor({
        id: `free-${Date.now()}`,
        title: `Improvisation du ${d.toLocaleDateString('fr-FR')} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`,
        subtitle: 'Joué au piano libre',
        level: 1,
        bpm: this.bpm(),
        beatsPerBar: 4,
        notes: this.lastRec,
        source: 'edit',
        createdAt: Date.now(),
      } as Song);
    });
    $<HTMLInputElement>('free-metro').addEventListener('change', (e) => ((e.target as HTMLInputElement).checked ? this.startMetro() : this.stopMetro()));
    $<HTMLInputElement>('free-bpm').addEventListener('change', () => this.metro !== null && this.startMetro());
    $('free-clear').addEventListener('click', () => (this.trails = []));
    // barre d'espace = pédale de sustain (capturée avant les boutons : elle ne les déclenche pas)
    const typing = (e: KeyboardEvent) => !!(e.target as HTMLElement)?.closest?.('input:not([type=checkbox]),select,textarea');
    window.addEventListener('keydown', (e) => {
      if (!this.active || e.code !== 'Space' || typing(e)) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) this.setPedal(true);
    }, true);
    window.addEventListener('keyup', (e) => {
      if (!this.active || e.code !== 'Space' || typing(e)) return;
      e.preventDefault();
      e.stopPropagation();
      this.setPedal(false);
    }, true);
    // souris, doigt : jouer sur le clavier affiché (glisser pour changer de note)
    const c = this.canvas;
    const at = (e: PointerEvent) => this.keyAt(e.offsetX, e.offsetY);
    c.addEventListener('pointerdown', (e) => {
      const m = at(e);
      if (m === null) return;
      c.setPointerCapture(e.pointerId);
      this.pointer.set(e.pointerId, m);
      this.down(m, 90);
    });
    c.addEventListener('pointermove', (e) => {
      const old = this.pointer.get(e.pointerId);
      if (old === undefined) return;
      const m = at(e);
      if (m === null || m === old) return;
      this.up(old);
      this.pointer.set(e.pointerId, m);
      this.down(m, 90);
    });
    const end = (e: PointerEvent) => {
      const old = this.pointer.get(e.pointerId);
      if (old === undefined) return;
      this.pointer.delete(e.pointerId);
      this.up(old);
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
  }

  private syncUi() {
    $('free-pedal').classList.toggle('on', this.pedal);
    $('free-edit').classList.toggle('hidden', !this.lastRec.length);
    $('free-rec').textContent = this.rec ? '■ Arrêter l’enregistrement' : '⏺ Enregistrer';
    this.updateChord();
  }

  // ---------------------------------------------------------------- dessin

  /** Géométrie du clavier : touches blanches régulières, noires par-dessus */
  private layout() {
    const W = this.canvas.clientWidth;
    const H = this.canvas.clientHeight;
    const whites: number[] = [];
    for (let m = LO; m <= HI; m++) if (!isBlack(m)) whites.push(m);
    const ww = W / whites.length;
    const kh = Math.min(H * 0.32, ww * 6.5);
    const x = new Map<number, { x: number; w: number }>();
    whites.forEach((m, i) => x.set(m, { x: i * ww, w: ww }));
    for (let m = LO; m <= HI; m++) if (isBlack(m)) x.set(m, { x: x.get(m - 1)!.x + ww * 0.68, w: ww * 0.64 });
    return { W, H, ww, kh, top: H - kh, x };
  }

  private keyAt(px: number, py: number): number | null {
    const L = this.layout();
    if (py < L.top) return null;
    // noires d'abord (au-dessus, sur les deux tiers hauts)
    if (py < L.top + L.kh * 0.62) {
      for (let m = LO; m <= HI; m++) if (isBlack(m)) { const k = L.x.get(m)!; if (px >= k.x && px < k.x + k.w) return m; }
    }
    for (let m = LO; m <= HI; m++) if (!isBlack(m)) { const k = L.x.get(m)!; if (px >= k.x && px < k.x + k.w) return m; }
    return null;
  }

  private lagShown = 0;

  private loop = () => {
    if (!this.active) return;
    this.raf = requestAnimationFrame(this.loop);
    this.draw();
    // délai MIDI mesuré (une fois par seconde) : utile pour voir si l'ordinateur traîne
    const t = performance.now();
    if (t - this.lagShown > 1000) {
      this.lagShown = t;
      const lag = this.deps.input.midiLag?.();
      $('free-lag').textContent = lag ? `Délai MIDI : ${Math.round(lag.mean)} ms (max ${Math.round(lag.max)} ms)` : '';
    }
  };

  private draw() {
    const c = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const L = this.layout();
    if (c.width !== Math.round(L.W * dpr) || c.height !== Math.round(L.H * dpr)) {
      c.width = Math.round(L.W * dpr);
      c.height = Math.round(L.H * dpr);
    }
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, L.W, L.H);
    // repères d'octave (Do)
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    for (let m = 24; m <= HI; m += 12) {
      const k = L.x.get(m)!;
      ctx.beginPath();
      ctx.moveTo(k.x + 0.5, 0);
      ctx.lineTo(k.x + 0.5, L.top);
      ctx.stroke();
    }
    // notes qui montent : le bas suit la fin de la note (ou le clavier tant qu'elle est tenue)
    const now = performance.now() / 1000;
    this.trails = this.trails.filter((t) => t.end === null || L.top - (now - t.end) * SPEED > -10);
    for (const t of this.trails) {
      const k = L.x.get(t.midi)!;
      const yTop = L.top - (now - t.start) * SPEED;
      const yBot = t.end === null ? L.top : L.top - (now - t.end) * SPEED;
      const hue = ((t.midi % 12) * 30 + 200) % 360;
      ctx.fillStyle = `hsla(${hue}, 85%, ${50 + (t.vel / 127) * 15}%, 0.85)`;
      const w = Math.max(3, k.w - 2);
      ctx.beginPath();
      ctx.roundRect(k.x + (k.w - w) / 2, yTop, w, Math.max(4, yBot - yTop), 4);
      ctx.fill();
    }
    // clavier
    const on = (m: number) => this.held.has(m) || this.sustained.has(m) || (this.flash.get(m) ?? 0) > now;
    for (let m = LO; m <= HI; m++) {
      if (isBlack(m)) continue;
      const k = L.x.get(m)!;
      const hue = ((m % 12) * 30 + 200) % 360;
      ctx.fillStyle = on(m) ? `hsl(${hue}, 80%, ${this.held.has(m) || (this.flash.get(m) ?? 0) > now ? 65 : 78}%)` : '#f4f5fb';
      ctx.fillRect(k.x + 0.5, L.top, k.w - 1, L.kh);
      if (m % 12 === 0) {
        ctx.fillStyle = '#5a6080';
        ctx.font = `600 ${Math.max(8, Math.min(12, k.w * 0.6))}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(`Do${m / 12 - 1}`, k.x + k.w / 2, L.H - 8);
      }
    }
    for (let m = LO; m <= HI; m++) {
      if (!isBlack(m)) continue;
      const k = L.x.get(m)!;
      const hue = ((m % 12) * 30 + 200) % 360;
      ctx.fillStyle = on(m) ? `hsl(${hue}, 75%, ${this.held.has(m) || (this.flash.get(m) ?? 0) > now ? 50 : 62}%)` : '#151826';
      ctx.fillRect(k.x, L.top, k.w, L.kh * 0.62);
    }
  }
}
