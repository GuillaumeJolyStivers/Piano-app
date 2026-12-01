const FR = ['Do', 'Do#', 'Ré', 'Ré#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
const LETTER: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function isBlack(midi: number): boolean {
  return [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);
}

/** Nom français de la note, sans octave : "Do", "Fa#" */
export function frName(midi: number): string {
  return FR[((midi % 12) + 12) % 12];
}

/** Octave en convention française : le Do central (MIDI 60) est Do3 */
export function octave(midi: number): number {
  return Math.floor(midi / 12) - 2;
}

/** Nom complet + position par rapport au Do central, pour s'y retrouver sur 88 touches */
export function describe(midi: number): { name: string; where: string } {
  const name = `${frName(midi)} ${octave(midi)}`;
  if (midi === 60) return { name, where: 'le Do central' };
  const block = Math.floor((midi - 60) / 12);
  if (block === 0) return { name, where: "dans l'octave du Do central" };
  const n = Math.abs(block);
  const oct = n === 1 ? '1 octave' : `${n} octaves`;
  return { name, where: block < 0 ? `${oct} sous le Do central` : `${oct} au-dessus du Do central` };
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
