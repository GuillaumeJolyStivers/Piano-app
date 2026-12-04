// Morceaux d'entraînement pour le classifieur de notes de mélodie, tirés de POP909 (licence MIT,
// github.com/music-x-lab/POP909-Dataset) : mélodie, voix secondaire (BRIDGE) et piano, avec des
// instruments et des volumes variés (accompagnement souvent plus fort que la mélodie), batterie simple
// une fois sur deux. Les 75 premières secondes ; la mélodie de référence est écrite à part.
// Usage : node tools/bench/data-prep/make-pop909.cjs <dossier POP909> <dossier de données> [nombre=100] [pas=9]
const { Midi } = require('@tonejs/midi');
const fs = require('fs');
const path = require('path');
const [SRC, D, N = '100', STEP = '9'] = process.argv.slice(2);
const LEN = 75;
let seed = 909;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = (a) => a[Math.floor(rnd() * a.length)];
// programmes General MIDI (l'app choisit le son le plus proche)
const MELODY = [40, 73, 56, 0, 81, 65, 11, 24, 80, 71, 52, 4];
const BRIDGE = [48, 0, 73, 24, 40, 4, 89];
const PIANO = [0, 0, 4, 24, 48, 6, 19];
fs.mkdirSync(`${D}/p909`, { recursive: true });
const list = [];
for (let k = 1, made = 0; made < +N && k <= 909; k += +STEP) {
  const id = String(k).padStart(3, '0');
  const f = path.join(SRC, id, `${id}.mid`);
  if (!fs.existsSync(f)) continue;
  const m = new Midi(fs.readFileSync(f));
  const tr = Object.fromEntries(m.tracks.map((t) => [t.name.trim().toUpperCase(), t]));
  if (!tr.MELODY?.notes.length || !tr.PIANO?.notes.length) continue;
  const out = new Midi();
  out.header.fromJSON({ ...m.header.toJSON() });
  const mel = rnd() < 0.5 ? 0.55 + rnd() * 0.3 : 0.85 + rnd() * 0.15; // volume de la mélodie
  const acc = 0.8 + rnd() * 0.2;
  const add = (src, prog, vel, name) => {
    const t = out.addTrack();
    t.name = name;
    t.instrument.number = prog;
    for (const n of src.notes) if (n.time < LEN) t.addNote({ midi: n.midi, time: n.time, duration: Math.min(n.duration, LEN - n.time), velocity: Math.min(1, n.velocity * vel) });
    return t;
  };
  add(tr.MELODY, pick(MELODY), mel, 'MELODY');
  if (tr.BRIDGE?.notes.length && rnd() < 0.8) add(tr.BRIDGE, pick(BRIDGE), 0.6 + rnd() * 0.3, 'BRIDGE');
  add(tr.PIANO, pick(PIANO), acc, 'PIANO');
  const drums = rnd() < 0.5;
  if (drums) {
    // batterie simple sur la grille du fichier : grosse caisse 1 et 3, caisse claire 2 et 4, charleston en croches
    const t = out.addTrack();
    t.name = 'DRUMS';
    t.channel = 9;
    const ppq = m.header.ppq;
    for (let tick = 0; m.header.ticksToSeconds(tick) < LEN; tick += ppq / 2) {
      const time = m.header.ticksToSeconds(tick), beat = Math.round(tick / ppq), half = tick % ppq !== 0;
      t.addNote({ midi: 42, time, duration: 0.05, velocity: 0.45 });
      if (!half && beat % 2 === 0) t.addNote({ midi: 36, time, duration: 0.1, velocity: 0.8 });
      if (!half && beat % 2 === 1) t.addNote({ midi: 38, time, duration: 0.1, velocity: 0.7 });
    }
  }
  const name = `p909-${id}`;
  fs.writeFileSync(`${D}/p909/${name}.mid`, Buffer.from(out.toArray()));
  // mélodie de référence (temps du fichier MIDI)
  fs.writeFileSync(`${D}/p909/${name}.mel.json`, JSON.stringify(tr.MELODY.notes.filter((n) => n.time < LEN).map((n) => ({ midi: n.midi, time: +n.time.toFixed(4), dur: +n.duration.toFixed(4) }))));
  list.push(`${name} mélodie ${out.tracks[0].instrument.name} ×${mel.toFixed(2)}${drums ? ' + batterie' : ''}`);
  made++;
}
console.log(list.length, 'morceaux\n' + list.slice(0, 6).join('\n') + '\n…');
