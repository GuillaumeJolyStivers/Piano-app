// Catalogue Mutopia : ouverture, recherche, filtres, import d'une pièce par la fenêtre MIDI habituelle,
// crédit (compositeur, licence) gardé avec le morceau.
// Usage : node tools/bench/ui/mutopia.cjs [recherche=satie]
const { chromium } = require('playwright');
const query = process.argv[2] ?? 'satie';
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto('http://localhost:4174/');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.click('#open-mutopia');
  await p.waitForSelector('#mutopia-dialog[open]');
  console.log('ouvert :', await p.textContent('#mutopia-count'), '| formations :', (await p.$$eval('#mutopia-inst option', (o) => o.map((x) => x.textContent))).slice(0, 5).join(', '));
  await p.fill('#mutopia-q', query);
  await p.waitForTimeout(200);
  console.log(`« ${query} » :`, await p.textContent('#mutopia-count'));
  console.log('  ', (await p.$$eval('.mutopia-item', (it) => it.slice(0, 4).map((x) => x.innerText.replace(/\n/g, ' — ')))).join('\n   '));
  await p.selectOption('#mutopia-level', '1');
  await p.fill('#mutopia-q', '');
  await p.waitForTimeout(200);
  console.log('piano seul, niveau débutant :', await p.textContent('#mutopia-count'));
  await p.fill('#mutopia-q', query);
  await p.selectOption('#mutopia-level', '');
  await p.click('.mutopia-item >> nth=0');
  await p.waitForSelector('#midi-dialog[open]');
  console.log('import :', await p.inputValue('#midi-title'), '|', await p.textContent('#midi-file-name'), '|', await p.$$eval('#midi-summary > div', (d) => d.map((x) => x.innerText.replace(/\n/g, ' ')).join(' · ')));
  await p.click('#midi-go');
  await p.waitForTimeout(400);
  const song = await p.evaluate(() => JSON.parse(localStorage.getItem('pr.songs.v1'))[0]);
  console.log('enregistré :', song.title, '|', song.subtitle, '|', song.n.length, 'notes');
  console.log('errors', errs);
  await b.close();
})();
