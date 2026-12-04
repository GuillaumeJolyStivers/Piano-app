// Conversion complète dans l'app d'enregistrements dont on connaît la mesure (valse 3/4, 6/8) :
// résumé affiché (mesure, tempo) et mesure du morceau enregistré.
// Usage : node tools/bench/ui/convert-meter.cjs <dossier de données> [nom:mesure attendue ...]
const { chromium } = require('playwright');
const S = process.argv[2];
const cases = process.argv.slice(3).length ? process.argv.slice(3) : ['valse:3', 'sixhuit:6', 'quatre:4'];
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto('http://localhost:4174/');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  for (const c of cases) {
    const [name, want] = c.split(':');
    await p.setInputFiles('#audio-file', `${S}/audio/${name}.wav`);
  await p.uncheck('#convert-separate'); // conversion rapide (sans séparation)
    await p.click('#convert-go'); // « Analyser »
    await p.waitForSelector('#convert-step2:not(.hidden)', { timeout: 900000 });
    await p.waitForTimeout(300);
    const tiles = await p.$$eval('#analysis-summary > div', (ds) => Object.fromEntries(ds.map((d) => [d.querySelector('span')?.textContent, d.querySelector('b')?.textContent])));
    await p.fill('#convert-title', `Test ${name}`);
    await p.click('#convert-go'); // « Enregistrer »
    await p.waitForTimeout(400);
    const song = await p.evaluate(() => JSON.parse(localStorage.getItem('pr.songs.v1'))[0]);
    console.log(`${name} : résumé mesure ${tiles['Mesure']}, tempo ${tiles['Tempo']} | morceau enregistré : ${song.beatsPerBar} temps par mesure, ${song.bpm} BPM | attendu ${want} → ${String(song.beatsPerBar) === want ? 'OK' : 'ÉCART'}`);
  }
  console.log('errors', errs);
  await b.close();
})();
