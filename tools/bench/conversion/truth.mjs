// Vérité terrain tirée d'un MIDI multipiste + calage sur l'audio + mesures.
import fs from 'fs';
import { createRequire } from 'module';
const { Midi } = createRequire(new URL('../../../package.json', import.meta.url))('@tonejs/midi');

export function loadTruth(midiPath, { melodyTracks, bassTracks }) {
  const midi = new Midi(fs.readFileSync(midiPath));
  const tracks = midi.tracks.map((t, i) => ({ i, t })).filter(({ t }) => t.notes.length);
  const all = []; const seen = new Set();
  for (const { t } of tracks) {
    if (t.instrument.percussion) continue;
    for (const n of t.notes) { const k = `${n.midi}@${n.time.toFixed(3)}`; if (seen.has(k)) continue; seen.add(k); all.push({ midi: n.midi, time: n.time, dur: n.duration }); }
  }
  all.sort((a, b) => a.time - b.time);
  const line = (ids, pick) => {
    const ns = tracks.filter(({ i }) => ids.includes(i)).flatMap(({ t }) => t.notes.map(n => ({ midi: n.midi, time: n.time, dur: n.duration })));
    ns.sort((a, b) => a.time - b.time);
    const out = [];
    for (const n of ns) { const p = out[out.length - 1]; if (p && Math.abs(p.time - n.time) < 0.02) { if (pick(n.midi, p.midi)) out[out.length - 1] = n; } else out.push(n); }
    return out;
  };
  return {
    duration: midi.duration,
    bpm: midi.header.tempos[1]?.bpm ?? midi.header.tempos[0]?.bpm,
    all,
    melody: line(melodyTracks, (a, b) => a > b), // ligne du haut
    bass: line(bassTracks, (a, b) => a < b),     // ligne du bas
  };
}

/** Décalage audio = midi + offset qui aligne le mieux les débuts de notes (classe de hauteur). */
export function align(truthNotes, detected, lo = -5, hi = 15) {
  const byPc = Array.from({ length: 12 }, () => []);
  for (const n of detected) byPc[n.midi % 12].push(n.time);
  byPc.forEach(a => a.sort((x, y) => x - y));
  const has = (arr, t) => { let a = 0, b = arr.length; while (a < b) { const m = (a + b) >> 1; if (arr[m] < t - 0.05) a = m + 1; else b = m; } return a < arr.length && arr[a] <= t + 0.05; };
  let best = 0, bestOff = 0;
  for (let off = lo; off <= hi; off += 0.01) {
    let c = 0; for (const n of truthNotes) if (has(byPc[n.midi % 12], n.time + off)) c++;
    if (c > best) { best = c; bestOff = off; }
  }
  return { offset: Math.round(bestOff * 100) / 100, matched: best };
}

/** Précision / rappel / F1 des débuts de notes (tolérance tol, hauteur exacte ou classe de hauteur). */
export function onsetF1(ref, est, tol = 0.05, pcOnly = false) {
  const used = new Set(); let hit = 0;
  const sorted = [...est].sort((a, b) => a.time - b.time);
  for (const r of ref) {
    let best = -1, bd = 1e9;
    for (let j = 0; j < sorted.length; j++) {
      const e = sorted[j]; if (e.time < r.time - tol) continue; if (e.time > r.time + tol) break;
      if (used.has(j)) continue;
      if (pcOnly ? e.midi % 12 !== r.midi % 12 : e.midi !== r.midi) continue;
      const d = Math.abs(e.time - r.time); if (d < bd) { bd = d; best = j; }
    }
    if (best >= 0) { used.add(best); hit++; }
  }
  const p = est.length ? hit / est.length : 0, rc = ref.length ? hit / ref.length : 0;
  return { precision: p, recall: rc, f1: p + rc ? 2 * p * rc / (p + rc) : 0 };
}

/** Accord dans le temps : quand la référence sonne, la main joue-t-elle la même classe de hauteur ? */
export function timeAgreement(ref, hand, from, to, step = 0.025) {
  let active = 0, on = 0, match = 0;
  for (let t = from; t < to; t += step) {
    const r = ref.filter(n => t >= n.time && t < n.time + Math.max(n.dur, 0.08));
    if (!r.length) continue;
    active++;
    const h = hand.filter(n => t >= n.time && t < n.time + n.dur + 0.03);
    if (h.length) on++;
    if (h.some(x => r.some(y => x.midi % 12 === y.midi % 12))) match++;
  }
  return { couverture: on / active, accord: match / active };
}
