// GAME dans le navigateur (src/game-voice.ts) sur la piste voix d'un morceau : notes (déjà recalées sur
// l'accordage) écrites dans audio/<nom>.game-web.json, au format de data-prep/game.py.
// Usage : node tools/bench/data-prep/gamedump.cjs <dossier de données> <nom> (serveur de développement sur 4175)
const { chromium } = require('playwright'); const fs = require('fs'); const { runPage } = require('./run-page.cjs');
const [S, name] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  p.on('pageerror', (e) => console.log('ERR', e.message));
  p.on('console', (m) => { const t = m.text(); if (/GAME|rror/.test(t)) console.log('LOG', t.slice(0, 200)); });
  const d = JSON.parse(await runPage(p, `http://localhost:${process.env.PORT ?? 4175}/tools/bench/pages/game.html`, `${S}/audio/${name}.vocals.f32`, { timeout: 1200000 }));
  const notes = (d.notes ?? []).map((n) => ({ pitch: n.midi + n.bend, start: n.time, end: n.time + n.dur }));
  fs.writeFileSync(`${S}/audio/${name}.game-web.json`, JSON.stringify({ notes, secs: d.secs }));
  console.log(name, notes.length, 'notes en', d.secs.toFixed(0), 's'); await b.close();
})();
