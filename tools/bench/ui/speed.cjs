// Vitesse de la conversion dans l'app, page isolée (service worker coi-sw.js, calcul multi-fils) ou non
// (service worker bloqué) : durée totale et durée des réseaux des temps et des accords (journal).
// Usage : node tools/bench/ui/speed.cjs <dossier de données> [morceau=valse]
const { chromium } = require('playwright');
const S = process.argv[2];
const name = process.argv[3] ?? 'valse';
(async () => {
  const b = await chromium.launch();
  for (const iso of [false, true]) {
    const ctx = await b.newContext({ serviceWorkers: iso ? 'allow' : 'block' });
    const p = await ctx.newPage();
    const logs = [];
    p.on('console', (m) => { if (/réseau|Transcription|GAME/.test(m.text())) logs.push(m.text()); });
    await p.goto('http://localhost:4174/');
    if (iso) await p.waitForFunction(() => window.crossOriginIsolated, null, { timeout: 15000 });
    await p.waitForTimeout(500);
    const isolated = await p.evaluate(() => window.crossOriginIsolated);
    await p.setInputFiles('#audio-file', `${S}/audio/${name}.wav`);
    const t0 = Date.now();
    await p.click('#convert-go');
    await p.waitForSelector('#convert-step2:not(.hidden)', { timeout: 1800000 });
    console.log(`${isolated ? 'isolée (multi-fils)' : 'non isolée (1 fil)'} : analyse en ${((Date.now() - t0) / 1000).toFixed(1)} s | ${logs.join(' | ')}`);
    await ctx.close();
  }
  await b.close();
})();
