/**
 * Rééchantillonnage de qualité (sinc fenêtré). Le moteur audio du navigateur (OfflineAudioContext)
 * rééchantillonne par simple interpolation linéaire, sans filtrer les aigus : en descendant à
 * 22 050 Hz, cymbales et sons brillants se replient dans le spectre et brouillent les réseaux
 * (temps, accords, notes), entraînés sur un son correctement rééchantillonné.
 */

/** Mono : moyenne des canaux */
export function toMono(b: AudioBuffer): Float32Array {
  const n = b.length;
  const out = new Float32Array(n);
  for (let c = 0; c < b.numberOfChannels; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) out[i] += d[i];
  }
  if (b.numberOfChannels > 1) for (let i = 0; i < n; i++) out[i] /= b.numberOfChannels;
  return out;
}

/** Rééchantillonne x de `from` Hz à `to` Hz (filtre passe-bas à 95 % de la fréquence de Nyquist la plus basse) */
export function resample(x: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return x.slice();
  const ratio = to / from;
  const n = Math.floor(x.length * ratio);
  const out = new Float32Array(n);
  const cutoff = 0.95 * Math.min(1, ratio); // en fraction de la fréquence de Nyquist d'entrée
  const zc = 16; // passages par zéro de chaque côté
  const half = Math.ceil(zc / cutoff); // demi-largeur du filtre, en échantillons d'entrée
  // table du noyau (sinc × fenêtre de Hann), échantillonnée finement
  const OS = 512;
  const table = new Float32Array(half * OS + 2);
  for (let k = 0; k < table.length; k++) {
    const t = k / OS;
    const w = t >= half ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * t) / half);
    const s = t === 0 ? 1 : Math.sin(Math.PI * cutoff * t) / (Math.PI * cutoff * t);
    table[k] = cutoff * s * w;
  }
  const ker = (t: number) => {
    const a = Math.abs(t) * OS;
    const i = Math.floor(a);
    if (i >= table.length - 1) return 0;
    return table[i] + (table[i + 1] - table[i]) * (a - i);
  };
  for (let j = 0; j < n; j++) {
    const pos = j / ratio;
    const i0 = Math.ceil(pos - half);
    const i1 = Math.floor(pos + half);
    let s = 0;
    for (let i = Math.max(0, i0); i <= Math.min(x.length - 1, i1); i++) s += x[i] * ker(pos - i);
    out[j] = s;
  }
  return out;
}
