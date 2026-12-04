// Données d'entraînement du classifieur de notes de mélodie : pour chaque morceau rendu par l'app et
// transcrit (Basic Pitch), les caractéristiques des notes vues par le sélecteur et leur étiquette (la
// note appartient-elle à la mélodie de référence ?).
// Jeux : p909 (make-pop909.cjs), tealike (make-tealike.cjs), ou bench:<id> pour un morceau du banc à
// mélodie connue (tea, valse, sixhuit, quatre), utile pour mesurer le transfert.
// Usage : node tools/bench/conversion/melfeat.mjs ../.build/bench-cur.mjs <dossier de données> <sortie.jsonl> [jeu...]
import fs from 'fs';
import midiPkg from '@tonejs/midi';
const { Midi } = midiPkg;
import { align } from './truth.mjs';

const M = await import(process.argv[2]);
const D = process.argv[3];
const out = fs.createWriteStream(process.argv[4]);
const sets = process.argv.slice(5).length ? process.argv.slice(5) : ['p909'];
const BENCH = {
  tea: { midi: 'th06/th06_06.mid', audio: 'tea150', end: 149, melody: [17] },
  valse: { midi: 'synth/valse.mid', audio: 'valse', end: 58, melody: [0] },
  sixhuit: { midi: 'synth/sixhuit.mid', audio: 'sixhuit', end: 36, melody: [0] },
  quatre: { midi: 'synth/quatre.mid', audio: 'quatre', end: 70, melody: [0] },
};
const items = [];
for (const set of sets) {
  if (set.startsWith('bench:')) {
    const b = BENCH[set.slice(6)];
    items.push({ name: set.slice(6), audio: b.audio, midi: `${D}/${b.midi}`, end: b.end, melody: b.melody });
  } else {
    for (const f of fs.readdirSync(`${D}/${set}`).filter((f) => f.endsWith('.mid')).sort()) {
      const name = f.slice(0, -4);
      items.push({ name, audio: name, midi: `${D}/${set}/${f}`, mel: `${D}/${set}/${name}.mel.json`, end: 1e9 });
    }
  }
}
let songs = 0, pos = 0, tot = 0;
for (const it of items) {
  const bpf = `${D}/audio/${it.audio}.bp.json`;
  if (!fs.existsSync(bpf)) continue;
  const bp = JSON.parse(fs.readFileSync(bpf));
  const raw = M.notesFromModel(bp.frames, bp.onsets, 0.5).filter((n) => n.time < it.end + 2);
  if (raw.length < 50) continue;
  const midi = new Midi(fs.readFileSync(it.midi));
  const notesOf = (ts) => ts.flatMap((t) => t.notes.filter((n) => n.time < it.end && n.velocity > 0.05).map((n) => ({ midi: n.midi, time: n.time, dur: n.duration })));
  const all = notesOf(midi.tracks.filter((t) => !t.instrument.percussion));
  const mel = it.mel ? JSON.parse(fs.readFileSync(it.mel)) : notesOf(midi.tracks.filter((_, i) => it.melody.includes(i)));
  // décalage MIDI → enregistrement
  const { offset, matched } = align(all, raw, -3, 6);
  if (matched < 30) { console.log(it.name, 'calage douteux', matched); continue; }
  const a = M.analyze(raw, {});
  const toA = a.toAudio ?? ((t) => t);
  const src = a.raw.filter((n) => n.midi >= 52);
  const feats = M.melodyFeatures(src, 60 / a.bpm, a.offset);
  const melA = mel.map((n) => ({ ...n, time: n.time + offset }));
  src.forEach((n, i) => {
    const t = toA(n.time);
    const y = melA.some((r) => Math.abs(r.time - t) < 0.08 && r.midi % 12 === n.midi % 12) ? 1 : 0;
    out.write(JSON.stringify({ s: it.name, y, f: feats[i].map((v) => +v.toFixed(4)) }) + '\n');
    pos += y; tot++;
  });
  songs++;
}
out.end();
console.log(`${songs} morceaux, ${tot} notes, dont ${pos} de mélodie (${((100 * pos) / Math.max(1, tot)).toFixed(0)} %)`);
