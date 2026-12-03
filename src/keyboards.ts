/**
 * Claviers MIDI de toutes tailles. Le nombre de touches est deviné d'après le nom que le clavier
 * donne en USB (« … mini », « … 49 »…), ou choisi à la main. Sans réglage d'octave, un petit
 * clavier envoie en général les notes à partir du Do 3 (Do central) ; le jeu le vérifie en faisant
 * appuyer sur la touche la plus à gauche, puis suit les boutons d'octave du clavier.
 */
export const KEY_COUNTS = [88, 76, 61, 49, 37, 32, 25] as const;

/** Note la plus grave d'usine selon le nombre de touches */
const LOWEST: Record<number, number> = { 25: 48, 32: 48, 37: 48, 49: 36, 61: 36, 76: 28, 88: 21 };

export function lowestFor(keys: number): number {
  return LOWEST[keys] ?? Math.max(21, 60 - Math.floor(keys / 24) * 12);
}

/** Nombre de touches d'après le nom du clavier (null si inconnu) */
export function guessKeys(name: string): number | null {
  const n = name.toLowerCase();
  // Pianos numériques (dont le clavier de référence, le Startone FP-90) : toujours 88 touches
  if (/startone|fp-?\d|digital piano|piano numérique|clavinova|\bp-?\d{2,3}\b/.test(n)) return 88;
  const num = n.match(/(?:^|[^0-9])(25|32|37|49|61|76|88)(?:[^0-9]|$)/);
  if (num) return Number(num[1]);
  if (/keystep/.test(n)) return 32;
  if (/mini|nano|micro/.test(n)) return 25;
  return null;
}

/** Clavier à utiliser parmi ceux branchés : un piano 88 touches (FP-90) est prioritaire. */
export function pickDevice(devices: string[]): string {
  return devices.find((d) => guessKeys(d) === 88) ?? devices[0] ?? '';
}
