/**
 * Découpage de la voix aux silences, repris du « slicer2 » de GAME (même algorithme, mêmes réglages
 * que son script d'inférence) : chaque tranche chantée est transcrite à part.
 */
export interface Slice {
  /** début de la tranche, en secondes */
  offset: number;
  wave: Float32Array;
}

export function sliceAtSilences(x: Float32Array, sr: number, opts = { threshold: -40, minLength: 1000, minInterval: 200, hopSize: 20, maxSilKept: 100 }): Slice[] {
  const minIntervalS = (sr * opts.minInterval) / 1000;
  const thr = 10 ** (opts.threshold / 20);
  const hop = Math.round((sr * opts.hopSize) / 1000);
  const win = Math.min(Math.round(minIntervalS), 4 * hop);
  const minLength = Math.round((sr * opts.minLength) / 1000 / hop);
  const minInterval = Math.round(minIntervalS / hop);
  const maxSilKept = Math.round((sr * opts.maxSilKept) / 1000 / hop);
  const whole = [{ offset: 0, wave: x }];
  if (Math.floor((x.length + hop - 1) / hop) <= minLength) return whole;
  // énergie efficace par trame (fenêtre centrée, bords à zéro, comme librosa)
  const half = Math.floor(win / 2);
  const nFrames = 1 + Math.floor((x.length + 2 * half - win) / hop);
  const rms = new Float32Array(nFrames);
  for (let f = 0; f < nFrames; f++) {
    let s = 0;
    const a = f * hop - half;
    for (let i = a; i < a + win; i++) if (i >= 0 && i < x.length) s += x[i] * x[i];
    rms[f] = Math.sqrt(s / win);
  }
  const argmin = (a: number, b: number) => {
    let best = a;
    for (let i = a; i < Math.min(b, nFrames); i++) if (rms[i] < rms[best]) best = i;
    return best;
  };
  const tags: [number, number][] = [];
  let silStart: number | null = null;
  let clipStart = 0;
  for (let i = 0; i < nFrames; i++) {
    if (rms[i] < thr) {
      if (silStart === null) silStart = i;
      continue;
    }
    if (silStart === null) continue;
    const leading = silStart === 0 && i > maxSilKept;
    const middle = i - silStart >= minInterval && i - clipStart >= minLength;
    if (!leading && !middle) {
      silStart = null;
      continue;
    }
    if (i - silStart <= maxSilKept) {
      const pos = argmin(silStart, i + 1);
      tags.push(silStart === 0 ? [0, pos] : [pos, pos]);
      clipStart = pos;
    } else if (i - silStart <= maxSilKept * 2) {
      const pos = argmin(i - maxSilKept, silStart + maxSilKept + 1);
      const posL = argmin(silStart, silStart + maxSilKept + 1);
      const posR = argmin(i - maxSilKept, i + 1);
      if (silStart === 0) {
        tags.push([0, posR]);
        clipStart = posR;
      } else {
        tags.push([Math.min(posL, pos), Math.max(posR, pos)]);
        clipStart = Math.max(posR, pos);
      }
    } else {
      const posL = argmin(silStart, silStart + maxSilKept + 1);
      const posR = argmin(i - maxSilKept, i + 1);
      tags.push(silStart === 0 ? [0, posR] : [posL, posR]);
      clipStart = posR;
    }
    silStart = null;
  }
  if (silStart !== null && nFrames - silStart >= minInterval) {
    const end = Math.min(nFrames, silStart + maxSilKept);
    tags.push([argmin(silStart, end + 1), nFrames + 1]);
  }
  if (!tags.length) return whole;
  const cut = (b: number, e: number): Slice => ({ offset: (b * hop) / sr, wave: x.subarray(b * hop, Math.min(x.length, e * hop)) });
  const out: Slice[] = [];
  if (tags[0][0] > 0) out.push(cut(0, tags[0][0]));
  for (let k = 0; k < tags.length - 1; k++) out.push(cut(tags[k][1], tags[k + 1][0]));
  if (tags[tags.length - 1][1] < nFrames) out.push(cut(tags[tags.length - 1][1], nFrames));
  return out;
}
