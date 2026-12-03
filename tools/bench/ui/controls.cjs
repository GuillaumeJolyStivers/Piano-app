// Barre des réglages repliable dans le jeu : place gagnée, mémorisation, téléphone
const { chromium, devices } = require('playwright');
const S = process.argv[2];
(async () => {
  const b = await chromium.launch();
  const errs = [];
  for (const [name, opts] of [['pc', { viewport: { width: 1280, height: 800 } }], ['tel', { ...devices['iPhone 13 landscape'] }]]) {
    const ctx = await b.newContext(opts);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
    await p.goto('http://localhost:4174/');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.click('#builtin-list .song-card:has-text("Ode à la joie")');
    const h = () => p.$eval('#canvas', (c) => c.clientHeight);
    console.log(name, '| bouton :', await p.textContent('#controls-toggle'), '| hauteur du jeu :', await h());
    await p.screenshot({ path: `${S}/controls-${name}-ouvert.png` });
    await p.click('#controls-toggle');
    await p.waitForTimeout(200);
    console.log(name, '| bouton :', await p.textContent('#controls-toggle'), '| réglages visibles :', await p.isVisible('#game-controls'), '| hauteur du jeu :', await h());
    await p.screenshot({ path: `${S}/controls-${name}-ferme.png` });
    // la barre d'espace ne doit pas rouvrir la barre (pause du jeu)
    await p.keyboard.press('Space');
    await p.waitForTimeout(200);
    console.log(name, '| après Espace, réglages visibles :', await p.isVisible('#game-controls'));
    // mémorisé après retour et réouverture
    await p.click('#back');
    await p.click('#builtin-list .song-card:has-text("Frère Jacques")');
    console.log(name, '| autre morceau, réglages visibles :', await p.isVisible('#game-controls'), '| bouton :', await p.textContent('#controls-toggle'));
    await p.click('#controls-toggle');
    console.log(name, '| rouvert :', await p.isVisible('#game-controls'));
    await ctx.close();
  }
  console.log('errors', errs);
  await b.close();
})();
