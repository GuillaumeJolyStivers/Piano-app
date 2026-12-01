/**
 * Entrées de notes : piano USB (Web MIDI) + clavier d'ordinateur pour tester.
 * Cette couche est isolée pour pouvoir brancher plus tard une source MIDI native (app Mac).
 */
export type NoteListener = (midi: number, on: boolean, velocity: number) => void;

export interface InputStatus {
  supported: boolean;
  devices: string[];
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
  status: InputStatus = { supported: 'requestMIDIAccess' in navigator, devices: [] };

  onNote(fn: NoteListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onStatus(fn: (s: InputStatus) => void): void {
    this.statusListeners.add(fn);
    fn(this.status);
  }

  private emit(midi: number, on: boolean, vel: number) {
    for (const l of this.listeners) l(midi, on, vel);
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
      input.onmidimessage = (ev) => this.handleMidi(ev.data);
    });
    this.setStatus({ devices: names, error: undefined });
  }

  private handleMidi(data: Uint8Array | null) {
    if (!data || data.length < 3) return;
    const cmd = data[0] & 0xf0;
    const note = data[1];
    const vel = data[2];
    if (cmd === 0x90 && vel > 0) this.emit(note, true, vel);
    else if (cmd === 0x80 || (cmd === 0x90 && vel === 0)) this.emit(note, false, 0);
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
      this.emit(60 + off + this.keyOctave * 12, true, 90);
    });
    window.addEventListener('keyup', (e) => {
      const off = KEY_MAP[e.code];
      if (off === undefined || !down.has(e.code)) return;
      down.delete(e.code);
      this.emit(60 + off + this.keyOctave * 12, false, 0);
    });
  }
}
