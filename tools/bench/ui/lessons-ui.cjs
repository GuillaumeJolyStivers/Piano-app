const { chromium } = require('playwright');
const S = process.argv[2];
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto('http://localhost:4174/');
  await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForTimeout(300);
  const levels = await p.$$eval('#lessons .level', ls => ls.map(l => `${l.querySelector('.level-title').textContent} — ${l.querySelector('.lp-txt').textContent}${l.open ? ' (ouvert)' : ''}`));
  console.log(levels.join('\n'));
  console.log('à faire :', await p.textContent('.lesson-card.next .song-title'));
  await p.screenshot({ path: S + '/l-lib.png' });
  // jouer la carte 1.1 (Do central) au clavier d'ordinateur : la touche A = Do central
  await p.click('.lesson-card.next');
  console.log('conseil :', (await p.textContent('#lesson-tip')).replace(/\s+/g, ' ').slice(0, 120), '…');
  await p.click('#locate-skip').catch(() => {});
  await p.keyboard.press('KeyA'); // démarre
  for (let i = 0; i < 6; i++) {
    await p.waitForSelector('#waiting-tip:not(.hidden)', { timeout: 20000 });
    if (i === 0) await p.screenshot({ path: S + '/l-game.png' });
    await p.keyboard.press('KeyA');
    await p.waitForSelector('#waiting-tip.hidden', { state: 'attached', timeout: 5000 });
  }
  await p.waitForSelector('#overlay-end:not(.hidden)', { timeout: 30000 });
  console.log('fin :', await p.textContent('#end-title'));
  await p.click('#end-back');
  console.log('progression niveau 1 :', await p.textContent('#lessons .level .lp-txt'), '| à faire :', await p.textContent('.lesson-card.next .song-title'));
  // une carte avec doigtés à deux mains, pour la capture
  await p.click('#lessons .level:nth-child(2) > summary');
  await p.click('.lesson-card:has-text("Le miroir")');
  await p.click('#locate-skip').catch(() => {});
  await p.click('#start-btn');
  await p.waitForTimeout(3300);
  await p.screenshot({ path: S + '/l-miroir.png' });
  console.log('mains :', await p.$eval('#hands-seg button.on', e => e.textContent), '| errors', errs);
  await b.close();
})();
