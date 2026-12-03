// Éditeur : enregistrement en jouant (décompte, notes calées sur la grille, accord, annulation).
// Un faux piano MIDI joue des notes à des instants précis.
// Usage : node tools/bench/ui/editor-record.cjs <dossier>
const { chromium } = require('playwright');
const S = process.argv[2];
const FAKE = () => {
  const listeners = [];
  const input = { id: 'in1', name: 'Startone FP-90', state: 'connected', set onmidimessage(f) { listeners[0] = f; } };
  const output = { id: 'out1', name: 'Startone FP-90', state: 'connected', send() {} };
  window.__press = (m, on) => listeners[0]?.({ data: new Uint8Array([on ? 0x90 : 0x80, m, on ? 90 : 0]) });
  // partition jouée : [note, temps d'appui, durée] en temps (90 BPM), après la mesure de décompte
  window.__playScore = (score, bpm) => {
    const spb = 60 / bpm;
    const t0 = performance.now() + 4 * spb * 1000; // fin du décompte
    for (const [m, at, len] of score) {
      setTimeout(() => window.__press(m, true), t0 - performance.now() + at * spb * 1000);
      setTimeout(() => window.__press(m, false), t0 - performance.now() + (at + len) * spb * 1000);
    }
  };
  navigator.requestMIDIAccess = async () => ({ inputs: new Map([['in1', input]]), outputs: new Map([['out1', output]]), onstatechange: null });
};
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  p.on('dialog', (d) => d.accept());
  await p.addInitScript(FAKE);
  await p.goto('http://localhost:4174/');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.click('#create-song');
  await p.waitForSelector('#editor.active');
  await p.waitForTimeout(300);
  const bpm = Number(await p.inputValue('#ed-bpm'));
  console.log('tempo', bpm, '| grille', await p.inputValue('#ed-snap'));
  // Do (1 temps), Mi (1 temps, un peu en retard), Sol (½ temps), accord Do-Mi (2 temps) ; jeu humain : petits décalages
  const score = [[60, 0.04, 0.95], [64, 1.08, 0.9], [67, 1.97, 0.45], [60, 3.02, 1.9], [64, 3.05, 1.85]];
  await p.click('#ed-rec');
  await p.evaluate(([s, t]) => window.__playScore(s, t), [score, bpm]);
  await p.waitForTimeout((60 / bpm) * 2 * 1000);
  console.log('pendant le décompte :', await p.textContent('#ed-rec'));
  await p.screenshot({ path: S + '/editor-countin.png' });
  await p.waitForTimeout((60 / bpm) * (2 + 6) * 1000);
  await p.screenshot({ path: S + '/editor-record.png' });
  await p.keyboard.press('Space');
  await p.waitForTimeout(300);
  console.log('arrêt :', await p.textContent('#ed-rec'), '|', await p.textContent('#ed-status'));
  const notes = await p.evaluate(() => window.__edNotes?.() ?? null);
  // lecture des notes : enregistrer puis lire le morceau sauvegardé
  await p.fill('#ed-title', 'Enregistré en jouant');
  await p.click('#ed-save');
  await p.waitForTimeout(200);
  const song = await p.evaluate(() => JSON.parse(localStorage.getItem('pr.songs.v1'))[0]);
  const spb = 60 / song.bpm;
  console.log('notes (temps, durée en temps) :', song.n.map(([m, t, d]) => `${m}@${(t / spb).toFixed(2)}+${(d / spb).toFixed(2)}`).join(' '));
  // annuler : l'enregistrement disparaît d'un coup
  await p.keyboard.press('Control+z');
  await p.waitForTimeout(100);
  console.log('après annulation :', await p.textContent('#ed-status'));
  console.log('errors', errs, notes ? '' : '');
  await b.close();
})();
