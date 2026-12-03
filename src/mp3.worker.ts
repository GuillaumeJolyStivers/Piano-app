/// <reference lib="webworker" />
/** Encodage MP3 (LAME, via lamejs, licence LGPL) d'un enregistrement stéréo. */
import { Mp3Encoder } from '@breezystack/lamejs';

self.onmessage = (e: MessageEvent<{ left: Float32Array; right: Float32Array; rate: number }>) => {
  const { left, right, rate } = e.data;
  const enc = new Mp3Encoder(2, rate, 192);
  const toInt = (x: Float32Array) => {
    const o = new Int16Array(x.length);
    for (let i = 0; i < x.length; i++) {
      const v = Math.max(-1, Math.min(1, x[i]));
      o[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
    return o;
  };
  const L = toInt(left);
  const R = toInt(right);
  const out: ArrayBuffer[] = [];
  const block = 1152 * 64;
  for (let i = 0; i < L.length; i += block) {
    const chunk = enc.encodeBuffer(L.subarray(i, i + block), R.subarray(i, i + block));
    if (chunk.length) out.push(chunk.slice().buffer);
    self.postMessage({ type: 'progress', pct: Math.min(1, (i + block) / L.length) });
  }
  const last = enc.flush();
  if (last.length) out.push(last.slice().buffer);
  self.postMessage({ type: 'done', data: out }, out);
};
