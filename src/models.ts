/**
 * Cycle de vie des modèles d'IA en mémoire.
 *
 * Ils restent chargés juste après une conversion, pour pouvoir en enchaîner une autre sans
 * attendre. Ils sont libérés une minute après la dernière conversion, ou dès que le jeu démarre.
 * Le modèle de séparation reste sur le disque (cache du navigateur) : pas de nouveau téléchargement.
 */
const KEEP_MS = 60_000;
let timer: number | undefined;
let loaded = false;
let busy = 0;

/** À appeler au début d'une conversion (annule la libération prévue). */
export function conversionStarted() {
  busy++;
  loaded = true;
  clearTimeout(timer);
}

/** À appeler à la fin d'une conversion (réussie ou non) : libération dans une minute. */
export function conversionEnded() {
  busy = Math.max(0, busy - 1);
  clearTimeout(timer);
  timer = window.setTimeout(() => void releaseModels(), KEEP_MS);
}

/** Libère tout de suite les modèles (sauf si une conversion est en cours). */
export async function releaseModels(): Promise<void> {
  clearTimeout(timer);
  if (!loaded || busy > 0) return;
  loaded = false;
  // les modules ne sont importés que s'ils ont servi (sinon rien à libérer)
  const [{ releaseSeparator }, { releaseTranscriber }] = await Promise.all([import('./separate'), import('./transcribe')]);
  await Promise.all([releaseSeparator(), releaseTranscriber()]);
}
