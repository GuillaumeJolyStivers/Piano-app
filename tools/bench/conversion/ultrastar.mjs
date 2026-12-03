// Références de mélodie chantée : fichiers UltraStar (.txt), recalés sur la voix de l'enregistrement.
import fs from 'fs';

/** Notes chantées d'un fichier UltraStar (temps en secondes, selon le #GAP du fichier) */
export function readUltrastar(file) {
  const txt = fs.readFileSync(file, 'latin1').replace(/\r/g, '');
  const head = {};
  for (const l of txt.split('\n')) { const m = l.match(/^#([A-Z]+):(.*)$/); if (m) head[m[1]] = m[2].trim(); }
  const num = (s) => parseFloat(String(s ?? '0').replace(',', '.'));
  const bpm = num(head.BPM), gap = num(head.GAP) / 1000;
  const beat = 60 / bpm / 4;
  if (head.RELATIVE && /yes/i.test(head.RELATIVE)) throw new Error('UltraStar relatif non géré');
  const notes = [];
  for (const l of txt.split('\n')) {
    const m = l.match(/^([:*G])\s+(-?\d+)\s+(\d+)\s+(-?\d+)/); // F (libre) et R (rap) n'ont pas de hauteur fiable
    if (!m) continue;
    const p = +m[4];
    notes.push({ time: gap + +m[2] * beat, dur: +m[3] * beat, midi: p < 36 ? p + 60 : p });
  }
  return notes;
}

/** Piste de hauteur SwiftF0 (pitch Hz, confiance), 16 kHz, saut 256 */
export function readVoiceTrack(file) {
  const b = fs.readFileSync(file); const a = new Float32Array(b.buffer, b.byteOffset, b.length / 4); const n = a.length / 3;
  return { pitch: a.slice(0, n), conf: a.slice(n, 2 * n), hop: 256 / 16000 };
}

/**
 * Recale les notes UltraStar sur la voix entendue : décalage (et léger écart de vitesse) qui
 * maximise le temps où la voix sûre chante la même classe de hauteur que la note.
 */
export function alignUltrastar(notes, vt, maxShift = 20) {
  // classe de hauteur (fractionnaire) par trame sûre ; accordage de la voix compensé
  const n = vt.pitch.length; const pc = new Float32Array(n).fill(NaN);
  let re = 0, im = 0;
  for (let f = 0; f < n; f++) if (vt.conf[f] >= 0.8 && vt.pitch[f] > 0) { const m = 69 + 12 * Math.log2(vt.pitch[f] / 440); re += Math.cos(2 * Math.PI * m); im += Math.sin(2 * Math.PI * m); }
  const tune = Math.atan2(im, re) / (2 * Math.PI);
  for (let f = 0; f < n; f++) if (vt.conf[f] >= 0.6 && vt.pitch[f] > 0) pc[f] = (69 + 12 * Math.log2(vt.pitch[f] / 440) - tune + 1200) % 12;
  const score = (shift, scale) => {
    let s = 0;
    for (const x of notes) {
      const f0 = Math.round((x.time * scale + shift) / vt.hop), f1 = Math.round(((x.time + x.dur) * scale + shift) / vt.hop);
      for (let f = Math.max(0, f0); f < Math.min(n, f1); f++) {
        if (Number.isNaN(pc[f])) continue;
        let d = Math.abs(pc[f] - (x.midi % 12)); d = Math.min(d, 12 - d);
        s += d < 0.5 ? 1 : -0.2;
      }
    }
    return s;
  };
  let best = { shift: 0, scale: 1, s: -Infinity };
  for (let sh = -maxShift; sh <= maxShift; sh += 0.05) { const s = score(sh, 1); if (s > best.s) best = { shift: sh, scale: 1, s }; }
  for (const scale of [0.98, 0.99, 0.995, 1, 1.005, 1.01, 1.02])
    for (let sh = best.shift - 1; sh <= best.shift + 1; sh += 0.01) { const s = score(sh, scale); if (s > best.s) best = { shift: sh, scale, s }; }
  // part du temps chanté (voix sûre) qui tombe juste, pour juger du calage
  let tot = 0, hit = 0;
  for (const x of notes) {
    const f0 = Math.round((x.time * best.scale + best.shift) / vt.hop), f1 = Math.round(((x.time + x.dur) * best.scale + best.shift) / vt.hop);
    for (let f = Math.max(0, f0); f < Math.min(n, f1); f++) { if (Number.isNaN(pc[f])) continue; tot++; let d = Math.abs(pc[f] - (x.midi % 12)); d = Math.min(d, 12 - d); if (d < 0.5) hit++; }
  }
  return { notes: notes.map((x) => ({ ...x, time: x.time * best.scale + best.shift, dur: x.dur * best.scale })), shift: best.shift, scale: best.scale, agree: tot ? hit / tot : 0, tune };
}
