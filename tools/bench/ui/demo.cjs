const { chromium } = require('playwright');
const S = process.argv[2];
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:4174/');
  await p.click('#builtin-list .song-card:has-text("Ah ! vous dirai-je")');
  await p.click('#locate-skip');
  await p.click('#start-listen');
  await p.waitForTimeout(4200);
  await p.keyboard.press('KeyK'); // elle joue en même temps : ne doit pas compter
  await p.waitForTimeout(300);
  await p.screenshot({ path: S + '/d1-demo.png' });
  console.log('banner visible:', await p.$eval('#demo-banner', e => !e.classList.contains('hidden')),
    '| score:', await p.textContent('#hud-score'), '| précision:', await p.textContent('#hud-acc'),
    '| bouton:', await p.textContent('#listen-btn'));
  // accélérer pour finir
  await p.$eval('#opt-speed', el => { el.value = '1.5'; el.dispatchEvent(new Event('input')); });
  await p.waitForSelector('#overlay-end:not(.hidden)', { timeout: 60000 });
  console.log('fin:', await p.textContent('#end-title'), '| étoiles cachées:', await p.$eval('#end-stars', e => e.classList.contains('hidden')),
    '| boutons:', await p.textContent('#end-retry'), '/', await p.textContent('#end-listen'),
    '| meilleur score enregistré:', await p.evaluate(() => localStorage.getItem('pr.best.v1')));
  await p.screenshot({ path: S + '/d2-end.png' });
  await p.click('#end-retry');
  await p.waitForTimeout(300);
  console.log('après "Jouer ce morceau" -> repérage visible:', await p.$eval('#locate-banner', e => !e.classList.contains('hidden')), '| bouton:', await p.textContent('#listen-btn'));
  console.log('errors', errs);
  await b.close();
})();
