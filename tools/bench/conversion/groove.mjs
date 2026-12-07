// Rythme de la basse d'un morceau sans référence : où tombent les attaques de la piste basse dans la
// mesure (grille de doubles croches), figure par mesure, et main gauche de l'app au niveau complet.
// Usage : node tools/bench/conversion/groove.mjs ../.build/bench-cur.mjs <dossier de données> <nom> [A|B] [mesures à afficher=16]
import fs from 'fs';
const M = await import(process.argv[2]);
const [, , , D, name, mode = 'B', nShow = '16'] = process.argv;
for (const kv of (process.env.BSET ?? '').split(';').filter(Boolean)) { const [k, v] = kv.split('='); M.BASS[k] = JSON.parse(v); }
for (const kv of (process.env.ASET ?? '').split(';').filter(Boolean)) { const [k, v] = kv.split('='); M.ARR[k] = JSON.parse(v); }
const f = (s) => `${D}/audio/${name}.${s}`;
let raw, stems = {};
if (mode === 'B') {
  const sep = JSON.parse(fs.readFileSync(f('sep.json')));
  raw = M.notesFromModel(sep.frames, sep.onsets, 0.5);
  stems = M.stemNotes(sep, 0.5);
} else {
  const bp = JSON.parse(fs.readFileSync(f('bp.json')));
  raw = M.notesFromModel(bp.frames, bp.onsets, 0.5);
}
const bt = JSON.parse(fs.readFileSync(f('beatthis.json')));
const flux = new Float32Array(bt.beatLogits.length * 2);
bt.beatLogits.forEach((l, i) => { const p = 1 / (1 + Math.exp(-l)); flux[2 * i] = p; flux[2 * i + 1] = p; });
const cb = fs.readFileSync(f('chordnet.f32'));
const chordLogits = new Float32Array(cb.buffer, cb.byteOffset, cb.length / 4);
// attaques dans le grave, comme l'app (mélange mono 22 050 Hz) ; NOLOW=1 pour s'en passer
let low;
if (!process.env.NOLOW) {
  const b = fs.readFileSync(f('wav'));
  const data = b.subarray(b.indexOf('data') + 8);
  if (mode === 'B' && !process.env.LOWMIX) {
    // batterie = mélange − (chant + basse + autres), comme l'app avec séparation
    const S = ['vocals', 'bass', 'other'].map((k) => { const x = fs.readFileSync(f(k + '.f32')); return new Float32Array(x.buffer, x.byteOffset, x.length / 4); });
    const n = Math.min(Math.floor(data.length / 4), ...S.map((x) => x.length));
    const x = new Float32Array(n);
    for (let i = 0; i < n; i++) x[i] = (data.readInt16LE(i * 4) + data.readInt16LE(i * 4 + 2)) / 2 / 32768 - S[0][i] - S[1][i] - S[2][i];
    low = M.lowAttacks(x, 44100);
  } else {
    const n = Math.floor(data.length / 8);
    const x = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < 4; k++) s += data.readInt16LE(i * 8 + k * 2); x[i] = s / 4 / 32768; }
    low = M.lowAttacks(x, 22050);
  }
}
// attaques de la piste basse séparée (basse à contretemps, OFFBEAT=1)
let bassLow;
if (mode === 'B' && !process.env.NOLOW && fs.existsSync(f('bass.f32'))) { const x = fs.readFileSync(f('bass.f32')); bassLow = M.lowAttacks(new Float32Array(x.buffer, x.byteOffset, x.length / 4), 44100, 300); }
const a = M.analyze(raw, stems, { flux, chordLogits, downbeat: bt.downLogits ? Float32Array.from(bt.downLogits) : undefined, low, bassLow });
const beat = 60 / a.bpm, B = a.beatsPerBar || 4, sx = beat / 4, bar = beat * B;
console.log(`${name} ${mode} : ${a.bpm.toFixed(1)} bpm, ${B} temps, premier temps ${a.downbeat.toFixed(2)} s, part basse ${a.bassShare?.toFixed(2)}, piste basse ${a.bassSrc ? a.bassSrc.length + ' notes' : 'rejetée'}`);
const bass = a.bassSrc ?? [];
const slots = B * 4;
const hist = new Array(slots).fill(0), histW = new Array(slots).fill(0);
const bars = [];
for (let t = a.downbeat, k = 0; t < a.duration - bar / 2; t += bar, k++) {
  const row = new Array(slots).fill('.');
  for (const n of bass) {
    const s = Math.round((n.time - t) / sx);
    if (s < 0 || s >= slots) continue;
    if (Math.abs(n.time - (t + s * sx)) > sx * 0.45) continue;
    row[s] = 'x';
    hist[s]++; histW[s] += n.amp ?? 1;
  }
  bars.push(row.join(''));
}
const nb = bars.length;
console.log('attaques de basse par position (sur ' + nb + ' mesures, doubles croches) :');
console.log('  ' + hist.map((h, i) => `${i % 4 === 0 ? '|' : ''}${String(Math.round((100 * h) / nb)).padStart(3)}`).join(''));
// figures les plus fréquentes
const cnt = new Map();
for (const r of bars) cnt.set(r, (cnt.get(r) ?? 0) + 1);
console.log('figures les plus fréquentes :');
for (const [r, c] of [...cnt].sort((x, y) => y[1] - x[1]).slice(0, 8)) console.log(`  ${r.match(/.{4}/g).join('|')}  ×${c}`);
const ar = M.arrangeSong(a, { difficulty: process.env.LEVEL ?? 'full', easyKey: false, offbeat: !!process.env.OFFBEAT });
const L = ar.notes.filter((n) => n.hand === 'L');
const dur = a.duration - a.downbeat;
console.log(`main gauche (${process.env.LEVEL ?? 'full'}) : ${L.length} notes, ${(L.length / dur).toFixed(2)} attaques/s ; basse séparée : ${(bass.length / dur).toFixed(2)} attaques/s`);
const NM = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const nm = (m) => NM[m % 12] + (Math.floor(m / 12) - 1);
const from = +(process.env.FROM ?? 0);
for (let k = from; k < Math.min(nb, from + +nShow); k++) {
  const t = a.downbeat + k * bar;
  const bn = bass.filter((n) => n.time >= t - sx / 2 && n.time < t + bar - sx / 2).map((n) => `${((n.time - t) / beat).toFixed(2)}${nm(n.midi)}`);
  const ln = L.filter((n) => n.time >= t - 0.01 && n.time < t + bar - 0.01).map((n) => `${((n.time - t) / beat).toFixed(1)}${nm(n.midi)}/${(n.dur / beat).toFixed(1)}`);
  console.log(`m${String(k + 1).padStart(3)} ${bars[k].match(/.{4}/g).join('|')}  basse: ${bn.join(' ')}\n      app: ${ln.join(' ')}`);
}
// MIDI de l'arrangement (deux mains), pour écouter : MIDIOUT=<fichier.mid>
if (process.env.MIDIOUT) {
  const { createRequire } = await import('module');
  const { Midi } = createRequire(import.meta.url)('@tonejs/midi');
  const m = new Midi();
  m.header.setTempo(a.bpm);
  for (const [h, nm] of [['R', 'Main droite'], ['L', 'Main gauche']]) {
    const tr = m.addTrack(); tr.name = nm;
    for (const n of ar.notes.filter((x) => x.hand === h)) tr.addNote({ midi: n.midi, time: Math.max(0, n.time - a.downbeat), duration: n.dur * 0.95, velocity: 0.75 });
  }
  fs.writeFileSync(process.env.MIDIOUT, Buffer.from(m.toArray()));
  console.log('MIDI écrit :', process.env.MIDIOUT);
}
