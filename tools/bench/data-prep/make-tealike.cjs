// Morceaux d'entraînement « instrumentaux denses » à la Chinese Tea, tirés de POP909 (licence MIT,
// github.com/music-x-lab/POP909-Dataset) : la mélodie de référence est jouée par un instrument soliste,
// doublée une tierce (ou sixte) diatonique plus bas et parfois une octave plus bas, avec des arpèges
// rapides d'accords qui montent AU-DESSUS de la mélodie, une contre-chant aigu, une basse, des nappes de
// cordes et une batterie. Accords et tonalité viennent des annotations POP909. Les 75 premières secondes.
// Usage : node tools/bench/data-prep/make-tealike.cjs <dossier POP909> <dossier de données> [nombre=60] [départ=5] [pas=13]
const { Midi } = require('@tonejs/midi');
const fs = require('fs');
const path = require('path');
const [SRC, D, N = '60', START = '5', STEP = '13'] = process.argv.slice(2);
const LEN = 75;
let seed = 4242;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const range = (a, b) => a + rnd() * (b - a);
// programmes General MIDI (l'app choisit le son le plus proche)
const LEAD = [110, 40, 41, 61, 56, 73, 68, 71, 75, 80, 81, 65, 22];
const ARP = [0, 1, 4, 5, 6, 11, 46, 8];
const PAD = [48, 49, 50, 89, 52];
const BASS = [36, 33, 34, 38, 32];
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pcOf = (s) => (PC[s[0]] + (s[1] === '#' ? 1 : s[1] === 'b' ? -1 : 0) + 12) % 12;

function chordTones(label) {
  if (!label || label === 'N') return null;
  const [rootS, q0 = 'maj'] = label.split(':');
  const q = q0.split('/')[0];
  const root = pcOf(rootS);
  let iv = [0, 4, 7];
  if (q.startsWith('min')) iv = [0, 3, 7];
  if (q.startsWith('dim')) iv = [0, 3, 6];
  if (q.startsWith('aug')) iv = [0, 4, 8];
  if (q.startsWith('sus4')) iv = [0, 5, 7];
  if (q.startsWith('sus2')) iv = [0, 2, 7];
  if (/maj7/.test(q)) iv.push(11);
  else if (/7/.test(q)) iv.push(10);
  return { root, pcs: iv.map((i) => (root + i) % 12) };
}

fs.mkdirSync(`${D}/tealike`, { recursive: true });
const list = [];
for (let k = +START, made = 0; made < +N && k <= 909; k += +STEP) {
  const id = String(k).padStart(3, '0');
  const dir = path.join(SRC, id);
  const f = path.join(dir, `${id}.mid`);
  if (!fs.existsSync(f)) continue;
  const m = new Midi(fs.readFileSync(f));
  const tr = Object.fromEntries(m.tracks.map((t) => [t.name.trim().toUpperCase(), t]));
  if (!tr.MELODY?.notes.length) continue;
  const keyLine = fs.readFileSync(path.join(dir, 'key_audio.txt'), 'utf8').trim().split('\n')[0].split('\t')[2] ?? 'C:maj';
  const [kr, km] = keyLine.split(':');
  const tonic = pcOf(kr);
  const scale = (km.startsWith('min') ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]).map((i) => (tonic + i) % 12);
  const chords = fs.readFileSync(path.join(dir, 'chord_midi.txt'), 'utf8').trim().split('\n')
    .map((l) => l.split('\t')).map(([a, b, c]) => ({ t0: +a, t1: +b, ch: chordTones(c) })).filter((c) => c.ch && c.t0 < LEN);
  if (chords.length < 8) continue;
  const melNotes = tr.MELODY.notes.filter((n) => n.time < LEN);
  const melMean = melNotes.reduce((a, n) => a + n.midi, 0) / melNotes.length;
  // diatonique : deux degrés plus bas (tierce), ou cinq (sixte)
  const below = (midi, steps) => {
    const i = scale.indexOf(midi % 12);
    if (i < 0) return midi - 3;
    let d = 0;
    for (let s = 0; s < steps; s++) {
      const cur = scale[(i - s + 7 * 4) % 7];
      const prev = scale[(i - s - 1 + 7 * 4) % 7];
      d += (cur - prev + 12) % 12;
    }
    return midi - d;
  };

  const out = new Midi();
  out.header.fromJSON({ ...m.header.toJSON() });
  const track = (prog, name) => {
    const t = out.addTrack();
    t.name = name;
    t.instrument.number = prog;
    return t;
  };
  const note = (t, midi, time, dur, vel) => {
    if (time >= LEN || midi < 21 || midi > 108) return;
    t.addNote({ midi, time, duration: Math.max(0.03, Math.min(dur, LEN - time)), velocity: Math.max(0.05, Math.min(1, vel)) });
  };
  const desc = [];
  const melVel = range(0.65, 0.95);
  const lead = track(pick(LEAD), 'MELODY');
  for (const n of melNotes) note(lead, n.midi, n.time, n.duration, n.velocity * melVel);
  desc.push(lead.instrument.name);
  if (rnd() < 0.85) {
    const steps = rnd() < 0.8 ? 2 : 5;
    const t = track(rnd() < 0.6 ? lead.instrument.number : pick(LEAD), 'HARM');
    const v = melVel * range(0.85, 1.15);
    for (const n of melNotes) note(t, below(n.midi, steps), n.time, n.duration, n.velocity * v);
    desc.push(steps === 2 ? 'tierce' : 'sixte');
  }
  if (rnd() < 0.4) {
    const t = track(pick(LEAD), 'OCT');
    const v = melVel * range(0.7, 1.0);
    for (const n of melNotes) note(t, n.midi - 12, n.time, n.duration, n.velocity * v);
    desc.push('octave');
  }
  // arpèges rapides : registre centré sur la mélodie, souvent au-dessus
  if (rnd() < 0.85) {
    const t = track(pick(ARP), 'ARP');
    const ppq = m.header.ppq;
    const sub = rnd() < 0.6 ? 4 : 2; // doubles croches ou croches
    const lo = Math.round(melMean + range(-5, 6));
    const span = Math.round(range(10, 20));
    const v = range(0.6, 0.95);
    const up = rnd() < 0.5;
    let step = 0;
    for (let tick = 0; m.header.ticksToSeconds(tick) < LEN; tick += ppq / sub, step++) {
      const time = m.header.ticksToSeconds(tick);
      const c = chords.find((x) => x.t0 <= time && time < x.t1);
      if (!c) continue;
      const pool = [];
      for (let p = lo; p <= lo + span; p++) if (c.ch.pcs.includes(p % 12)) pool.push(p);
      if (!pool.length) continue;
      const len = pool.length;
      const i = step % (2 * len - 2 || 1);
      const idx = up ? (i < len ? i : 2 * len - 2 - i) : step % len;
      note(t, pool[idx], time, (60 / m.header.tempos[0].bpm / sub) * 0.9, v * range(0.85, 1));
    }
    desc.push(`arpèges ${lo}–${lo + span}`);
  }
  if (tr.PIANO?.notes.length && rnd() < 0.5) {
    const t = track(pick([0, 4, 24]), 'PIANO');
    const v = range(0.6, 0.9);
    for (const n of tr.PIANO.notes) if (n.time < LEN) note(t, n.midi, n.time, n.duration, n.velocity * v);
    desc.push('piano');
  }
  // contre-chant aigu : notes longues des accords au-dessus de la mélodie
  if (rnd() < 0.35) {
    const t = track(pick([75, 73, 79, 72]), 'HIGH');
    const v = range(0.5, 0.85);
    for (const c of chords) {
      if (rnd() < 0.4) continue;
      const base = Math.round(melMean + range(7, 14));
      let p = base;
      while (!c.ch.pcs.includes(p % 12)) p++;
      note(t, p, c.t0, (c.t1 - c.t0) * 0.9, v);
    }
    desc.push('aigu');
  }
  if (rnd() < 0.9) {
    const t = track(pick(BASS), 'BASS');
    const v = range(0.75, 1);
    const eighth = rnd() < 0.6;
    for (const c of chords) {
      const r = 36 + ((c.ch.root - 0 + 12) % 12) - (c.ch.root > 7 ? 12 : 0);
      const d = 60 / m.header.tempos[0].bpm / (eighth ? 2 : 1);
      for (let x = c.t0, j = 0; x < c.t1 - 0.02; x += d, j++) note(t, j % 4 === 3 && eighth ? r + 12 : r, x, d * 0.85, v);
    }
  }
  if (rnd() < 0.6) {
    const t = track(pick(PAD), 'PAD');
    const v = range(0.35, 0.65);
    for (const c of chords) {
      let p = 55;
      for (const pc of c.ch.pcs.slice(0, 3)) {
        while (p % 12 !== pc) p++;
        note(t, p, c.t0, c.t1 - c.t0, v);
      }
    }
    desc.push('nappe');
  }
  if (rnd() < 0.75) {
    const t = track(0, 'DRUMS');
    t.channel = 9;
    const ppq = m.header.ppq;
    for (let tick = 0; m.header.ticksToSeconds(tick) < LEN; tick += ppq / 2) {
      const time = m.header.ticksToSeconds(tick), beat = Math.round(tick / ppq), half = tick % ppq !== 0;
      t.addNote({ midi: 42, time, duration: 0.05, velocity: 0.5 });
      if (!half && beat % 2 === 0) t.addNote({ midi: 36, time, duration: 0.1, velocity: 0.85 });
      if (!half && beat % 2 === 1) t.addNote({ midi: 38, time, duration: 0.1, velocity: 0.75 });
      if (half && rnd() < 0.15) t.addNote({ midi: 36, time, duration: 0.1, velocity: 0.6 });
    }
    desc.push('batterie');
  }
  const name = `tl-${id}`;
  fs.writeFileSync(`${D}/tealike/${name}.mid`, Buffer.from(out.toArray()));
  fs.writeFileSync(`${D}/tealike/${name}.mel.json`, JSON.stringify(melNotes.map((n) => ({ midi: n.midi, time: +n.time.toFixed(4), dur: +n.duration.toFixed(4) }))));
  list.push(`${name} ${desc.join(', ')}`);
  made++;
}
console.log(list.length, 'morceaux\n' + list.slice(0, 8).join('\n') + '\n…');
