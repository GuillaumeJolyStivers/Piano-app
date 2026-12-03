const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:4174/'); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.click('#builtin-list .song-card:has-text("Ah ! vous dirai-je")');
  await p.selectOption('#opt-keys', '25');
  await p.keyboard.press('KeyZ'); await p.keyboard.press('KeyA'); // calibrage : 48
  await p.click('#locate-skip').catch(() => {});
  await p.waitForTimeout(6000);
  await p.keyboard.press("KeyX"); await p.keyboard.press("KeyK"); await p.waitForTimeout(6000); await p.keyboard.press("KeyA"); await p.waitForTimeout(300);
  console.log('score après Do3 :', await p.textContent('#hud-score'));
  const keysTxt = () => p.$$eval('.keyboard .key, #keyboard .key', ks => ks.length + ' touches, ' + (ks[0]?.textContent||'') + ' → ' + (ks.at(-1)?.textContent||''));
  console.log('écran :', await keysTxt().catch(e=>e.message));
  // bouton octave+ du clavier MIDI : on joue 2 octaves au-dessus de la plage
  await p.keyboard.press('KeyX'); await p.keyboard.press('KeyX'); await p.keyboard.press('KeyS'); await p.waitForTimeout(400); // 86
  console.log('après octave+ :', await keysTxt().catch(e=>e.message), '| mémorisé', await p.evaluate(() => localStorage.getItem('pr.kblo.v1')));
  await p.waitForTimeout(1500); await p.keyboard.press("KeyA"); await p.waitForTimeout(300); // 84 = Do, la note attendue transposée ?
  console.log('score après Do joué dans la nouvelle plage :', await p.textContent('#hud-score'));
  await p.screenshot({ path: process.argv[2] + '/kb3.png' });
  console.log('errors', errs); await b.close();
})();
