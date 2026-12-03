// Éditeur : feuilles (chacune son son), feuille jouée au clavier, enregistrement, jeu, aller-retour.
// Usage : node tools/bench/ui/editor-sheets.cjs <dossier de données>
const { chromium } = require('playwright');
const S = process.argv[2];
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1400, height: 850 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  p.on('dialog', (d) => (d.type() === 'prompt' ? d.accept('Bips') : d.accept()));
  await p.goto('http://localhost:4174/');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  const tabs = () => p.$$eval('#ed-sheets .ed-tab', (ts) => ts.map((t) => (t.classList.contains('on') ? '[' : '') + t.textContent.replace(/🔊|🔇/g, '').trim() + (t.classList.contains('on') ? ']' : '')).join(' | '));
  const saved = async (id) => p.evaluate((i) => JSON.parse(localStorage.getItem('pr.songs.v1')).find((s) => !i || s.id === i), id);
  const sum = (s) => `notes ${s.n.length}, son ${s.sound ?? '—'}, pistes ${JSON.stringify(s.tracks ?? null)}, accompagnement ${s.b?.length ?? 0}${s.b?.length ? ' (pistes ' + [...new Set(s.b.map((x) => x[4]))].join(',') + ')' : ''}`;

  // 1. nouveau morceau : feuille 1 au piano, feuille 2 au ZX Spectrum
  await p.click('#create-song');
  await p.waitForSelector('#editor.active');
  await p.waitForTimeout(300);
  console.log('1. onglets :', await tabs());
  const box = await p.$eval('#ed-canvas', (c) => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const midY = box.y + box.h / 2;
  for (let i = 0; i < 4; i++) await p.mouse.click(box.x + 64 + 10 + i * 64, midY - i * 14);
  await p.click('#ed-sheet-add');
  await p.selectOption('#ed-sheet-sound', 'beeper');
  for (let i = 0; i < 3; i++) await p.mouse.click(box.x + 64 + 10 + i * 128, midY + 70);
  console.log('   après « + Feuille » et son ZX :', await tabs(), '|', await p.textContent('#ed-status'));
  await p.screenshot({ path: S + '/editor-sheets.png' });
  // renommer la feuille 2 (la boîte de dialogue répond « Bips »)
  await p.click('#ed-sheet-rename');
  // son de la feuille 1 : supersaw
  await p.click('#ed-sheets .ed-tab >> nth=0');
  await p.selectOption('#ed-sheet-sound', 'supersaw');
  await p.fill('#ed-title', 'Deux feuilles');
  await p.click('#ed-save');
  await p.waitForTimeout(200);
  let s = await saved();
  console.log('   enregistré :', sum(s));

  // 2. dans le jeu : son du morceau et menu des pistes
  await p.click('#ed-back');
  await p.click('#user-list .song-card:not(.create-card)');
  await p.waitForTimeout(300);
  console.log('2. jeu : son', await p.inputValue('#opt-sound'), '| menu des pistes visible', await p.isVisible('#tracks-menu'));
  await p.click('#tracks-btn');
  console.log('   pistes :', (await p.$$eval('#tracks-list label, #tracks-list .tp-row, #tracks-list > *', (r) => r.map((x) => x.textContent.trim().replace(/\s+/g, ' ')))).join(' | '));
  await p.click('#tracks-btn');
  await p.click('#back');
  console.log('   retour : son', await p.inputValue('#opt-sound'));

  // 3. rouvrir : feuilles retrouvées ; la feuille « Bips » devient celle jouée au clavier ; annuler
  await p.click('#user-list .song-card:not(.create-card) .edit');
  await p.waitForSelector('#editor.active');
  await p.waitForTimeout(300);
  console.log('3. rouvert :', await tabs());
  await p.click('#ed-sheets .ed-tab >> nth=1');
  await p.click('#ed-sheet-play');
  console.log('   « Bips » au clavier :', await tabs());
  await p.click('#ed-save');
  await p.waitForTimeout(200);
  s = await saved(s.id);
  console.log('   enregistré :', sum(s));
  await p.click('#ed-sheet-add');
  console.log('   + feuille :', await tabs());
  await p.keyboard.press('Control+z');
  console.log('   annuler :', await tabs());
  await p.click('#ed-back');

  // 4. MIDI importé : ouvert puis réenregistré sans changement → mêmes pistes
  await p.setInputFiles('#midi-file', S + '/th06/th06_06.mid');
  await p.waitForSelector('#midi-dialog[open]');
  await p.click('#midi-go');
  const before = (await p.evaluate(() => JSON.parse(localStorage.getItem('pr.songs.v1'))))[0];
  await p.click(`#user-list .song-card:not(.create-card) .edit >> nth=0`);
  await p.waitForSelector('#editor.active');
  await p.waitForTimeout(300);
  console.log('4. MIDI : feuilles', (await p.$$('#ed-sheets .ed-tab')).length, '|', (await tabs()).slice(0, 120));
  await p.click('#ed-save');
  await p.waitForTimeout(300);
  const after = await saved(before.id);
  const same = JSON.stringify(before.tracks) === JSON.stringify(after.tracks) && before.b.length === after.b.length && before.n.length === after.n.length;
  console.log('   aller-retour identique (pistes, notes) :', same, '|', sum(after).slice(0, 140));
  await p.click('#ed-back');

  // 5. morceau converti (accompagnement sans pistes) : reste sans pistes
  await p.evaluate(() => {
    const songs = JSON.parse(localStorage.getItem('pr.songs.v1'));
    songs.unshift({ id: 'conv', title: 'Converti', level: 2, bpm: 100, beatsPerBar: 4, source: 'audio', n: [[64, 0, 0.5, 1], [67, 0.6, 0.5, 1]], b: [[48, 0, 1.2, 70], [52, 0, 1.2, 70]] });
    localStorage.setItem('pr.songs.v1', JSON.stringify(songs));
  });
  await p.reload();
  await p.click('#user-list .song-card:not(.create-card) .edit >> nth=0');
  await p.waitForSelector('#editor.active');
  await p.waitForTimeout(300);
  console.log('5. converti :', await tabs());
  await p.click('#ed-save');
  await p.waitForTimeout(200);
  console.log('   enregistré :', sum(await saved('conv')));
  console.log('errors', errs);
  await b.close();
})();
