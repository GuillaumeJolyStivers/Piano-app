// Éditeur : sélection de mesures dans la règle, dupliquer / supprimer / insérer des mesures
// (accompagnement et accords suivent), octave ±, caler sur la grille, annuler.
// Usage : node tools/bench/ui/editor-bars.cjs <dossier>
const { chromium } = require('playwright');
const S = process.argv[2];
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1400, height: 800 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  p.on('dialog', (d) => d.accept());
  await p.goto('http://localhost:4174/');
  await p.evaluate(() => {
    localStorage.clear();
    // 4 mesures à 60 BPM (1 temps = 1 s) : mesure k = une note Do+k, au 1er temps ; accompagnement et accords pareil
    const n = [], b2 = [], c = [];
    for (let k = 0; k < 4; k++) {
      n.push([60 + k, k * 4, 1.9, 1]);
      n.push([72 + k, k * 4 + 2.1, 0.8, 1]); // un peu décalée : pour « caler sur la grille »
      b2.push([48 + k, k * 4, 3.9, 70]);
      c.push([k * 4, ['Do', 'Ré', 'Mi', 'Fa'][k]]);
    }
    localStorage.setItem('pr.songs.v1', JSON.stringify([{ id: 'bars-test', title: 'Test mesures', subtitle: 'test', level: 1, bpm: 60, beatsPerBar: 4, source: 'audio', n, b: b2, c }]));
  });
  await p.reload();
  await p.click('#user-list .song-card:not(.create-card) .edit');
  await p.waitForSelector('#editor.active');
  await p.waitForTimeout(400);
  const box = await p.$eval('#ed-canvas', (c) => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y }; });
  const pxPerBeat = 64, KB = 64;
  const barX = (bar) => box.x + KB + bar * 4 * pxPerBeat + 20; // dans la mesure (0 = 1re)
  // vue : faire défiler au début
  const state = async (label) => {
    await p.click('#ed-save');
    await p.waitForTimeout(150);
    const s = await p.evaluate(() => JSON.parse(localStorage.getItem('pr.songs.v1')).find((x) => x.id === 'bars-test'));
    const fmt = (arr, f) => arr.map(f).join(' ');
    console.log(`${label}\n   notes : ${fmt(s.n, ([m, t, d]) => `${m}@${t}+${d.toFixed(2)}`)}\n   accomp : ${fmt(s.b ?? [], ([m, t]) => `${m}@${t}`)}\n   accords : ${fmt(s.c ?? [], ([t, nm]) => `${nm}@${t}`)}`);
  };
  // glisser sur la règle : mesures 2 et 3
  await p.mouse.move(barX(1), box.y + 10);
  await p.mouse.down();
  await p.mouse.move(barX(2), box.y + 10, { steps: 6 });
  await p.mouse.up();
  console.log('sélection :', await p.textContent('#ed-bar-label'), '|', await p.textContent('#ed-status'));
  await p.screenshot({ path: S + '/editor-bars.png' });
  await p.click('#ed-bar-dup');
  await state('après « dupliquer » mesures 2-3 :');
  await p.keyboard.press('Control+z');
  await state('après annuler :');
  // supprimer la mesure 2
  await p.mouse.click(barX(1), box.y + 10);
  await p.mouse.move(barX(1), box.y + 10); await p.mouse.down(); await p.mouse.move(barX(1) + 30, box.y + 10, { steps: 3 }); await p.mouse.up();
  console.log('sélection :', await p.textContent('#ed-bar-label'));
  await p.click('#ed-bar-del');
  await state('après « supprimer » mesure 2 :');
  await p.keyboard.press('Control+z');
  // insérer une mesure vide au début de la mesure 3 (tête de lecture)
  await p.mouse.click(barX(2), box.y + 10);
  await p.click('#ed-bar-ins');
  await state('après « insérer » à la mesure 3 :');
  await p.keyboard.press('Control+z');
  // octave + et caler sur la grille, sur toutes les notes
  await p.keyboard.press('Control+a');
  await p.click('#ed-sel-up');
  await p.click('#ed-sel-snap');
  await state('après Ctrl+A, « Octave + », « Caler sur la grille » (grille croche) :');
  console.log('errors', errs);
  await b.close();
})();
