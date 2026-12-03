// « Afficher le clavier complet » : 88, 61 et 25 touches, coché et décoché
const { chromium } = require('playwright');
const S = process.argv[2];
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto('http://localhost:4174/');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.click('#builtin-list .song-card:has-text("Ode à la joie")');
  console.log('libellé :', (await p.textContent('label:has(#opt-full)')).trim());
  for (const keys of ['auto', '61', '25']) {
    await p.selectOption('#opt-keys', keys);
    await p.waitForTimeout(400);
    // petit clavier : calibrage demandé → on le passe
    await p.click('#locate-skip', { timeout: 1500 }).catch(() => {});
    for (const full of [false, true]) {
      await p.setChecked('#opt-full', full);
      await p.waitForTimeout(500);
      await p.click('#locate-skip', { timeout: 1000 }).catch(() => {});
      await p.waitForTimeout(300);
      const disabled = await p.isDisabled('#opt-full');
      await p.screenshot({ path: `${S}/fullkb-${keys}-${full ? 'complet' : 'zoom'}.png` });
      console.log(`${keys} touches, complet=${full} : case désactivée=${disabled}`);
    }
  }
  console.log('errors', errs);
  await b.close();
})();
