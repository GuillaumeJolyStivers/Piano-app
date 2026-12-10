// Morceau de test pour l'autotest de l'app Mac (aucun enregistrement réel n'est publié) : 40 s (par défaut) à 120 BPM,
// grosse caisse sur les temps, charleston entre les temps, basse, accords tenus et une « voix » (sinus
// avec vibrato) qui chante une mélodie simple. WAV stéréo 16 bits, 44,1 kHz.
// Usage : node make-test-audio.cjs <sortie.wav> [durée en secondes = 40]
const fs = require('fs');
const SR = 44100, LEN = Number(process.argv[3] ?? 40), BPM = 120, beat = 60 / BPM;
const n = SR * LEN;
const L = new Float32Array(n), R = new Float32Array(n);
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const add = (t0, dur, f, pan = 0.5) => {
  const i0 = Math.floor(t0 * SR), i1 = Math.min(n, Math.floor((t0 + dur) * SR));
  for (let i = i0; i < i1; i++) { const v = f((i - i0) / SR); L[i] += v * (1 - pan); R[i] += v * pan; }
};
// grille d'accords (do, la mineur, fa, sol), une mesure chacun
const prog = [[48, 52, 55], [45, 48, 52], [41, 45, 48], [43, 47, 50]];
const melody = [72, 74, 76, 74, 72, 69, 67, 69, 72, 76, 79, 77, 76, 74, 72, 72];
for (let b = 0; b * beat < LEN - 1; b++) {
  const t = b * beat, bar = Math.floor(b / 4), ch = prog[bar % 4];
  // grosse caisse
  add(t, 0.25, (x) => 0.9 * Math.sin(2 * Math.PI * (50 + 100 * Math.exp(-x * 30)) * x) * Math.exp(-x * 12));
  // charleston entre les temps
  add(t + beat / 2, 0.05, (x) => 0.15 * rnd() * Math.exp(-x * 80));
  // basse : fondamentale sur le temps, en croches
  for (const k of [0, 0.5]) add(t + k * beat, beat * 0.45, (x) => 0.35 * Math.sign(Math.sin(2 * Math.PI * hz(ch[0] - 12) * x)) * Math.exp(-x * 3) * Math.min(1, x * 200));
  // accords tenus (une fois par mesure)
  if (b % 4 === 0) for (const m of ch) add(t, beat * 4, (x) => 0.06 * Math.sin(2 * Math.PI * hz(m + 12) * x) * Math.min(1, x * 10), 0.3);
  // voix : une note par temps, vibrato
  if (b >= 8) {
    const m = melody[(b - 8) % melody.length];
    add(t, beat * 0.9, (x) => 0.3 * Math.sin(2 * Math.PI * hz(m) * x + 0.3 * Math.sin(2 * Math.PI * 5.5 * x)) * Math.min(1, x * 30, (beat * 0.9 - x) * 30), 0.55);
  }
}
let peak = 0;
for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
const buf = Buffer.alloc(44 + n * 4);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24);
buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
for (let i = 0; i < n; i++) {
  buf.writeInt16LE(Math.round((L[i] / peak) * 0.9 * 32767), 44 + i * 4);
  buf.writeInt16LE(Math.round((R[i] / peak) * 0.9 * 32767), 46 + i * 4);
}
fs.writeFileSync(process.argv[2] ?? 'test.wav', buf);
console.log('écrit', process.argv[2] ?? 'test.wav');
