/** Réglages du modèle de suivi de la voix SwiftF0 (partagés avec son processus de travail) */
export const SWIFT = {
  sampleRate: 16000,
  hop: 256,
  /** fenêtre de calcul (trames) et contexte nécessaire de chaque côté */
  window: 1875,
  left: 11,
  lookahead: 10,
  silencePeak: 1e-3,
  fmin: 65,
  fmax: 1100,
};
