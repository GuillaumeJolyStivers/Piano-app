const { chromium } = require('playwright');
const S = process.argv[2];
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto('http://localhost:4174/');
  await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.setInputFiles('#audio-file', S + '/audio/skyfall90.wav');
  await p.click('#convert-go');
  await p.waitForSelector('#convert-step2:not(.hidden)', { timeout: 900000 });
  console.log('résumé :', (await p.textContent('#analysis-summary')).replace(/\s+/g, ' '));
  await p.click('#convert-kind button[data-kind="accomp"]');
  await p.waitForTimeout(300);
  console.log('styles :', (await p.$$eval('#accomp-style option', o => o.map(x => x.textContent))).length);
  for (const st of ['block', 'ballad', 'arpRH', 'pop', 'bossa']) {
    await p.selectOption('#accomp-style', st); await p.waitForTimeout(200);
    console.log(' ', st, ':', await p.textContent('#arrangement-info'));
  }
  await p.selectOption('#accomp-style', 'ballad'); await p.waitForTimeout(200);
  await p.screenshot({ path: S + '/acc-dlg.png' });
  await p.click('#convert-listen'); await p.waitForTimeout(500); await p.click('#convert-listen');
  await p.fill('#convert-title', 'Skyfall (accompagnement)');
  await p.click('#convert-go');
  await p.waitForTimeout(400);
  const songs = await p.evaluate(() => JSON.parse(localStorage.getItem('pr.songs.v1')));
  console.log('enregistré :', songs[0].title, '|', songs[0].subtitle, '| clavier', songs[0].n.length, '| mélodie guide', songs[0].b?.length, '| accords', songs[0].c?.length);
  await p.click('#user-list .song-card:not(.create-card)');
  await p.click('#locate-skip').catch(() => {});
  await p.click('#start-listen');
  await p.waitForTimeout(9000);
  await p.screenshot({ path: S + '/acc-game.png' });
  console.log('errors', errs);
  await b.close();
})();
