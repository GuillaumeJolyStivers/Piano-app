/**
 * Entrées de notes : piano USB (Web MIDI) + clavier d'ordinateur pour tester.
 * Cette couche est isolée pour pouvoir brancher plus tard une source MIDI native (app Mac).
 */
/** `at` : instant où le piano a envoyé la note (horloge de performance.now), pas celui où on la traite */
export type NoteListener = (midi: number, on: boolean, velocity: number, at: number) => void;

export interface InputStatus {
  supported: boolean;
  devices: string[];
  /** Sorties MIDI disponibles (pour faire jouer le piano par l'app) */
  outputs: string[];
  error?: string;
}

// Position physique des touches (indépendant AZERTY/QWERTY) → demi-tons depuis Do4
const KEY_MAP: Record<string, number> = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7,
  KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16,
};

export class InputManager {
  private listeners = new Set<NoteListener>();
  private statusListeners = new Set<(s: InputStatus) => void>();
  private access: MIDIAccess | null = null;
  private keyOctave = 0;
  status: InputStatus = { supported: 'requestMIDIAccess' in navigator, devices: [], outputs: [] };
  /** Instant (performance.now) jusqu'auquel un « note on » reçu est l'écho d'une note envoyée */
  private echoUntil = new Map<number, number>();
  private sounding = new Set<number>();

  onNote(fn: NoteListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Contrôleurs du piano (64 : pédale de sustain, valeur 0..127) */
  private controlListeners = new Set<(cc: number, value: number) => void>();
  onControl(fn: (cc: number, value: number) => void): () => void {
    this.controlListeners.add(fn);
    return () => this.controlListeners.delete(fn);
  }

  onStatus(fn: (s: InputStatus) => void): void {
    this.statusListeners.add(fn);
    fn(this.status);
  }

  /** Délais de traitement des derniers messages MIDI (ms) : réception par le piano → traitement par l'app */
  private lags: number[] = [];

  private emit(midi: number, on: boolean, vel: number, at = performance.now()) {
    for (const l of this.listeners) l(midi, on, vel, at);
  }

  /** Délai MIDI mesuré sur les dernières notes (moyenne et maximum, en ms), ou null sans mesure */
  midiLag(): { mean: number; max: number; count: number } | null {
    if (!this.lags.length) return null;
    return { mean: this.lags.reduce((a, b) => a + b, 0) / this.lags.length, max: Math.max(...this.lags), count: this.lags.length };
  }

  private setStatus(s: Partial<InputStatus>) {
    this.status = { ...this.status, ...s };
    for (const l of this.statusListeners) l(this.status);
  }

  async init(): Promise<void> {
    this.initComputerKeyboard();
    if (!this.status.supported) return;
    try {
      this.access = await navigator.requestMIDIAccess({ sysex: false });
      this.access.onstatechange = () => this.attach();
      this.attach();
    } catch (e) {
      this.setStatus({ error: "L'accès MIDI a été refusé par le navigateur." });
    }
  }

  private attach() {
    if (!this.access) return;
    const names: string[] = [];
    this.access.inputs.forEach((input) => {
      if (input.state !== 'connected') return;
      names.push(input.name || 'Piano MIDI');
      input.onmidimessage = (ev) => this.handleMidi(ev.data, ev.timeStamp);
    });
    const outs: string[] = [];
    this.access.outputs.forEach((o) => {
      if (o.state === 'connected') outs.push(o.name || 'Piano MIDI');
    });
    this.setStatus({ devices: names, outputs: outs, error: undefined });
  }

  // ---------- Sortie MIDI : faire jouer le piano ----------

  /** Sortie choisie : celle qui porte le même nom que l'entrée (le même piano), sinon la première. */
  private output(): MIDIOutput | null {
    if (!this.access) return null;
    let first: MIDIOutput | null = null;
    let match: MIDIOutput | null = null;
    this.access.outputs.forEach((o) => {
      if (o.state !== 'connected') return;
      first ??= o;
      if (!match && this.status.devices.includes(o.name || '')) match = o;
    });
    return match ?? first;
  }

  hasOutput(): boolean {
    return !!this.output();
  }

  /** Joue une note sur le piano (canal 1). Avec une durée, l'arrêt est programmé à l'avance. */
  sendNote(midi: number, velocity: number, duration?: number) {
    const out = this.output();
    if (!out) return;
    const now = performance.now();
    const vel = Math.max(1, Math.min(127, Math.round(velocity)));
    if (this.sounding.has(midi)) out.send([0x80, midi, 0]);
    out.send([0x90, midi, vel]);
    this.sounding.add(midi);
    this.echoUntil.set(midi, now + 80);
    if (duration !== undefined) {
      const at = now + Math.max(0.05, duration) * 1000;
      out.send([0x80, midi, 0], at);
      setTimeout(() => this.sounding.delete(midi), at - now + 10);
    }
  }

  sendNoteOff(midi: number) {
    const out = this.output();
    if (!out || !this.sounding.has(midi)) return;
    out.send([0x80, midi, 0]);
    this.sounding.delete(midi);
  }

  /** Coupe toutes les notes envoyées (pause, retour au menu…). */
  allNotesOff() {
    const out = this.output();
    if (!out) return;
    for (const m of this.sounding) out.send([0x80, m, 0]);
    this.sounding.clear();
    out.send([0xb0, 123, 0]); // « All Notes Off »
  }

  private handleMidi(data: Uint8Array | null, stamp: number) {
    if (!data || data.length < 3) return;
    const cmd = data[0] & 0xf0;
    const note = data[1];
    const vel = data[2];
    // instant d'arrivée du message (le traitement peut attendre que la page ait fini une image)
    const now = performance.now();
    const at = stamp > 0 && stamp <= now + 5 ? Math.min(stamp, now) : now;
    if (cmd === 0x90 || cmd === 0x80) {
      this.lags.push(now - at);
      if (this.lags.length > 50) this.lags.shift();
    }
    if (cmd === 0x90 && vel > 0) {
      // certains pianos renvoient les notes qu'on leur envoie : ce n'est pas la joueuse
      if ((this.echoUntil.get(note) ?? 0) > at) return;
      this.emit(note, true, vel, at);
    }
    else if (cmd === 0x80 || (cmd === 0x90 && vel === 0)) this.emit(note, false, 0, at);
    else if (cmd === 0xb0) for (const l of this.controlListeners) l(note, vel);
  }

  private initComputerKeyboard() {
    const down = new Set<string>();
    const isTyping = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
    };
    window.addEventListener('keydown', (e) => {
      if (isTyping(e) || e.metaKey || e.ctrlKey) return;
      if (e.code === 'KeyZ') { this.keyOctave = Math.max(-3, this.keyOctave - 1); return; }
      if (e.code === 'KeyX') { this.keyOctave = Math.min(3, this.keyOctave + 1); return; }
      const off = KEY_MAP[e.code];
      if (off === undefined || down.has(e.code)) return;
      down.add(e.code);
      this.emit(60 + off + this.keyOctave * 12, true, 90, Math.min(e.timeStamp || performance.now(), performance.now()));
    });
    window.addEventListener('keyup', (e) => {
      const off = KEY_MAP[e.code];
      if (off === undefined || !down.has(e.code)) return;
      down.delete(e.code);
      this.emit(60 + off + this.keyOctave * 12, false, 0, Math.min(e.timeStamp || performance.now(), performance.now()));
    });
  }
}
