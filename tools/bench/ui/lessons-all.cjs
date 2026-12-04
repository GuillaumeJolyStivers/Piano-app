// Toutes les cartes d'apprentissage : chaque carte s'ouvre et se joue en mode écoute quelques secondes,
// sans erreur ; capture de quelques cartes.
// Usage : node tools/bench/ui/lessons-all.cjs [dossier des captures]
const { chromium } = require('playwright');
const SHOTS = process.argv[2];
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 860 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto('http://localhost:4174/');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.$$eval('#lessons details.level', (ds) => ds.forEach((d) => (d.open = true)));
  const n = await p.$$eval('.lesson-card', (c) => c.length);
  console.log(n, 'cartes');
  let ok = 0;
  for (let i = 0; i < n; i++) {
    await p.$$eval('#lessons details.level', (ds) => ds.forEach((d) => (d.open = true)));
    const card = p.locator('.lesson-card').nth(i);
    const title = (await card.locator('.song-title').textContent()).trim();
    const before = errs.length;
    await card.click();
    await p.waitForSelector('#game.active');
    await p.click('#locate-skip').catch(() => {});
    await p.click('#listen-btn');
    await p.waitForTimeout(700);
    if (SHOTS && ['Gymnopédie', 'Clair de lune', 'blues', 'Rame', 'Hanon'].some((k) => title.includes(k))) await p.screenshot({ path: `${SHOTS}/lecon-${i + 1}.png` });
    await p.click('#back');
    await p.waitForSelector('#library.active');
    if (errs.length === before) ok++;
    else console.log('ERREUR', title, errs.slice(before));
  }
  console.log(`${ok}/${n} cartes sans erreur`);
  await b.close();
})();
