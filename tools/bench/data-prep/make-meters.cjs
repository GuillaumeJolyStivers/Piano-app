// Morceaux de synthèse pour tester la détection de la mesure : valse (3/4), 6/8 et 4/4 témoin.
// Mélodie, basse, accords et batterie, écrits en MIDI (référence exacte).
// Usage : node tools/bench/data-prep/make-meters.cjs <dossier de sortie>
const fs = require('fs');
const { Midi } = require('@tonejs/midi');
const OUT = process.argv[2];
const DEG = { I: [0, 4, 7], ii: [2, 5, 9], iii: [4, 7, 11], IV: [5, 9, 0], V: [7, 11, 2], vi: [9, 0, 4] };
function song(name, { bpm, num, den, key, prog, barsPerChord, melodyRhythm, bassRhythm, chordRhythm, drums, bars }) {
  const midi = new Midi();
  midi.header.setTempo(bpm);
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: [num, den] });
  midi.header.update();
  // un « temps » = une noire (x/4) ou une croche (x/8)
  const unit = (60 / bpm) * (den === 8 ? 0.5 : 1);
  const barLen = unit * num;
  const mel = midi.addTrack(); mel.name = 'Mélodie'; mel.channel = 0; mel.instrument.number = 0;
  const bass = midi.addTrack(); bass.name = 'Basse'; bass.channel = 1; bass.instrument.number = 33;
  const ch = midi.addTrack(); ch.name = 'Accords'; ch.channel = 2; ch.instrument.number = 4;
  const dr = midi.addTrack(); dr.name = 'Batterie'; dr.channel = 9;
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  let last = 72;
  for (let b = 0; b < bars; b++) {
    const deg = prog[Math.floor(b / barsPerChord) % prog.length];
    const tones = DEG[deg].map((p) => (p + key) % 12);
    const t0 = (b + 1) * barLen; // une mesure de silence au début, sur la grille du fichier
    // mélodie : notes de l'accord (temps forts) et notes de passage de la gamme
    const scale = [0, 2, 4, 5, 7, 9, 11].map((p) => (p + key) % 12);
    for (const [pos, len] of melodyRhythm) {
      const pool = pos === 0 ? tones : scale;
      const cands = [];
      for (let m = 64; m <= 81; m++) if (pool.includes(m % 12)) cands.push(m);
      cands.sort((x, y) => Math.abs(x - last) - Math.abs(y - last) || rnd() - 0.5);
      const m = cands[Math.floor(rnd() * Math.min(3, cands.length))];
      last = m;
      mel.addNote({ midi: m, time: t0 + pos * unit, duration: len * unit * 0.95, velocity: 0.8 });
    }
    for (const [pos, len] of bassRhythm) bass.addNote({ midi: 36 + ((tones[0] - 0 + 12) % 12) + (tones[0] < 5 ? 12 : 0), time: t0 + pos * unit, duration: len * unit * 0.9, velocity: 0.85 });
    for (const [pos, len] of chordRhythm) for (const p of tones) ch.addNote({ midi: 55 + ((p - 7 + 12) % 12), time: t0 + pos * unit, duration: len * unit * 0.85, velocity: 0.55 });
    for (const [pos, note, vel] of drums) dr.addNote({ midi: note, time: t0 + pos * unit, duration: 0.1, velocity: vel });
  }
  fs.writeFileSync(`${OUT}/${name}.mid`, Buffer.from(midi.toArray()));
  console.log(name, `${num}/${den}`, bpm, 'BPM', bars, 'mesures,', ((bars + 1) * barLen).toFixed(0), 's');
}
// valse 3/4 : boum-tchac-tchac
song('valse', { bpm: 150, num: 3, den: 4, key: 7, prog: ['I', 'IV', 'V', 'I', 'vi', 'ii', 'V', 'I'], barsPerChord: 2, bars: 48,
  melodyRhythm: [[0, 2], [2, 1]], bassRhythm: [[0, 1]], chordRhythm: [[1, 1], [2, 1]], drums: [[0, 36, 0.9], [1, 42, 0.5], [2, 42, 0.5]] });
// 6/8 : deux pulsations par mesure, croches en arpège
song('sixhuit', { bpm: 200, num: 6, den: 8, key: 2, prog: ['I', 'vi', 'IV', 'V'], barsPerChord: 1, bars: 40,
  melodyRhythm: [[0, 3], [3, 2], [5, 1]], bassRhythm: [[0, 3], [3, 3]], chordRhythm: [[1, 1], [2, 1], [4, 1], [5, 1]], drums: [[0, 36, 0.9], [3, 38, 0.7], [1, 42, 0.4], [2, 42, 0.4], [4, 42, 0.4], [5, 42, 0.4]] });
// 4/4 témoin
song('quatre', { bpm: 110, num: 4, den: 4, key: 0, prog: ['I', 'V', 'vi', 'IV'], barsPerChord: 1, bars: 32,
  melodyRhythm: [[0, 1], [1, 1], [2, 1.5], [3.5, 0.5]], bassRhythm: [[0, 1.5], [1.5, 0.5], [2, 2]], chordRhythm: [[0, 2], [2, 2]], drums: [[0, 36, 0.9], [1, 38, 0.7], [2, 36, 0.9], [3, 38, 0.7], [0.5, 42, 0.4], [1.5, 42, 0.4], [2.5, 42, 0.4], [3.5, 42, 0.4]] });
