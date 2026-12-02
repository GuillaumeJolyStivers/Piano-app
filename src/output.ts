import type { InputManager } from './input';
import type { Synth, TrackSound } from './synth';

/**
 * Notes jouées par l'app elle-même (mode écoute, accompagnement, écoute d'une conversion) :
 * soit par le synthé de l'ordinateur, soit envoyées au piano en MIDI pour qu'il les joue avec
 * ses propres sons.
 */
export class AppOutput {
  usePiano = false;

  constructor(
    private synth: Synth,
    private input: InputManager,
  ) {}

  /** Le piano joue-t-il vraiment (option activée et sortie MIDI disponible) ? */
  get toPiano(): boolean {
    return this.usePiano && this.input.hasOutput();
  }

  unlock() {
    this.synth.unlock();
  }

  /** `light` : note d'accompagnement (moins de calcul, voir Synth) */
  /** `sound` : instrument d'une piste MIDI (la batterie est toujours jouée par l'ordinateur) */
  noteOn(midi: number, velocity = 80, duration?: number, light = false, sound?: TrackSound) {
    if (this.toPiano && sound !== 'drums') this.input.sendNote(midi, velocity, duration);
    else this.synth.noteOn(midi, velocity, duration, { light, sound });
  }

  noteOff(midi: number) {
    this.input.sendNoteOff(midi);
    this.synth.noteOff(midi);
  }

  allOff() {
    this.input.allNotesOff();
    this.synth.allOff();
  }
}
