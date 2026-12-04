// Catalogue final de l'app (public/mutopia/catalog.json) à partir de raw.json et des MIDI téléchargés :
// libellés en français, durée et niveau estimé (notes par seconde, polyphonie). Les pièces sans MIDI
// (plusieurs mouvements en zip) ou illisibles sont laissées de côté.
// Usage : node tools/mutopia/finalize.mjs
import fs from 'fs';
import midiPkg from '@tonejs/midi';
const { Midi } = midiPkg;
const DIR = new URL('../../public/mutopia/', import.meta.url).pathname;
const raw = JSON.parse(fs.readFileSync(new URL('raw.json', import.meta.url)));
const INST = { Piano: 'Piano seul', 'Voice and Piano': 'Chant et piano', 'Voice, Piano': 'Chant et piano', 'Piano Duet': 'Piano à quatre mains', 'Harpsichord, Piano': 'Clavecin ou piano', 'Harpsichord, Piano, Clavichord': 'Clavecin ou piano' };
const STYLE = { Romantic: 'Romantique', Classical: 'Classique', Baroque: 'Baroque', Folk: 'Folklore', Song: 'Chanson', Jazz: 'Jazz', Technique: 'Technique (études)', Modern: 'Moderne', Hymn: 'Cantique', 'Popular / Dance': 'Populaire / danse', Renaissance: 'Renaissance', March: 'Marche', Religious: 'Religieux' };
const lic = (l) => l === 'Public Domain' ? 'Domaine public' : l.replace('Creative Commons Attribution-ShareAlike', 'CC BY-SA').replace('Creative Commons Attribution', 'CC BY');
const out = [];
let skipped = 0;
for (const p of raw) {
  const f = `${DIR}midi/${p.id}.mid`;
  if (!fs.existsSync(f)) { skipped++; continue; }
  let m;
  try { m = new Midi(fs.readFileSync(f)); } catch { skipped++; fs.unlinkSync(f); continue; }
  const notes = m.tracks.filter((t) => !t.instrument.percussion).flatMap((t) => t.notes);
  if (notes.length < 8) { skipped++; fs.unlinkSync(f); continue; }
  const du = Math.max(...notes.map((n) => n.time + n.duration));
  // attaques par seconde (accords comptés une fois) et polyphonie moyenne
  const onsets = new Set(notes.map((n) => Math.round(n.time * 20)));
  const aps = onsets.size / Math.max(1, du);
  const poly = notes.length / Math.max(1, onsets.size);
  const score = aps * (0.6 + 0.4 * Math.min(4, poly));
  const lv = score < 2.5 ? 1 : score < 5 ? 2 : score < 9 ? 3 : 4;
  out.push({
    id: p.id, t: p.title, c: p.composer, i: INST[p.instruments] ?? p.instruments, s: STYLE[p.style] ?? p.style,
    ...(p.arranger ? { a: p.arranger } : {}), ...(p.opus ? { o: p.opus } : {}), ...(p.date ? { d: p.date } : {}),
    l: lic(p.licence), lv, du: Math.round(du),
  });
}
out.sort((a, b) => a.c.localeCompare(b.c, 'fr') || a.t.localeCompare(b.t, 'fr'));
fs.writeFileSync(`${DIR}catalog.json`, JSON.stringify(out));
const lv = [1, 2, 3, 4].map((k) => out.filter((p) => p.lv === k).length);
console.log(`${out.length} pièces au catalogue (${skipped} sans MIDI utilisable) | niveaux 1-4 : ${lv.join(' / ')} | ${(fs.statSync(`${DIR}catalog.json`).size / 1024).toFixed(0)} Ko`);
