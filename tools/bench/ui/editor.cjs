const { chromium } = require('playwright');
const S = process.argv[2];
const FAKE = () => {
  const listeners = [];
  const input = { id: 'in1', name: 'Startone FP-90', state: 'connected', set onmidimessage(f) { listeners[0] = f; } };
  const output = { id: 'out1', name: 'Startone FP-90', state: 'connected', send() {} };
  window.__press = (m, on) => listeners[0]?.({ data: new Uint8Array([on ? 0x90 : 0x80, m, on ? 90 : 0]) });
  navigator.requestMIDIAccess = async () => ({ inputs: new Map([['in1', input]]), outputs: new Map([['out1', output]]), onstatechange: null });
};
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  p.on('dialog', d => d.accept());
  await p.addInitScript(FAKE);
  await p.goto('http://localhost:4174/');
  await p.evaluate(() => localStorage.clear()); await p.reload();
  const status = () => p.textContent('#ed-status');
  // 1. créer à la souris
  await p.click('#create-song');
  await p.waitForTimeout(300);
  const box = await p.$eval('#ed-canvas', c => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const midY = box.y + box.h / 2; // ≈ Do central (le morceau vide est centré dessus)
  for (let i = 0; i < 4; i++) await p.mouse.click(box.x + 64 + 10 + i * 64, midY - i * 28);
  console.log('1. après 4 clics :', await status());
  // allonger la dernière note en tirant son bord droit (une note = 1 temps = 64 px)
  const lastX = box.x + 64 + 3 * 64, lastY = midY - 3 * 28;
  await p.mouse.move(lastX + 62, lastY); await p.mouse.down(); await p.mouse.move(lastX + 62 + 128, lastY, { steps: 5 }); await p.mouse.up();
  await p.fill('#ed-title', 'Mon premier morceau');
  await p.click('#ed-save');
  let songs = await p.evaluate(() => JSON.parse(localStorage.getItem('pr.songs.v1')));
  console.log('   enregistré :', songs[0].title, '| durées (s) :', songs[0].n.map(n => n[2]).join(', '), '| mains :', songs[0].n.map(n => n[3] ? 'MD' : 'MG').join(','));
  // 2. sélection par cadre + flèche haut + suppression + annulation
  await p.click('#ed-tool button[data-v="select"]');
  await p.mouse.move(box.x + 70, box.y + 30); await p.mouse.down(); await p.mouse.move(box.x + 64 + 140, box.y + box.h - 10, { steps: 6 }); await p.mouse.up();
  console.log('2. cadre :', await status());
  const before = songs[0].n.slice(0, 2).map(n => n[0]);
  await p.keyboard.press('ArrowUp');
  await p.click('#ed-save');
  songs = await p.evaluate(() => JSON.parse(localStorage.getItem('pr.songs.v1')));
  console.log('   flèche ↑ :', before.join(','), '→', songs[0].n.slice(0, 2).map(n => n[0]).join(','));
  await p.keyboard.press('Delete');
  console.log('   supprimer :', await status());
  await p.keyboard.press('Control+z');
  console.log('   annuler :', await status());
  // 3. saisie au piano : accord Do-Mi-Sol puis Ré, à la tête de lecture (mesure 3)
  await p.mouse.click(box.x + 64 + 8 * 64 + 2, box.y + 10); // règle : temps 9 = mesure 3
  await p.check('#ed-step');
  await p.evaluate(() => { for (const m of [48, 52, 55]) window.__press(m, true); });
  await p.waitForTimeout(250);
  await p.evaluate(() => window.__press(74, true));
  await p.waitForTimeout(100);
  console.log('3. saisie au piano :', await status());
  await p.screenshot({ path: S + '/ed1.png' });
  // 4. enregistrer et jouer
  await p.click('#ed-save-play');
  await p.waitForTimeout(400);
  console.log('4. jeu ouvert :', await p.$eval('#game', e => e.classList.contains('active')), '| titre :', await p.textContent('#game-title'));
  songs = await p.evaluate(() => JSON.parse(localStorage.getItem('pr.songs.v1')));
  const nm = ['Do','Do#','Ré','Mib','Mi','Fa','Fa#','Sol','Lab','La','Sib','Si'];
  console.log('   notes :', songs[0].n.map(([m, t, d, h]) => `${nm[m % 12]}${Math.floor(m / 12) - 2}@${(t * 1.5).toFixed(1)}t${h ? 'MD' : 'MG'}`).join(' '));
  // 5. modifier une chanson fournie → copie
  await p.click('#back');
  await p.click('.song-card:has-text("Frère Jacques") .edit');
  await p.waitForTimeout(300);
  console.log('5. Frère Jacques chargé :', await status(), '| titre :', await p.inputValue('#ed-title'));
  await p.click('#ed-save');
  await p.click('#ed-back');
  songs = await p.evaluate(() => JSON.parse(localStorage.getItem('pr.songs.v1')));
  console.log('   mes morceaux :', songs.map(s => `${s.title} (${s.n.length} notes)`).join(' | '), '| chansons fournies intactes :', await p.$$eval('#builtin-list .song-card', c => c.length));
  await p.click('#user-list .song-card:has-text("ma version") .edit');
  await p.waitForTimeout(300);
  await p.screenshot({ path: S + '/ed2.png' });
  console.log('errors', errs);
  await b.close();
})();
