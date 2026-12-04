// Données d'entraînement du classifieur de notes de mélodie : pour chaque morceau POP909 rendu par
// l'app et transcrit (Basic Pitch), les caractéristiques des notes vues par le sélecteur et leur
// étiquette (la note appartient-elle à la mélodie de référence ?).
// Usage : node tools/bench/conversion/melfeat.mjs ../.build/bench-cur.mjs <dossier de données> <sortie.jsonl>
import fs from 'fs';
import midiPkg from '@tonejs/midi';
const { Midi } = midiPkg;
import { align } from './truth.mjs';

const M = await import(process.argv[2]);
const D = process.argv[3];
const out = fs.createWriteStream(process.argv[4]);
const names = fs.readdirSync(`${D}/p909`).filter((f) => f.endsWith('.mid')).map((f) => f.slice(0, -4)).sort();
let songs = 0, pos = 0, tot = 0;
for (const name of names) {
  const bpf = `${D}/audio/${name}.bp.json`;
  if (!fs.existsSync(bpf)) continue;
  const bp = JSON.parse(fs.readFileSync(bpf));
  const raw = M.notesFromModel(bp.frames, bp.onsets, 0.5);
  if (raw.length < 50) continue;
  const midi = new Midi(fs.readFileSync(`${D}/p909/${name}.mid`));
  const all = midi.tracks.filter((t) => !t.instrument.percussion).flatMap((t) => t.notes.map((n) => ({ midi: n.midi, time: n.time, dur: n.duration })));
  const mel = JSON.parse(fs.readFileSync(`${D}/p909/${name}.mel.json`));
  // décalage MIDI → enregistrement
  const { offset, matched } = align(all, raw, -3, 6);
  if (matched < 30) { console.log(name, 'calage douteux', matched); continue; }
  const a = M.analyze(raw, {});
  const toA = a.toAudio ?? ((t) => t);
  const src = a.raw.filter((n) => n.midi >= 52);
  const feats = M.melodyFeatures(src, 60 / a.bpm, a.offset);
  const melA = mel.map((n) => ({ ...n, time: n.time + offset }));
  src.forEach((n, i) => {
    const t = toA(n.time);
    const y = melA.some((r) => Math.abs(r.time - t) < 0.08 && r.midi % 12 === n.midi % 12) ? 1 : 0;
    out.write(JSON.stringify({ s: name, y, f: feats[i].map((v) => +v.toFixed(4)) }) + '\n');
    pos += y; tot++;
  });
  songs++;
}
out.end();
console.log(`${songs} morceaux, ${tot} notes, dont ${pos} de mélodie (${((100 * pos) / Math.max(1, tot)).toFixed(0)} %)`);
