const { chromium } = require('playwright');
const S = process.argv[2];
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto('http://localhost:4174/');
  await p.evaluate(() => localStorage.clear()); await p.reload();
  // 1. Chinese Tea
  await p.setInputFiles('#midi-file', S + '/th06/th06_06.mid');
  await p.waitForSelector('#midi-dialog[open]');
  console.log('titre :', await p.inputValue('#midi-title'));
  console.log('résumé :', (await p.textContent('#midi-summary')).replace(/\s+/g, ' '));
  const rows = await p.$$eval('.midi-track', rs => rs.map(r => `${r.querySelector('.mt-name').textContent} → ${r.querySelector('select').selectedOptions[0].textContent}`));
  console.log(rows.join('\n'));
  console.log('difficulté par défaut :', await p.$eval('input[name="mdiff"]:checked', e => e.value), '|', await p.textContent('#midi-info'));
  await p.screenshot({ path: S + '/midi-dlg.png' });
  await p.check('input[name="mdiff"][value="easy"]'); console.log('facile :', await p.textContent('#midi-info'));
  await p.check('input[name="mdiff"][value="original"]'); console.log('original :', await p.textContent('#midi-info'));
  await p.check('input[name="mdiff"][value="medium"]');
  // changer un rôle : la flûte de Pan à la main droite
  const flute = await p.$('.midi-track:has-text("pan flute") select'); await flute.selectOption('R');
  console.log('flûte à droite :', await p.textContent('#midi-info'));
  await p.selectOption('.midi-track:has-text("pan flute") select', 'acc');
  await p.click('#midi-listen'); await p.waitForTimeout(600); console.log('écoute :', await p.textContent('#midi-listen')); await p.click('#midi-listen');
  await p.click('#midi-go');
  const songs = await p.evaluate(() => JSON.parse(localStorage.getItem('pr.songs.v1')));
  console.log('enregistré :', songs[0].title, '| clavier', songs[0].n.length, 'notes | accompagnement', songs[0].b?.length, 'notes');
  // jouer en mode écoute quelques secondes
  await p.click('#user-list .song-card:not(.create-card)');
  await p.click('#locate-skip').catch(() => {});
  await p.click('#start-listen');
  await p.waitForTimeout(6000);
  await p.screenshot({ path: S + '/midi-game.png' });
  await p.click('#back');
  // 2. partition de piano à deux pistes
  await p.setInputFiles('#midi-file', S + '/th06/piano2.mid');
  await p.waitForSelector('#midi-dialog[open]');
  console.log('piano :', (await p.$$eval('.midi-track', rs => rs.map(r => r.querySelector('select').selectedOptions[0].textContent))).join(' / '), '| difficulté', await p.$eval('input[name="mdiff"]:checked', e => e.value), '|', await p.textContent('#midi-info'));
  console.log('errors', errs);
  await b.close();
})();
