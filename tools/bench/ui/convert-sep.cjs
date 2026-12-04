// Conversion complète dans l'app avec séparation des instruments : la mélodie chantée vient de GAME
// (repli SwiftF0). Le modèle de séparation est servi en local (data-prep/cors_server.py sur 4176).
// Usage : node tools/bench/ui/convert-sep.cjs <dossier de données> [morceau=skyfall90]
const { chromium } = require('playwright');
const S = process.argv[2];
const name = process.argv[3] ?? 'skyfall90';
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = [], logs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); else if (/GAME|Chant|Séparation|SwiftF0|voix/i.test(m.text())) logs.push(m.text()); });
  await p.route('https://huggingface.co/timcsy/**', (r) => r.fulfill({ status: 302, headers: { Location: 'http://127.0.0.1:4176/htdemucs_embedded.onnx', 'Access-Control-Allow-Origin': '*' } }));
  await p.goto('http://localhost:4174/');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.setInputFiles('#audio-file', `${S}/audio/${name}.wav`);
  await p.check('#convert-separate');
  const t0 = Date.now();
  await p.click('#convert-go');
  await p.waitForSelector('#convert-step2:not(.hidden)', { timeout: 1800000 });
  const secs = (Date.now() - t0) / 1000;
  const tiles = await p.$$eval('#analysis-summary > div', (ds) => ds.map((d) => `${d.querySelector('span')?.textContent} ${d.querySelector('b')?.textContent}`).join(' · '));
  console.log(`${name} : analyse en ${secs.toFixed(0)} s | ${tiles}`);
  console.log('journal :', logs.join(' | '));
  console.log('errors', errs);
  await b.close();
})();
