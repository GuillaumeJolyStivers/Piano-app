// Kim_Vocal_2 dans le navigateur (src/mdx.ts) : voix mono écrite dans audio/<nom>.kimweb.f32.
// Usage : node tools/bench/data-prep/mdxdump.cjs <dossier de données> <nom> (serveur de développement sur 4175)
const { chromium } = require('playwright'); const fs = require('fs'); const { runPage } = require('./run-page.cjs');
const [S, name] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  p.on('pageerror', (e) => console.log('ERR', e.message));
  p.on('console', (m) => { const t = m.text(); if (/Kim|rror/.test(t)) console.log('LOG', t.slice(0, 200)); });
  const d = JSON.parse(await runPage(p, `http://localhost:${process.env.PORT ?? 4175}/tools/bench/pages/mdx.html`, `${S}/audio/${name}.wav`, { timeout: 2400000 }));
  fs.writeFileSync(`${S}/audio/${name}.kimweb.f32`, Buffer.from(d.b64, 'base64'));
  console.log(name, 'voix en', d.secs.toFixed(0), 's'); await b.close();
})();
