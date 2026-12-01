const FR = ['Do', 'Do#', 'Ré', 'Ré#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
const LETTER: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function isBlack(midi: number): boolean {
  return [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);
}

/** Nom français de la note, sans octave : "Do", "Fa#" */
export function frName(midi: number): string {
  return FR[((midi % 12) + 12) % 12];
}

/** Octave dans la convention où le Do central (60) est Do4 */
export function octave(midi: number): number {
  return Math.floor(midi / 12) - 1;
}

/** "C4", "F#3", "Bb2" → numéro MIDI */
export function parseNoteName(name: string): number {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name.trim());
  if (!m) throw new Error(`Note invalide : ${name}`);
  let v = LETTER[m[1]] + (Number(m[3]) + 1) * 12;
  if (m[2] === '#') v++;
  if (m[2] === 'b') v--;
  return v;
}
