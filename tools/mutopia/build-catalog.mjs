// Catalogue Mutopia (www.mutopiaproject.org : partitions libres, domaine public ou Creative Commons) :
// toutes les pièces avec piano, leurs informations et leur fichier MIDI, copiés dans public/mutopia/
// (le site de Mutopia n'autorise pas le téléchargement depuis une autre page web : CORS).
// Requêtes espacées d'une seconde. Usage : node tools/mutopia/build-catalog.mjs [--no-midi]
import fs from 'fs';
const OUT = new URL('../../public/mutopia/', import.meta.url).pathname;
const BASE = 'https://www.mutopiaproject.org/cgibin/make-table.cgi?Instrument=Piano&startat=';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (s) => s.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
async function get(url, binary = false) {
  for (let k = 0; k < 4; k++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'piano-rythme-catalogue/1.0' } });
      if (r.ok) return binary ? Buffer.from(await r.arrayBuffer()) : await r.text();
      if (r.status === 404) return null;
    } catch {}
    await wait(3000 * (k + 1));
  }
  return null;
}
fs.mkdirSync(`${OUT}midi`, { recursive: true });
const pieces = [];
for (let start = 0; ; start += 10) {
  const html = await get(BASE + start);
  if (!html) break;
  const blocks = html.split('<table class="table-bordered result-table">').slice(1);
  if (!blocks.length) break;
  for (const b of blocks) {
    const cells = [...b.matchAll(/<td>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
    const id = +(b.match(/piece-info\.cgi\?id=(\d+)/)?.[1] ?? 0);
    const mid = b.match(/href="([^"]+\.mid)"/)?.[1] ?? null;
    const zip = b.match(/href="([^"]+-mids\.zip)"/)?.[1] ?? null;
    if (!id) continue;
    pieces.push({
      id,
      title: clean(cells[0] ?? ''),
      composer: clean(cells[1] ?? '').replace(/^by /, ''),
      opus: clean(cells[2] ?? ''),
      instruments: clean(cells[4] ?? '').replace(/^for /, ''),
      date: clean(cells[5] ?? ''),
      style: clean(cells[6] ?? ''),
      arranger: clean(cells[7] ?? ''),
      source: clean(cells[8] ?? ''),
      licence: clean(cells[9] ?? ''),
      added: clean(cells[11] ?? ''),
      mid,
      zip,
    });
  }
  process.stdout.write(`\r${pieces.length} pièces…`);
  await wait(1000);
}
console.log(`\n${pieces.length} pièces avec piano, ${pieces.filter((p) => p.mid).length} avec un MIDI unique, ${pieces.filter((p) => !p.mid && p.zip).length} en plusieurs MIDI (zip)`);
fs.writeFileSync(new URL('raw.json', import.meta.url), JSON.stringify(pieces, null, 1));
if (!process.argv.includes('--no-midi')) {
  let n = 0, bytes = 0;
  for (const p of pieces) {
    if (!p.mid) continue;
    const f = `${OUT}midi/${p.id}.mid`;
    if (!fs.existsSync(f)) {
      const buf = await get(p.mid, true);
      if (!buf || buf.slice(0, 4).toString() !== 'MThd') continue;
      fs.writeFileSync(f, buf);
      await wait(1000);
    }
    n++; bytes += fs.statSync(f).size;
    process.stdout.write(`\r${n} MIDI, ${(bytes / 1e6).toFixed(1)} Mo`);
  }
  console.log();
}
