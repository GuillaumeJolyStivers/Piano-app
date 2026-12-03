const { chromium } = require('playwright'); const fs = require('fs');
const S = process.argv[2];
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:4174/'); await p.evaluate(() => localStorage.clear()); await p.reload();
  // 1. tuile « Créer un morceau »
  await p.click('#user-list .create-card');
  console.log('1. éditeur ouvert :', await p.$eval('#editor', e => e.classList.contains('active') || getComputedStyle(e).display !== 'none').catch(() => '?'));
  await p.goto('http://localhost:4174/');
  // 2. téléchargement MIDI d'un morceau fourni
  await p.click('#builtin-list .song-card:has-text("Ah ! vous dirai-je") .dl'); await p.check('input[name="etype"][value="mid"]');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#export-go')]);
  const path = S + '/export.mid'; await dl.saveAs(path);
  console.log('2. fichier :', dl.suggestedFilename(), fs.statSync(path).size, 'octets');
  // 3-4. clavier 25 touches
  await p.click('#builtin-list .song-card:has-text("Ah ! vous dirai-je")');
  await p.selectOption('#opt-keys', '25');
  const banner = async () => ({ cal: await p.$eval('#locate-cal', e => !e.classList.contains('hidden')), visible: await p.$eval('#locate-banner', e => !e.classList.contains('hidden')) });
  console.log('3. calibrage demandé :', JSON.stringify(await banner()));
  await p.keyboard.press('KeyZ'); await p.keyboard.press('KeyA'); // Do 2 (48) = touche la plus à gauche
  await p.waitForTimeout(300);
  console.log('   après la touche de gauche :', JSON.stringify(await banner()), '| repérage :', await p.textContent('#locate-step'), await p.textContent('#locate-name'));
  await p.screenshot({ path: S + '/kb1.png' });
  await p.click('#locate-skip').catch(() => {});
  await p.click('#start-btn').catch(() => {});
  await p.waitForTimeout(7500);
  await p.keyboard.press('KeyA'); // Do 48 : première note (Do) ramenée sur le clavier
  await p.waitForTimeout(300);
  console.log('   score après la 1re note :', await p.textContent('#hud-score'));
  // bouton d'octave : deux octaves plus haut → hors du clavier calibré → l'écran suit
  await p.keyboard.press('KeyX'); await p.keyboard.press('KeyX');
  await p.keyboard.press('KeyA'); await p.waitForTimeout(400);
  await p.screenshot({ path: S + '/kb2.png' });
  const saved = await p.evaluate(() => localStorage.getItem('pr.kblo.v1'));
  console.log('   note la plus grave mémorisée :', saved);
  console.log('errors', errs); await b.close();
})();
