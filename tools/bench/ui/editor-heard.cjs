// Notes entendues dans l'éditeur : un morceau converti garde les notes transcrites ; elles s'affichent
// en contour et la touche H remplace la note sélectionnée par la note entendue suivante.
// Usage : node tools/bench/ui/editor-heard.cjs <dossier de données> [morceau=valse]
const { chromium } = require('playwright');
const S = process.argv[2];
const name = process.argv[3] ?? 'valse';
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto('http://localhost:4174/');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.setInputFiles('#audio-file', `${S}/audio/${name}.wav`);
  await p.uncheck('#convert-separate'); // conversion rapide (sans séparation)
  await p.click('#convert-go');
  await p.waitForSelector('#convert-step2:not(.hidden)', { timeout: 900000 });
  await p.fill('#convert-title', `Test ${name}`);
  await p.click('#convert-go');
  await p.waitForTimeout(400);
  const song = await p.evaluate(() => JSON.parse(localStorage.getItem('pr.songs.v1') || '[]')[0]);
  if (!song) { console.log('rien enregistré ; toast :', await p.textContent('#toast'), '| erreurs', errs); await b.close(); return; }
  console.log(`converti : ${song.n.length} notes, ${song.h?.length ?? 0} notes entendues gardées, ${(JSON.stringify(song).length / 1024).toFixed(0)} Ko (dont notes entendues ${(JSON.stringify(song.h ?? []).length / 1024).toFixed(0)} Ko)`);
  await p.click('#user-list .song-card:not(.create-card) .edit, #user-list .song-card:not(.create-card) [title*="Modifier"]');
  await p.waitForSelector('#editor.active');
  console.log('contrôles visibles :', await p.isVisible('#ed-heard-wrap'), await p.isVisible('#ed-sel-heard'));
  await p.click('#ed-tool button[data-v="select"]');
  // trouver une note en cliquant le long d'une colonne
  const box = await p.locator('#ed-canvas').boundingBox();
  let found = false;
  for (let x = 120; x < 600 && !found; x += 32) {
    for (let y = 50; y < box.height - 10 && !found; y += 7) {
      await p.mouse.click(box.x + x, box.y + y);
      found = !(await p.$eval('#ed-sel-heard', (el) => el.disabled));
    }
  }
  if (!found) { console.log('aucune note trouvée'); await b.close(); return; }
  const shot = async () => p.evaluate(() => document.querySelector('.toast, #toast')?.textContent ?? '');
  for (const key of ['h', 'h', 'Shift+H']) {
    await p.keyboard.press(key);
    await p.waitForTimeout(150);
    console.log(`${key} → ${await shot()}`);
  }
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await p.click('#ed-save');
  await p.waitForTimeout(300);
  const after = await p.evaluate(() => JSON.parse(localStorage.getItem('pr.songs.v1'))[0]);
  console.log(`enregistré : notes entendues gardées ${after.h?.length ?? 0}, notes ${after.n.length}`);
  console.log('errors', errs);
  await b.close();
})();
